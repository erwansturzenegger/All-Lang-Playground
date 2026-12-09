package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf8"

	"github.com/creack/pty"
	"github.com/gorilla/websocket"
)

const ringMax = 1 << 20

// ring: circular byte buffer, grown up to max and then never reallocated.
type ring struct {
	data []byte
	pos  int
	full bool
	max  int
}

func (r *ring) write(p []byte) {
	if len(p) >= r.max {
		r.data = append(r.data[:0], p[len(p)-r.max:]...)
		r.pos, r.full = 0, true
		return
	}
	if !r.full {
		room := r.max - len(r.data)
		if len(p) <= room {
			r.data = append(r.data, p...)
			if len(r.data) == r.max {
				r.full, r.pos = true, 0
			}
			return
		}
		r.data = append(r.data, p[:room]...)
		p = p[room:]
		r.full, r.pos = true, 0
	}
	n := copy(r.data[r.pos:], p)
	if n < len(p) {
		copy(r.data, p[n:])
	}
	r.pos = (r.pos + len(p)) % r.max
}

func (r *ring) snapshot() []byte {
	if !r.full {
		return append([]byte(nil), r.data...)
	}
	out := make([]byte, 0, r.max)
	out = append(out, r.data[r.pos:]...)
	return append(out, r.data[:r.pos]...)
}

type SessionInfo struct {
	ID           string  `json:"id"`
	Kind         string  `json:"kind"`
	Lang         string  `json:"lang"`
	Version      string  `json:"version"`
	Cwd          string  `json:"cwd"`
	Command      string  `json:"command"`
	Title        string  `json:"title"`
	State        string  `json:"state"`
	ExitCode     int     `json:"exitCode"`
	StartedAt    int64   `json:"startedAt"`
	EndedAt      int64   `json:"endedAt"`
	RssBytes     uint64  `json:"rssBytes"`
	PeakRssBytes uint64  `json:"peakRssBytes"`
	CPUPct       float64 `json:"cpuPct"`
	MemLimitMB   int     `json:"memLimitMB"`
	Pids         []int   `json:"pids"`
}

type sessionParams struct {
	Kind       string            `json:"kind"`
	Lang       string            `json:"lang"`
	Version    string            `json:"version"`
	Cwd        string            `json:"cwd"`
	Command    string            `json:"command"`
	MemLimitMB int               `json:"memLimitMB"`
	Cols       int               `json:"cols"`
	Rows       int               `json:"rows"`
	Title      string            `json:"title"`
	Env        map[string]string `json:"env"`
}

type sub struct {
	ch   chan []byte
	lost bool // protected by Session.mu
}

type Session struct {
	p      sessionParams
	pid    int // local pid (core); 0 for a session via the Docker API
	rw     io.ReadWriteCloser
	cmd    *exec.Cmd // nil for a session via the Docker API
	execID string
	done   chan struct{}

	debugPort, debugPort2 int // port of the debug agent for a debug session (protected by mu)

	mu       sync.Mutex
	info     SessionInfo
	ring     *ring
	subs     map[*sub]struct{}
	killReq  bool
	oom      bool
	finished bool
}

// key is the sidecar key of the session's (language, version).
func (s *Session) key() string { return lvKey(s.p.Lang, s.p.Version) }

func (s *Session) snapshotInfo() SessionInfo {
	s.mu.Lock()
	defer s.mu.Unlock()
	i := s.info
	i.Pids = append([]int{}, i.Pids...)
	return i
}

func (s *Session) alive() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return !s.finished
}

func (s *Session) broadcast(p []byte) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ring.write(p)
	if len(s.subs) == 0 {
		return
	}
	c := append([]byte(nil), p...)
	for sb := range s.subs {
		select {
		case sb.ch <- c:
		default: // slow client: disconnected rather than blocking the PTY
			sb.lost = true
			close(sb.ch)
			delete(s.subs, sb)
		}
	}
}

func (s *Session) attach() (snap []byte, sb *sub, info SessionInfo, finished bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	snap = s.ring.snapshot()
	info = s.info
	if s.finished {
		return snap, nil, info, true
	}
	sb = &sub{ch: make(chan []byte, 64)}
	s.subs[sb] = struct{}{}
	return snap, sb, info, false
}

func (s *Session) detach(sb *sub) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.subs[sb]; ok {
		delete(s.subs, sb)
		close(sb.ch)
	}
}

