package main

import (
	"bytes"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestDebugSpecValidate(t *testing.T) {
	ok := &debugSpec{FileRun: map[string]string{".py": "python -m debugpy --listen {port} {file}"}}
	if err := ok.validate(); err != nil {
		t.Fatal(err)
	}
	bad := []*debugSpec{
		{},
		{FileRun: map[string]string{".py": "python {file}"}},
		{FileRun: map[string]string{"py": "x {port}"}},
		{ProjectRun: []projectRun{{Marker: "", Command: "x {port}"}}},
		{FileRun: map[string]string{".py": "x {port}"}, Request: "connect"},
	}
	for i, d := range bad {
		if d.validate() == nil {
			t.Errorf("case %d: invalid debug spec accepted", i)
		}
	}
	m := mfJSON("lang-py", "py", "3", []string{"3"}, `,"extensions":[".py"],"debug":{"fileRun":{".py":"python {file}"}}`)
	if _, err := parseManifest([]byte(m)); err == nil || !strings.Contains(err.Error(), "{port}") {
		t.Fatalf("manifest with a debug command lacking {port}: %v", err)
	}
}

func TestDetectDebug(t *testing.T) {
	a := testApp(t)
	touch(t, a, "demo/Main.java", "")
	touch(t, a, "proj/pom.xml", "")
	touch(t, a, "proj/src/App.java", "")
	touch(t, a, "o/.alllang.json", `{"command":"make run","debug":"make debug PORT={port}"}`)
	touch(t, a, "o/A.java", "")
	touch(t, a, "p/.alllang.json", `{"command":"make run"}`)
	touch(t, a, "p/B.java", "")
	touch(t, a, "a.js", "")

	cases := []struct{ path, cwd, cmd string }{
		{"demo/Main.java", "demo", "jdbg {port} Main.java"},
		{"proj/src/App.java", "proj", "mvn debug -p {port}"},
		{"o/A.java", "o", "make debug PORT={port}"},
		{"p/B.java", "p", "jdbg {port} B.java"}, // no "debug" key: the language's debug command
	}
	for _, c := range cases {
		r, err := a.detectMode(c.path, "", "", true)
		if err != nil {
			t.Fatalf("%s: %v", c.path, err)
		}
		if r.Cwd != c.cwd || r.Command != c.cmd {
			t.Errorf("%s: got cwd=%q cmd=%q, want %q %q", c.path, r.Cwd, r.Command, c.cwd, c.cmd)
		}
	}
	// the normal run is untouched
	if r, _ := a.detect("o/A.java", "", ""); r.Command != "make run" {
		t.Errorf("run command changed: %q", r.Command)
	}
	if _, err := a.detectMode("a.js", "node", "", true); err == nil || !strings.Contains(err.Error(), "no debugger") {
		t.Errorf("language without debugger: %v", err)
	}
	for _, l := range a.catalog() {
		if (l.ID == "java") != (l.Debug != nil) {
			t.Errorf("%s: debug section %v", l.ID, l.Debug != nil)
		}
	}
}

func TestExpandDebugConfig(t *testing.T) {
	cfg := map[string]any{"port": "{port}", "url": "ws://h:{port}/x", "cwd": "{cwd}", "nested": []any{map[string]any{"root": "{workspace}"}}, "n": 3.0}
	cfg["inspect"] = "{port2}"
	out := expandDebugConfig(cfg, 4711, 4712, `my "dir"`)
	if out["port"] != 4711.0 || out["inspect"] != 4712.0 || out["url"] != "ws://h:4711/x" || out["cwd"] != `/workspace/my "dir"` || out["n"] != 3.0 {
		t.Fatalf("expanded: %#v", out)
	}
	if out["nested"].([]any)[0].(map[string]any)["root"] != "/workspace" {
		t.Fatalf("nested: %#v", out["nested"])
	}
	if cfg["port"] != "{port}" {
		t.Fatal("input modified")
	}
}

// The relay waits for the agent to listen, then copies bytes both ways.
func TestDebugRelay(t *testing.T) {
	port, err := freePort()
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer c.Close()
		tcp, err := dialDebug(port, done, 5*time.Second)
		if err != nil {
			t.Error(err)
			return
		}
		relayDAP(c, tcp)
	}))
	defer srv.Close()

	// the agent starts listening only after the browser connected
	go func() {
		time.Sleep(300 * time.Millisecond)
		l, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(port))
		if err != nil {
			t.Error(err)
			return
		}
		defer l.Close()
		c, err := l.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		buf := make([]byte, 1024)
		n, _ := c.Read(buf)
		c.Write(bytes.ToUpper(buf[:n])) // echo, upper-cased
		time.Sleep(200 * time.Millisecond)
	}()

	ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer ws.Close()
	msg := "Content-Length: 2\r\n\r\n{}"
	if err := ws.WriteMessage(websocket.BinaryMessage, []byte(msg)); err != nil {
		t.Fatal(err)
	}
	ws.SetReadDeadline(time.Now().Add(5 * time.Second))
	var got []byte
	for len(got) < len(msg) {
		_, b, err := ws.ReadMessage()
		if err != nil {
			t.Fatalf("read: %v (got %q)", err, got)
		}
		got = append(got, b...)
	}
	if string(got) != strings.ToUpper(msg) {
		t.Fatalf("relayed %q", got)
	}
	// the agent closing ends the WebSocket
	if _, _, err := ws.ReadMessage(); err == nil {
		t.Fatal("websocket still open after the agent closed")
	}
}

func TestDialDebugGivesUpWhenSessionEnds(t *testing.T) {
	port, _ := freePort()
	done := make(chan struct{})
	close(done)
	start := time.Now()
	if _, err := dialDebug(port, done, 10*time.Second); err == nil || time.Since(start) > 2*time.Second {
		t.Fatalf("err=%v after %v", err, time.Since(start))
	}
}
