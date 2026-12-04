package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type runtimeState struct {
	mu sync.Mutex

	cat    []*catalogLang
	catMod time.Time

	cfgOnce sync.Once
	memCfg  map[string]int

	refMu    sync.Mutex
	refAt    time.Time
	images   map[string]int // id -> taille MB (présent => installé)
	running  map[string]bool
	verified map[string]time.Time
	versions map[string]string
	scLocks  map[string]*sync.Mutex

	lastActive map[string]time.Time

	jobs     map[string]*Job
	building map[string]string
	jobSeq   int

	sessions map[string]*Session
	seq      int
	wdOn     bool

	ready chan struct{} // fermé après le nettoyage des orphelins
}

func newRuntimeState() *runtimeState {
	return &runtimeState{
		memCfg: map[string]int{}, images: map[string]int{}, running: map[string]bool{},
		verified: map[string]time.Time{}, versions: map[string]string{}, scLocks: map[string]*sync.Mutex{},
		lastActive: map[string]time.Time{}, jobs: map[string]*Job{}, building: map[string]string{},
		sessions: map[string]*Session{}, ready: make(chan struct{}),
	}
}

func (a *App) runtime() *runtimeState {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.rt == nil {
		a.rt = newRuntimeState()
	}
	return a.rt
}

func (a *App) startRuntime(ctx context.Context) {
	rt := a.runtime()
	go func() {
		a.cleanupSidecars()
		close(rt.ready)
		a.refreshDocker(true)
		if out, err := dockerOutLocal("bash", "--version"); err == nil {
			v := strings.TrimPrefix(strings.SplitN(out, "\n", 2)[0], "GNU bash, version ")
			rt.mu.Lock()
			rt.versions["core"] = v
			rt.mu.Unlock()
		}
	}()
	go func() {
		t := time.NewTicker(20 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				for _, s := range a.allSessions() {
					s.kill(a, false)
				}
				return
			case <-t.C:
				rt.mu.Lock()
				any := len(rt.running) > 0
				rt.mu.Unlock()
				if any {
					a.refreshDocker(false)
				}
				a.idleStop()
				a.purgeSessions()
				a.purgeJobs()
			}
		}
	}()
}

func registerRuntime(mux *http.ServeMux, a *App) {
	a.runtime()
	mux.HandleFunc("GET /_/api/langs", func(w http.ResponseWriter, r *http.Request) {
		rt := a.runtime()
		rt.mu.Lock()
		never := rt.refAt.IsZero()
		rt.mu.Unlock()
		if never {
			a.refreshDocker(true)
		}
		writeJSON(w, 200, a.listLangs())
	})
	mux.HandleFunc("POST /_/api/langs/{id}/install", func(w http.ResponseWriter, r *http.Request) {
		j, err := a.startBuild(r.PathValue("id"))
		if err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]string{"jobId": j.ID})
	})
	mux.HandleFunc("POST /_/api/langs/{id}/uninstall", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if id == "core" || a.lang(id) == nil {
			rtErr(w, badReqOrUnknown(id))
			return
		}
		rt := a.runtime()
		rt.mu.Lock()
		_, b := rt.building[id]
		rt.mu.Unlock()
		if b {
			httpError(w, 409, "build in progress")
			return
		}
		a.killLang(id)
		if err := a.stopSidecar(id); err != nil {
			rtErr(w, err)
			return
		}
		if err := a.rmi(id); err != nil {
			rtErr(w, err)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("POST /_/api/langs/{id}/start", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if a.lang(id) == nil {
			rtErr(w, errUnknownLang)
			return
		}
		if err := a.ensureSidecar(id); err != nil {
			rtErr(w, err)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("POST /_/api/langs/{id}/stop", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if id == "core" || a.lang(id) == nil {
			rtErr(w, badReqOrUnknown(id))
			return
		}
		a.killLang(id)
		if err := a.stopSidecar(id); err != nil {
			rtErr(w, err)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("PUT /_/api/langs/{id}/config", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		var body struct {
			MemLimitMB int `json:"memLimitMB"`
		}
		if id == "core" || a.lang(id) == nil {
			rtErr(w, badReqOrUnknown(id))
			return
		}
		if readJSON(r, &body) != nil || body.MemLimitMB < 0 || (body.MemLimitMB > 0 && body.MemLimitMB < 64) {
			httpError(w, 400, "memLimitMB must be 0 (default) or >= 64")
			return
		}
		if err := a.setMemLimit(id, body.MemLimitMB); err != nil {
			httpError(w, 500, err.Error())
			return
		}
		rt := a.runtime()
		rt.mu.Lock()
		run := rt.running[id]
		rt.mu.Unlock()
		if run {
			if err := a.updateMem(id, a.memLimitMB(id)); err != nil {
				rtErr(w, err)
				return
			}
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("GET /_/api/detect", a.handleDetect)

	mux.HandleFunc("POST /_/api/sessions", a.handleCreateSession)
	mux.HandleFunc("GET /_/api/sessions", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, a.listSessions())
	})
	mux.HandleFunc("POST /_/api/sessions/{id}/kill", a.handleKillSession)
	mux.HandleFunc("DELETE /_/api/sessions/{id}", a.handleDeleteSession)
	mux.HandleFunc("POST /_/api/sessions/{id}/restart", a.handleRestartSession)
	mux.HandleFunc("GET /_/ws/sessions/{id}", a.wsSession)
	mux.HandleFunc("GET /_/ws/jobs/{id}", a.wsJob)
}

func badReqOrUnknown(id string) error {
	if id == "core" {
		return badReq("not applicable to core")
	}
	return errUnknownLang
}

func (a *App) wsJob(w http.ResponseWriter, r *http.Request) {
	rt := a.runtime()
	rt.mu.Lock()
	j := rt.jobs[r.PathValue("id")]
	rt.mu.Unlock()
	if j == nil {
		httpError(w, 404, "no such job")
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	write := func(b []byte) error {
		conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
		return conn.WriteMessage(websocket.TextMessage, b)
	}
	doneMsg := func(ok bool) {
		b, _ := json.Marshal(map[string]any{"type": "done", "ok": ok})
		write(b)
	}
	snap, sb, done, ok := j.subscribe()
	if sb != nil {
		defer j.unsubscribe(sb)
	}
	if len(snap) > 0 && write(snap) != nil {
		return
	}
	if done {
		doneMsg(ok)
		return
	}
	gone := make(chan struct{})
	go func() {
		defer close(gone)
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}()
	for {
		select {
		case b, open := <-sb.ch:
			if !open {
				j.mu.Lock()
				lost, ok := sb.lost, j.ok
				j.mu.Unlock()
				if !lost {
					doneMsg(ok)
				}
				return
			}
			if write(b) != nil {
				return
			}
		case <-gone:
			return
		}
	}
}