func (s *Session) pids(a *App) []int {
	seen := map[int]bool{s.pid: true}
	var out []int
	if s.pid > 0 {
		out = append(out, s.pid)
	}
	for _, p := range ScanProcs() {
		if p.Session == s.info.ID && !seen[p.Pid] {
			seen[p.Pid] = true
			out = append(out, p.Pid)
		}
	}
	return out
}

// kill: SIGTERM, then SIGKILL after 2 s.
func (s *Session) kill(a *App, oom bool) {
	s.mu.Lock()
	if s.finished || s.killReq {
		if oom && !s.finished {
			s.oom = true
		}
		s.mu.Unlock()
		return
	}
	s.killReq, s.oom = true, oom
	s.mu.Unlock()
	sendSig(s.pids(a), s.pid, syscall.SIGTERM)
	go func() {
		select {
		case <-s.done:
			return
		case <-time.After(2 * time.Second):
		}
		sendSig(s.pids(a), s.pid, syscall.SIGKILL)
	}()
}

func sendSig(pids []int, leader int, sig syscall.Signal) {
	KillPids(pids, sig)
	if leader > 1 {
		syscall.Kill(-leader, sig)
	}
}

func (s *Session) writeStdin(b []byte) { s.rw.Write(b) }

func (s *Session) resize(cols, rows int) {
	if cols > 0 && rows > 0 && cols < 10000 && rows < 10000 {
		if s.execID != "" {
			engineResize(s.execID, cols, rows)
		} else if f, ok := s.rw.(*os.File); ok {
			pty.Setsize(f, &pty.Winsize{Cols: uint16(cols), Rows: uint16(rows)})
		}
	}
}

// ---- creation ----

func deriveTitle(kind, lang, ver, cmd, given string) string {
	if given != "" {
		return given
	}
	if kind == "term" {
		if ver != "" {
			return "Terminal " + lang + " " + ver
		}
		return "Terminal " + lang
	}
	f := strings.Fields(cmd)
	for i := len(f) - 1; i >= 0; i-- {
		t := strings.Trim(f[i], `'"`)
		if !strings.HasPrefix(t, "-") && path.Ext(t) != "" {
			return path.Base(t)
		}
	}
	if len(f) > 0 {
		return f[0]
	}
	return "run"
}

func (a *App) startSession(p sessionParams) (*Session, error) {
	rt := a.runtime()
	if p.Kind == "terminal" {
		p.Kind = "term"
	}
	if p.Kind != "run" && p.Kind != "term" {
		return nil, badReq("kind must be run or term")
	}
	ll := a.lang(p.Lang)
	if ll == nil {
		return nil, errUnknownLang
	}
	if p.Kind == "run" && strings.TrimSpace(p.Command) == "" {
		return nil, badReq("command required")
	}
	if err := validateEnv(p.Env); err != nil {
		return nil, err
	}
	p.Cwd = cleanRel(p.Cwd)
	if p.Cols <= 0 || p.Cols > 1000 {
		p.Cols = 120
	}
	if p.Rows <= 0 || p.Rows > 1000 {
		p.Rows = 30
	}
	if p.MemLimitMB < 0 {
		p.MemLimitMB = 0
	}
	abs := filepath.Join(a.Cfg.Workspace, filepath.FromSlash(p.Cwd))
	if fi, err := os.Stat(abs); err != nil || !fi.IsDir() {
		return nil, badReq("cwd is not a directory: " + p.Cwd)
	}
	if p.Lang == "core" {
		p.Version = ""
	} else {
		v, err := a.sessionVersion(ll, p)
		if err != nil {
			return nil, err
		}
		p.Version = v
		if err := a.ensureSidecar(p.Lang, p.Version); err != nil {
			return nil, err
		}
	}
	key := lvKey(p.Lang, p.Version)
	rt.mu.Lock()
	rt.seq++
	id := "s" + strconv.Itoa(rt.seq)
	rt.mu.Unlock()

	cols, rows := strconv.Itoa(p.Cols), strconv.Itoa(p.Rows)
	var shell []string
	if p.Kind == "term" && strings.TrimSpace(p.Command) == "" {
		shell = strings.Fields(ll.Shell)
		if len(shell) == 0 || p.Lang == "core" {
			shell = []string{"bash"}
		}
	} else {
		shell = []string{"bash", "-c", p.Command}
	}
	s := &Session{p: p, done: make(chan struct{}),
		ring: &ring{max: ringMax}, subs: map[*sub]struct{}{}}
	env := []string{"TERM=xterm-256color", "PG_SESSION=" + id, "COLUMNS=" + cols, "LINES=" + rows}
	env = append(env, envList(p.Env)...) // after the server's keys; reserved ones were rejected above
	if p.Lang == "core" {
		cmd := exec.Command(shell[0], shell[1:]...)
		cmd.Dir = abs
		cmd.Env = append(os.Environ(), env...)
		ptmx, err := pty.StartWithSize(cmd, &pty.Winsize{Cols: uint16(p.Cols), Rows: uint16(p.Rows)})
		if err != nil {
			return nil, fmt.Errorf("start: %w", err)
		}
		s.pid, s.rw, s.cmd = cmd.Process.Pid, ptmx, cmd
	} else {
		wd := path.Join("/workspace", p.Cwd)
		eid, conn, err := engineExec(scName(p.Lang, p.Version), shell, env, wd, p.Cols, p.Rows)
		if err != nil {
			// sidecar vanished in the meantime: a single retry after restart
			a.markRunning(key, false)
			if e2 := a.ensureSidecar(p.Lang, p.Version); e2 != nil {
				return nil, e2
			}
			if eid, conn, err = engineExec(scName(p.Lang, p.Version), shell, env, wd, p.Cols, p.Rows); err != nil {
				return nil, err
			}
		}
		s.execID, s.rw = eid, conn
	}
	s.info = SessionInfo{ID: id, Kind: p.Kind, Lang: p.Lang, Version: p.Version, Cwd: p.Cwd, Command: p.Command,
		Title: deriveTitle(p.Kind, p.Lang, p.Version, p.Command, p.Title), State: "running",
		StartedAt: time.Now().UnixMilli(), MemLimitMB: p.MemLimitMB, Pids: []int{}}
	if s.pid > 0 {
		s.info.Pids = []int{s.pid}
	}
	rt.mu.Lock()
	rt.sessions[id] = s
	rt.lastActive[key] = time.Now()
	if !rt.wdOn {
		rt.wdOn = true
		go a.watchdog()
	}
	rt.mu.Unlock()
	a.purgeSessions()
	go a.superviseSession(s)
	return s, nil
}

