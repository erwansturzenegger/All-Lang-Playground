package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// Debugging (Debug Adapter Protocol).
//
// A debug session is a normal run session whose command starts the program under a debug agent
// listening on a port the core picks ({port} in the language's debug commands). Sidecars share the
// core's network namespace, so the core reaches that agent on 127.0.0.1 and relays the DAP byte
// stream to the browser over a WebSocket; the protocol itself is spoken by the browser. Agents that
// need a second port (Node.js: the DAP server on {port}, the program's inspector on {port2}) get one.

const debugDialMax = 60 * time.Second

type debugStart struct {
	Session SessionInfo    `json:"session"`
	Request string         `json:"request"`
	Config  map[string]any `json:"config"`
}

func registerDebug(mux *http.ServeMux, a *App) {
	mux.HandleFunc("POST /_/api/debug", a.handleDebugStart)
	mux.HandleFunc("GET /_/ws/debug/{id}", a.wsDebug)
}

// freePort asks the kernel for a free TCP port on the loopback of the shared network namespace.
func freePort() (int, error) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port, nil
}

// expandDebugConfig copies cfg with {port}, {port2}, {cwd} and {workspace} replaced in every string.
// A string that is only "{port}" or "{port2}" becomes a number.
func expandDebugConfig(cfg map[string]any, port, port2 int, cwd string) map[string]any {
	out := map[string]any{}
	if len(cfg) == 0 {
		return out
	}
	esc := func(s string) string { b, _ := json.Marshal(s); return string(b[1 : len(b)-1]) }
	raw, _ := json.Marshal(cfg)
	s := strings.NewReplacer(`"{port}"`, strconv.Itoa(port), `"{port2}"`, strconv.Itoa(port2), "{port}", strconv.Itoa(port), "{port2}", strconv.Itoa(port2), "{cwd}", esc(path.Join("/workspace", cwd)),
		"{workspace}", "/workspace").Replace(string(raw))
	if json.Unmarshal([]byte(s), &out) != nil {
		return map[string]any{}
	}
	return out
}

func (a *App) handleDebugStart(w http.ResponseWriter, r *http.Request) {
	var p sessionParams
	if err := readJSON(r, &p); err != nil {
		httpError(w, 400, "bad json")
		return
	}
	ll := a.lang(p.Lang)
	if ll == nil || p.Lang == "core" {
		rtErr(w, badReqOrUnknown(p.Lang))
		return
	}
	if ll.Debug == nil {
		httpError(w, 404, "no debugger for "+ll.ID)
		return
	}
	if !strings.Contains(p.Command, "{port}") {
		httpError(w, 400, "the debug command must contain {port}")
		return
	}
	port, err := freePort()
	port2 := 0
	if err == nil && (strings.Contains(p.Command, "{port2}") || debugConfigUses(ll.Debug.Config, "{port2}")) {
		for port2 == 0 || port2 == port {
			if port2, err = freePort(); err != nil {
				break
			}
		}
	}
	if err != nil {
		httpError(w, 500, "no free port: "+err.Error())
		return
	}
	p.Kind = "run"
	p.Command = strings.NewReplacer("{port}", strconv.Itoa(port), "{port2}", strconv.Itoa(port2)).Replace(p.Command)
	if p.Title == "" {
		p.Title = "Debug " + deriveTitle("run", p.Lang, p.Version, p.Command, "")
	}
	s, err := a.startSession(p)
	if err != nil {
		rtErr(w, err)
		return
	}
	s.mu.Lock()
	s.debugPort, s.debugPort2 = port, port2
	s.mu.Unlock()
	req := ll.Debug.Request
	if req == "" {
		req = "attach"
	}
	writeJSON(w, 200, debugStart{Session: s.snapshotInfo(), Request: req, Config: expandDebugConfig(ll.Debug.Config, port, port2, s.p.Cwd)})
}

func debugConfigUses(cfg map[string]any, ph string) bool {
	b, _ := json.Marshal(cfg)
	return strings.Contains(string(b), ph)
}

// debugPorts lists the agent ports of the live debug sessions (hidden from the Ports panel).
func (a *App) debugPorts() map[int]bool {
	out := map[int]bool{}
	for _, s := range a.allSessions() {
		s.mu.Lock()
		if s.debugPort > 0 && !s.finished {
			out[s.debugPort] = true
			if s.debugPort2 > 0 {
				out[s.debugPort2] = true
			}
		}
		s.mu.Unlock()
	}
	return out
}

// dialDebug connects to the debug agent, retrying while the program starts. It gives up when the
// session ends first or after max.
func dialDebug(port int, done <-chan struct{}, max time.Duration) (net.Conn, error) {
	addr := "127.0.0.1:" + strconv.Itoa(port)
	deadline := time.Now().Add(max)
	for {
		c, err := net.DialTimeout("tcp", addr, time.Second)
		if err == nil {
			return c, nil
		}
		if time.Now().After(deadline) {
			return nil, fmt.Errorf("the debugger did not answer on port %d", port)
		}
		select {
		case <-done:
			return nil, errors.New("the program ended before the debugger connected")
		case <-time.After(150 * time.Millisecond):
		}
	}
}

// relayDAP copies bytes both ways between the browser and the debug agent until either side closes.
func relayDAP(ws *websocket.Conn, tcp net.Conn) {
	var wmu sync.Mutex
	write := func(mt int, b []byte) error {
		wmu.Lock()
		defer wmu.Unlock()
		ws.SetWriteDeadline(time.Now().Add(10 * time.Second))
		return ws.WriteMessage(mt, b)
	}
	stop := make(chan struct{})
	go func() {
		defer close(stop)
		buf := make([]byte, 64<<10)
		for {
			n, err := tcp.Read(buf)
			if n > 0 && write(websocket.BinaryMessage, buf[:n]) != nil {
				return
			}
			if err != nil {
				wmu.Lock()
				ws.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseNormalClosure, "debugger closed"), time.Now().Add(time.Second))
				wmu.Unlock()
				return
			}
		}
	}()
	go func() {
		<-stop
		ws.Close()
	}()
	defer tcp.Close()
	ws.SetReadLimit(16 << 20)
	for {
		_, msg, err := ws.ReadMessage()
		if err != nil {
			return
		}
		if _, err := tcp.Write(msg); err != nil {
			return
		}
	}
}

func (a *App) wsDebug(w http.ResponseWriter, r *http.Request) {
	s := a.getSession(r.PathValue("id"))
	if s == nil {
		httpError(w, 404, "no such session")
		return
	}
	s.mu.Lock()
	port := s.debugPort
	s.mu.Unlock()
	if port == 0 {
		httpError(w, 404, "not a debug session")
		return
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	tcp, err := dialDebug(port, s.done, debugDialMax)
	if err != nil {
		b, _ := json.Marshal(map[string]string{"type": "error", "error": err.Error()})
		conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
		conn.WriteMessage(websocket.TextMessage, b)
		return
	}
	relayDAP(conn, tcp)
}
