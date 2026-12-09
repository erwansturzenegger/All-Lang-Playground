package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type runtimeState struct {
	mu sync.Mutex

	refMu    sync.Mutex
	refAt    time.Time
	images   map[string]int // "lang@version" -> size in MB (present => installed)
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

	ready chan struct{} // closed after orphan cleanup
}

func newRuntimeState() *runtimeState {
	return &runtimeState{
		images: map[string]int{}, running: map[string]bool{},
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
	a.plugins().refreshRegistryAsync()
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

// langVersionArg resolves the version of an endpoint body: empty = default version; otherwise normalised.
func (a *App) langVersionArg(ll *catalogLang, v string) (string, error) {
	if v == "" {
		return a.defaultVer(ll), nil
	}
	if nv, ok := normalizeVersion(v, ll.versionList()); ok {
		return nv, nil
	}
	return "", badReq(fmt.Sprintf("%s has no version %q", ll.ID, v))
}

type versionBody struct {
	Version string `json:"version"`
}

func registerRuntime(mux *http.ServeMux, a *App) {
	a.runtime()
	registerPlugins(mux, a)
	registerRunConfigs(mux, a)
	// installedLang: language endpoint prelude (core refused, unknown refused).
	lookup := func(w http.ResponseWriter, id string) *catalogLang {
		ll := a.lang(id)
		if id == "core" || ll == nil {
			rtErr(w, badReqOrUnknown(id))
			return nil
		}
		return ll
	}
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
		ll := lookup(w, r.PathValue("id"))
		if ll == nil {
			return
		}
		var b versionBody
		if r.ContentLength != 0 {
			_ = readJSON(r, &b)
		}
		v := ll.DefaultVersion
		if b.Version != "" {
			var err error
			if v, err = a.langVersionArg(ll, b.Version); err != nil {
				rtErr(w, err)
				return
			}
		}
		j, err := a.plugins().startInstall(ll.PluginID, []string{v}, false)
		if err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]string{"jobId": j.ID})
	})
	mux.HandleFunc("POST /_/api/langs/{id}/uninstall", func(w http.ResponseWriter, r *http.Request) {
		ll := lookup(w, r.PathValue("id"))
		if ll == nil {
			return
		}
		var b versionBody
		_ = readJSON(r, &b)
		if b.Version == "" {
			httpError(w, 400, "version required")
			return
		}
		v, err := a.langVersionArg(ll, b.Version)
		if err != nil {
			rtErr(w, err)
			return
		}
		rt := a.runtime()
		rt.mu.Lock()
		_, busy := rt.building[lvKey(ll.ID, v)]
		_, pbusy := rt.building[pluginKey(ll.PluginID)]
		rt.mu.Unlock()
		if busy || pbusy {
			httpError(w, 409, "build in progress")
			return
		}
		a.killLang(ll.ID, v)
		if err := a.stopSidecar(ll.ID, v); err != nil {
			rtErr(w, err)
			return
		}
		if err := a.rmi(ll.ID, v); err != nil {
			rtErr(w, err)
			return
		}
		a.refreshDocker(true)
		// last version gone: the plugin is no longer installed (state dropped, images already removed)
		if !a.langInstalled(ll.ID) && ll.PluginID != "" {
			if err := a.plugins().uninstall(ll.PluginID, false); err != nil {
				rtErr(w, err)
				return
			}
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /_/api/langs/{id}/start", func(w http.ResponseWriter, r *http.Request) {
		ll := a.lang(r.PathValue("id"))
		if ll == nil {
			rtErr(w, errUnknownLang)
			return
		}
		var b versionBody
		if r.ContentLength != 0 {
			_ = readJSON(r, &b)
		}
		v := ""
		if ll.ID != "core" {
			var err error
			if v, err = a.langVersionArg(ll, b.Version); err != nil {
				rtErr(w, err)
				return
			}
		}
		if err := a.ensureSidecar(ll.ID, v); err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /_/api/langs/{id}/stop", func(w http.ResponseWriter, r *http.Request) {
		ll := lookup(w, r.PathValue("id"))
		if ll == nil {
			return
		}
		var b versionBody
		if r.ContentLength != 0 {
			_ = readJSON(r, &b)
		}
		vers := ll.versionList() // no version = every version
		if b.Version != "" {
			v, err := a.langVersionArg(ll, b.Version)
			if err != nil {
				rtErr(w, err)
				return
			}
			vers = []string{v}
		}
		for _, v := range vers {
			rt := a.runtime()
			rt.mu.Lock()
			run := rt.running[lvKey(ll.ID, v)]
			rt.mu.Unlock()
			if !run && b.Version == "" {
				continue
			}
			a.killLang(ll.ID, v)
			if err := a.stopSidecar(ll.ID, v); err != nil {
				rtErr(w, err)
				return
			}
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	})
	mux.HandleFunc("PUT /_/api/langs/{id}/config", func(w http.ResponseWriter, r *http.Request) {
		ll := lookup(w, r.PathValue("id"))
		if ll == nil {
			return
		}
		var body struct {
			Version    string `json:"version"`
			MemLimitMB *int   `json:"memLimitMB"`
			Default    bool   `json:"default"`
		}
		if readJSON(r, &body) != nil || (body.MemLimitMB != nil && (*body.MemLimitMB < 0 || (*body.MemLimitMB > 0 && *body.MemLimitMB < 64))) {
			httpError(w, 400, "memLimitMB must be 0 (default) or >= 64")
			return
		}
		v, err := a.langVersionArg(ll, body.Version)
		if err != nil {
			rtErr(w, err)
			return
		}
		if err := a.setLangConfig(ll.ID, v, body.MemLimitMB, body.Default); err != nil {
			rtErr(w, err)
			return
		}
		rt := a.runtime()
		rt.mu.Lock()
		run := rt.running[lvKey(ll.ID, v)]
		rt.mu.Unlock()
		if run {
			if err := a.updateMem(ll.ID, v, a.memLimitMB(ll.ID, v)); err != nil {
				rtErr(w, err)
				return
			}
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	})
	mux.HandleFunc("GET /_/api/detect", a.handleDetect)
	mux.HandleFunc("POST /_/api/project/version", a.handleProjectVersion)

	mux.HandleFunc("POST /_/api/sessions", a.handleCreateSession)
	mux.HandleFunc("GET /_/api/sessions", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, a.listSessions())
	})
	mux.HandleFunc("PATCH /_/api/sessions/{id}", a.handlePatchSession)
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