func (a *App) superviseSession(s *Session) {
	readDone := make(chan struct{})
	go func() {
		defer close(readDone)
		buf := make([]byte, 32<<10)
		for {
			n, err := s.rw.Read(buf)
			if n > 0 {
				s.broadcast(buf[:n])
			}
			if err != nil {
				return
			}
		}
	}()
	code := 0
	if s.cmd != nil {
		werr := s.cmd.Wait()
		select {
		case <-readDone:
		case <-time.After(300 * time.Millisecond):
		}
		s.rw.Close()
		select {
		case <-readDone:
		case <-time.After(2 * time.Second):
		}
		if ps := s.cmd.ProcessState; ps != nil {
			code = ps.ExitCode()
			if ws, ok := ps.Sys().(syscall.WaitStatus); ok && ws.Signaled() {
				code = 128 + int(ws.Signal())
			}
		} else if werr != nil {
			code = 1
		}
	} else {
		<-readDone
		s.rw.Close()
		code, _ = engineExitCode(s.execID)
	}
	s.mu.Lock()
	switch {
	case s.killReq && s.oom:
		s.info.State = "oom"
	case s.killReq:
		s.info.State = "killed"
	case code == 137:
		s.info.State = "oom"
	default:
		s.info.State = "exited"
	}
	s.info.ExitCode = code
	s.info.EndedAt = time.Now().UnixMilli()
	s.info.CPUPct = 0
	s.info.Pids = []int{}
	s.finished = true
	for sb := range s.subs {
		close(sb.ch)
	}
	s.subs = map[*sub]struct{}{}
	key := s.key()
	s.mu.Unlock()
	close(s.done)
	rt := a.runtime()
	rt.mu.Lock()
	rt.lastActive[key] = time.Now()
	rt.mu.Unlock()
}

func (a *App) getSession(id string) *Session {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	return rt.sessions[id]
}

func (a *App) allSessions() []*Session {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	out := make([]*Session, 0, len(rt.sessions))
	for _, s := range rt.sessions {
		out = append(out, s)
	}
	return out
}

func (a *App) listSessions() []SessionInfo {
	ss := a.allSessions()
	out := make([]SessionInfo, 0, len(ss))
	for _, s := range ss {
		out = append(out, s.snapshotInfo())
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].StartedAt != out[j].StartedAt {
			return out[i].StartedAt < out[j].StartedAt
		}
		return len(out[i].ID) < len(out[j].ID) || (len(out[i].ID) == len(out[j].ID) && out[i].ID < out[j].ID)
	})
	return out
}

// killLang kills the sessions of a language version (ver "" = every version).
func (a *App) killLang(id, ver string) {
	for _, s := range a.allSessions() {
		if s.p.Lang == id && (ver == "" || s.p.Version == ver) {
			s.kill(a, false)
		}
	}
}

// purgeSessions: finished > 30 min ago, or beyond 50 finished.
func (a *App) purgeSessions() {
	rt := a.runtime()
	type fin struct {
		id string
		at int64
	}
	var fins []fin
	for _, s := range a.allSessions() {
		i := s.snapshotInfo()
		if i.State != "running" {
			fins = append(fins, fin{i.ID, i.EndedAt})
		}
	}
	sort.Slice(fins, func(i, j int) bool { return fins[i].at > fins[j].at })
	rt.mu.Lock()
	defer rt.mu.Unlock()
	for k, f := range fins {
		if k >= 50 || time.Since(time.UnixMilli(f.at)) > 30*time.Minute {
			delete(rt.sessions, f.id)
		}
	}
}

// watchdog: only runs while there are live sessions.
func (a *App) watchdog() {
	rt := a.runtime()
	t := time.NewTicker(time.Second)
	defer t.Stop()
	for range t.C {
		var alive []*Session
		for _, s := range a.allSessions() {
			if s.alive() {
				alive = append(alive, s)
			}
		}
		if len(alive) == 0 {
			rt.mu.Lock()
			still := false
			for _, s := range rt.sessions {
				if s.alive() {
					still = true
					break
				}
			}
			if !still {
				rt.wdOn = false
				rt.mu.Unlock()
				return
			}
			rt.mu.Unlock()
			continue
		}
		type agg struct {
			rss  uint64
			cpu  float64
			pids []int
		}
		m := map[string]*agg{}
		for _, p := range ScanProcs() {
			if p.Session == "" {
				continue
			}
			g := m[p.Session]
			if g == nil {
				g = &agg{}
				m[p.Session] = g
			}
			g.rss += p.RSS
			g.cpu += p.CPUPct
			g.pids = append(g.pids, p.Pid)
		}
		for _, s := range alive {
			over := false
			s.mu.Lock()
			if s.finished {
				s.mu.Unlock()
				continue
			}
			if g := m[s.info.ID]; g != nil {
				s.info.RssBytes, s.info.CPUPct, s.info.Pids = g.rss, g.cpu, g.pids
				if g.rss > s.info.PeakRssBytes {
					s.info.PeakRssBytes = g.rss
				}
			} else {
				s.info.RssBytes, s.info.CPUPct = 0, 0
			}
			if lim := s.info.MemLimitMB; lim > 0 && s.info.RssBytes > uint64(lim)<<20 && !s.killReq {
				over = true
			}
			s.mu.Unlock()
			if over {
				s.kill(a, true)
			}
		}
	}
}

// idleStop: stops sidecars with no live session for IdleStopMin.
func (a *App) idleStop() {
	if a.Cfg.IdleStopMin <= 0 {
		return
	}
	rt := a.runtime()
	busy := map[string]bool{}
	for _, s := range a.allSessions() {
		if s.alive() {
			busy[s.key()] = true
		}
	}
	idle := time.Duration(a.Cfg.IdleStopMin) * time.Minute
	var stop []string
	rt.mu.Lock()
	for id := range rt.running {
		if busy[id] || rt.lastActive[id].IsZero() {
			rt.lastActive[id] = time.Now()
		} else if time.Since(rt.lastActive[id]) > idle {
			stop = append(stop, id)
		}
	}
	rt.mu.Unlock()
	for _, key := range stop {
		lang, ver, _ := strings.Cut(key, "@")
		a.stopSidecar(lang, ver)
	}
}

// ---- HTTP / WS ----

func (a *App) handleCreateSession(w http.ResponseWriter, r *http.Request) {
	var p sessionParams
	if err := readJSON(r, &p); err != nil {
		httpError(w, 400, "bad json")
		return
	}
	s, err := a.startSession(p)
	if err != nil {
		rtErr(w, err)
		return
	}
	writeJSON(w, 200, s.snapshotInfo())
}

// sessionVersion resolves the version of a session (spec §5): request, project files, defaults.
// A version taken from a soft source (version file, .tool-versions) that is not installed falls back
// to the default installed version; an explicit request or .alllang.json entry that is not installed is an error.
func (a *App) sessionVersion(ll *catalogLang, p sessionParams) (string, error) {
	res := a.resolveVersion(ll, p.Cwd, p.Version)
	if res.Version == "" {
		return "", badReq("no version for " + ll.ID)
	}
	if res.Installed {
		return res.Version, nil
	}
	if res.Implicit {
		if d := a.defaultVer(ll); a.imageInstalled(ll.ID, d) {
			return d, nil
		}
	}
	return "", &httpErr{409, fmt.Sprintf("lang %s version %s not installed", ll.ID, res.Version)}
}

func (a *App) handlePatchSession(w http.ResponseWriter, r *http.Request) {
	s := a.getSession(r.PathValue("id"))
	if s == nil {
		httpError(w, 404, "no such session")
		return
	}
	var b struct {
		Title *string `json:"title"`
	}
	if readJSON(r, &b) != nil || b.Title == nil {
		httpError(w, 400, "title required")
		return
	}
	t := strings.TrimSpace(*b.Title)
	if utf8.RuneCountInString(t) > 100 || strings.ContainsAny(t, "\n\r\x00") {
		httpError(w, 400, "invalid title")
		return
	}
	s.mu.Lock()
	s.p.Title = t
	s.info.Title = deriveTitle(s.p.Kind, s.p.Lang, s.p.Version, s.p.Command, t)
	s.mu.Unlock()
	writeJSON(w, 200, s.snapshotInfo())
}

func (a *App) handleRestartSession(w http.ResponseWriter, r *http.Request) {
	old := a.getSession(r.PathValue("id"))
	if old == nil {
		httpError(w, 404, "no such session")
		return
	}
	old.kill(a, false)
	select {
	case <-old.done:
	case <-time.After(4 * time.Second):
		httpError(w, 500, "previous session did not stop")
		return
	}
	old.mu.Lock()
	op := old.p
	old.mu.Unlock()
	s, err := a.startSession(op)
	if err != nil {
		rtErr(w, err)
		return
	}
	rt := a.runtime()
	rt.mu.Lock()
	delete(rt.sessions, old.info.ID)
	rt.mu.Unlock()
	writeJSON(w, 200, s.snapshotInfo())
}

func (a *App) handleKillSession(w http.ResponseWriter, r *http.Request) {
	s := a.getSession(r.PathValue("id"))
	if s == nil {
		httpError(w, 404, "no such session")
		return
	}
	s.kill(a, false)
	w.WriteHeader(204)
}

func (a *App) handleDeleteSession(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s := a.getSession(id)
	if s == nil {
		httpError(w, 404, "no such session")
		return
	}
	s.kill(a, false)
	rt := a.runtime()
	rt.mu.Lock()
	delete(rt.sessions, id)
	rt.mu.Unlock()
	w.WriteHeader(204)
}

func exitFrame(i SessionInfo) []byte {
	b, _ := json.Marshal(map[string]any{"type": "exit", "state": i.State, "exitCode": i.ExitCode})
	return b
}

func (a *App) wsSession(w http.ResponseWriter, r *http.Request) {
	s := a.getSession(r.PathValue("id"))
	if s == nil {
		httpError(w, 404, "no such session")
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	write := func(mt int, b []byte) error {
		conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
		return conn.WriteMessage(mt, b)
	}
	snap, sb, info, fin := s.attach()
	if sb != nil {
		defer s.detach(sb)
	}
	if len(snap) > 0 && write(websocket.BinaryMessage, snap) != nil {
		return
	}
	if fin {
		write(websocket.TextMessage, exitFrame(info))
		return
	}
	gone := make(chan struct{})
	go func() {
		defer close(gone)
		conn.SetReadLimit(1 << 20)
		for {
			mt, msg, err := conn.ReadMessage()
			if err != nil {
				return
			}
			switch mt {
			case websocket.BinaryMessage:
				s.writeStdin(msg)
			case websocket.TextMessage:
				var m struct {
					Type       string `json:"type"`
					Cols, Rows int
				}
				if json.Unmarshal(msg, &m) == nil && m.Type == "resize" {
					s.resize(m.Cols, m.Rows)
				}
			}
		}
	}()
	for {
		select {
		case b, ok := <-sb.ch:
			if !ok {
				s.mu.Lock()
				lost, i := sb.lost, s.info
				s.mu.Unlock()
				if !lost {
					write(websocket.TextMessage, exitFrame(i))
				}
				return
			}
			if write(websocket.BinaryMessage, b) != nil {
				return
			}
		case <-gone:
			return
		}
	}
}
