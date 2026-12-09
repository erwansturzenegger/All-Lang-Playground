package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestValidateEnv(t *testing.T) {
	many := map[string]string{}
	for i := 0; i < 65; i++ {
		many["K"+string(rune('A'+i%26))+strings.Repeat("x", i/26)] = "v"
	}
	exactly64 := map[string]string{}
	for k := range many {
		if len(exactly64) < 64 {
			exactly64[k] = "v"
		}
	}
	for _, tc := range []struct {
		name string
		env  map[string]string
		bad  string // substring of the error, "" = accepted
	}{
		{"nil", nil, ""},
		{"simple", map[string]string{"FOO": "bar", "_x1": "", "a_B": "é ü"}, ""},
		{"64 entries", exactly64, ""},
		{"65 entries", many, "at most 64"},
		{"empty key", map[string]string{"": "x"}, "invalid name"},
		{"digit first", map[string]string{"1A": "x"}, "invalid name"},
		{"dash", map[string]string{"A-B": "x"}, "invalid name"},
		{"equals", map[string]string{"A=B": "x"}, "invalid name"},
		{"non ascii key", map[string]string{"é": "x"}, "invalid name"},
		{"key 128", map[string]string{strings.Repeat("K", 128): "x"}, ""},
		{"key 129", map[string]string{strings.Repeat("K", 129): "x"}, "invalid name"},
		{"value 4096", map[string]string{"K": strings.Repeat("v", 4096)}, ""},
		{"value 4097", map[string]string{"K": strings.Repeat("v", 4097)}, "longer than"},
		{"nul", map[string]string{"K": "a\x00b"}, "NUL"},
		{"TERM", map[string]string{"TERM": "dumb"}, "cannot be overridden"},
		{"PG_SESSION", map[string]string{"PG_SESSION": "x"}, "cannot be overridden"},
		{"COLUMNS", map[string]string{"COLUMNS": "1"}, "cannot be overridden"},
		{"LINES", map[string]string{"LINES": "1"}, "cannot be overridden"},
	} {
		err := validateEnv(tc.env)
		if tc.bad == "" && err != nil || tc.bad != "" && (err == nil || !strings.Contains(err.Error(), tc.bad)) {
			t.Errorf("%s: %v", tc.name, err)
		}
		if err != nil {
			if he, ok := err.(*httpErr); !ok || he.code != 400 {
				t.Errorf("%s: want 400, got %v", tc.name, err)
			}
		}
	}
}

func TestEnvList(t *testing.T) {
	if envList(nil) != nil {
		t.Error("nil")
	}
	got := envList(map[string]string{"B": "2", "A": "1=x", "C": ""})
	if want := []string{"A=1=x", "B=2", "C="}; !reflect.DeepEqual(got, want) {
		t.Errorf("%v", got)
	}
}

// runCore starts a core session and returns its output once it has finished.
func runCore(t *testing.T, a *App, p sessionParams) (*Session, string) {
	t.Helper()
	p.Kind, p.Lang = "run", "core"
	s, err := a.startSession(p)
	if err != nil {
		t.Fatal(err)
	}
	return s, waitOutput(t, s)
}

func waitOutput(t *testing.T, s *Session) string {
	t.Helper()
	select {
	case <-s.done:
	case <-time.After(10 * time.Second):
		t.Fatal("session did not finish")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return string(s.ring.snapshot())
}

func TestSessionEnvReachesProcess(t *testing.T) {
	if _, err := os.Stat("/bin/bash"); err != nil {
		if _, err := os.Stat("/usr/bin/bash"); err != nil {
			t.Skip("bash not available")
		}
	}
	a := testApp(t)
	mux := testMux(a)
	s, out := runCore(t, a, sessionParams{Command: `printf '%s|%s|%s' "$FOO" "$BAR" "$TERM"`, Title: "my run",
		Env: map[string]string{"FOO": "hello world", "BAR": "$x'\"q"}})
	if out != "hello world|$x'\"q|xterm-256color" {
		t.Errorf("env: %q", out)
	}
	if got := s.snapshotInfo().Title; got != "my run" {
		t.Errorf("title: %q", got)
	}
	// a restart keeps the variables
	rec := do(mux, "POST", "/_/api/sessions/"+s.info.ID+"/restart", "")
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	var info SessionInfo
	json.Unmarshal(rec.Body.Bytes(), &info)
	if info.Title != "my run" {
		t.Errorf("restart title: %q", info.Title)
	}
	if out := waitOutput(t, a.getSession(info.ID)); out != "hello world|$x'\"q|xterm-256color" {
		t.Errorf("restart env: %q", out)
	}
	// through HTTP: a created run with env and title
	rec = do(mux, "POST", "/_/api/sessions", `{"kind":"run","lang":"core","command":"printf %s \"$FOO\"","title":"via http","env":{"FOO":"http"}}`)
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	json.Unmarshal(rec.Body.Bytes(), &info)
	if info.Title != "via http" || !strings.Contains(waitOutput(t, a.getSession(info.ID)), "http") {
		t.Errorf("%+v", info)
	}
}

func TestSessionEnvRejected(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	for _, body := range []string{
		`{"kind":"run","lang":"core","command":"true","env":{"TERM":"x"}}`,
		`{"kind":"term","lang":"core","env":{"1bad":"x"}}`,
		`{"kind":"run","lang":"core","command":"true","env":{"K":"a\u0000b"}}`,
	} {
		rec := do(mux, "POST", "/_/api/sessions", body)
		if rec.Code != 400 || !strings.Contains(rec.Body.String(), "env") {
			t.Errorf("%s: %d %s", body, rec.Code, rec.Body)
		}
	}
	// the debug endpoint hands env to the same validation
	rec := do(mux, "POST", "/_/api/debug", `{"lang":"java","version":"21","command":"jdbg {port} A.java","env":{"LINES":"3"}}`)
	if rec.Code != 400 || !strings.Contains(rec.Body.String(), "LINES") {
		t.Errorf("debug: %d %s", rec.Code, rec.Body)
	}
}

func getConfigs(t *testing.T, a *App) []RunConfig {
	t.Helper()
	rec := do(testMux(a), "GET", "/_/api/runconfigs", "")
	if rec.Code != 200 {
		t.Fatalf("GET %d %s", rec.Code, rec.Body)
	}
	var r struct {
		Configs []RunConfig `json:"configs"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &r); err != nil || r.Configs == nil {
		t.Fatalf("%v %s", err, rec.Body)
	}
	return r.Configs
}

func TestRunConfigsRoundTrip(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	if rec := do(mux, "GET", "/_/api/runconfigs", ""); rec.Code != 200 || strings.TrimSpace(rec.Body.String()) != `{"configs":[]}` {
		t.Fatalf("missing file: %d %s", rec.Code, rec.Body)
	}
	touch(t, a, "src/Main.java", "")
	in := `{"configs":[
	 {"id":"a-1","name":"Main","kind":"file","path":"src/Main.java","lang":"java","version":"21","cwd":"src","args":"--x","env":{"B":"2","A":"1"},"memLimitMB":512,"bogus":true},
	 {"id":"b_2","name":" Build ","kind":"command","command":"mvn test","cwd":""}]}`
	rec := do(mux, "PUT", "/_/api/runconfigs", in)
	if rec.Code != 200 {
		t.Fatalf("PUT %d %s", rec.Code, rec.Body)
	}
	want := []RunConfig{
		{ID: "a-1", Name: "Main", Kind: "file", Path: "src/Main.java", Lang: "java", Version: "21", Cwd: "src", Args: "--x", Env: map[string]string{"A": "1", "B": "2"}, MemLimitMB: 512},
		{ID: "b_2", Name: "Build", Kind: "command", Command: "mvn test"},
	}
	var put struct{ Configs []RunConfig }
	json.Unmarshal(rec.Body.Bytes(), &put)
	if !reflect.DeepEqual(put.Configs, want) || !reflect.DeepEqual(getConfigs(t, a), want) {
		t.Errorf("put %+v\nget %+v", put.Configs, getConfigs(t, a))
	}
	file := filepath.Join(a.Cfg.Workspace, ".alllang", "run.json")
	b, _ := os.ReadFile(file)
	if strings.Contains(string(b), "bogus") || !strings.HasSuffix(string(b), "}\n") || !strings.Contains(string(b), "\n      \"id\": \"a-1\"") {
		t.Errorf("file format: %s", b)
	}
	if fi, _ := os.Stat(file); fi.Mode().Perm() != 0o644 {
		t.Errorf("mode %v", fi.Mode())
	}
	if fi, _ := os.Stat(filepath.Dir(file)); fi.Mode().Perm() != 0o755 {
		t.Errorf("dir mode %v", fi.Mode())
	}
	// no temp file left behind, also after a rewrite and after a rejected request
	do(mux, "PUT", "/_/api/runconfigs", `{"configs":[]}`)
	do(mux, "PUT", "/_/api/runconfigs", `{"configs":[{"id":"x"}]}`)
	ents, _ := os.ReadDir(filepath.Dir(file))
	if len(ents) != 1 || ents[0].Name() != "run.json" {
		t.Errorf("leftovers: %v", ents)
	}
	if got := getConfigs(t, a); len(got) != 0 {
		t.Errorf("empty list: %+v", got)
	}
}

func TestRunConfigsValidation(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	many := make([]string, 201)
	for i := range many {
		many[i] = `{"id":"i` + string(rune('a'+i%26)) + strings.Repeat("z", i/26) + `","name":"n` + string(rune('a'+i%26)) + strings.Repeat("z", i/26) + `","kind":"command"}`
	}
	ok := `{"id":"a","name":"A","kind":"command"}`
	one := func(c string) string { return `{"configs":[` + c + `]}` }
	for _, tc := range []struct {
		name, body string
		code       int
	}{
		{"bad json", `{`, 400},
		{"201 configs", `{"configs":[` + strings.Join(many, ",") + `]}`, 400},
		{"200 configs", `{"configs":[` + strings.Join(many[:200], ",") + `]}`, 200},
		{"too large", `{"configs":[{"id":"a","name":"` + strings.Repeat("x", 300<<10) + `","kind":"command"}]}`, 413},
		{"empty id", one(`{"id":"","name":"A","kind":"command"}`), 400},
		{"bad id", one(`{"id":"a b","name":"A","kind":"command"}`), 400},
		{"long id", one(`{"id":"` + strings.Repeat("a", 65) + `","name":"A","kind":"command"}`), 400},
		{"dup id", `{"configs":[` + ok + `,{"id":"a","name":"B","kind":"command"}]}`, 400},
		{"empty name", one(`{"id":"a","name":"  ","kind":"command"}`), 400},
		{"long name", one(`{"id":"a","name":"` + strings.Repeat("n", 121) + `","kind":"command"}`), 400},
		{"dup name ci", `{"configs":[` + ok + `,{"id":"b","name":"a","kind":"command"}]}`, 400},
		{"bad kind", one(`{"id":"a","name":"A","kind":"dir"}`), 400},
		{"no kind", one(`{"id":"a","name":"A"}`), 400},
		{"long lang", one(`{"id":"a","name":"A","kind":"file","lang":"` + strings.Repeat("l", 65) + `"}`), 400},
		{"long version", one(`{"id":"a","name":"A","kind":"file","version":"` + strings.Repeat("1", 65) + `"}`), 400},
		{"long command", one(`{"id":"a","name":"A","kind":"command","command":"` + strings.Repeat("c", 4097) + `"}`), 400},
		{"long args", one(`{"id":"a","name":"A","kind":"command","args":"` + strings.Repeat("c", 4097) + `"}`), 400},
		{"neg mem", one(`{"id":"a","name":"A","kind":"command","memLimitMB":-1}`), 400},
		{"huge mem", one(`{"id":"a","name":"A","kind":"command","memLimitMB":65537}`), 400},
		{"max mem", one(`{"id":"a","name":"A","kind":"command","memLimitMB":65536}`), 200},
		{"reserved env", one(`{"id":"a","name":"A","kind":"command","env":{"TERM":"x"}}`), 400},
		{"bad env key", one(`{"id":"a","name":"A","kind":"command","env":{"a b":"x"}}`), 400},
		{"path dotdot", one(`{"id":"a","name":"A","kind":"file","path":"../etc/passwd"}`), 400},
		{"path nested dotdot", one(`{"id":"a","name":"A","kind":"file","path":"a/../../x"}`), 400},
		{"path absolute", one(`{"id":"a","name":"A","kind":"file","path":"/etc/passwd"}`), 400},
		{"path backslash", one(`{"id":"a","name":"A","kind":"file","path":"..\\x"}`), 400},
		{"path drive", one(`{"id":"a","name":"A","kind":"file","path":"C:/x"}`), 400},
		{"cwd dotdot", one(`{"id":"a","name":"A","kind":"command","cwd":".."}`), 400},
		{"cwd absolute", one(`{"id":"a","name":"A","kind":"command","cwd":"/tmp"}`), 400},
		{"cwd nul", one(`{"id":"a","name":"A","kind":"command","cwd":"a\u0000b"}`), 400},
		{"path not existing yet", one(`{"id":"a","name":"A","kind":"file","path":"new/File.java","cwd":"new"}`), 200},
	} {
		rec := do(mux, "PUT", "/_/api/runconfigs", tc.body)
		if rec.Code != tc.code {
			t.Errorf("%s: %d %.200s", tc.name, rec.Code, rec.Body)
		}
	}
}

func TestRunConfigsSymlinkEscape(t *testing.T) {
	a := testApp(t)
	out := t.TempDir()
	if err := os.Symlink(out, filepath.Join(a.Cfg.Workspace, "link")); err != nil {
		t.Skip("symlinks unavailable")
	}
	rec := do(testMux(a), "PUT", "/_/api/runconfigs", `{"configs":[{"id":"a","name":"A","kind":"command","cwd":"link"}]}`)
	if rec.Code != 400 || !strings.Contains(rec.Body.String(), "inside the workspace") {
		t.Errorf("%d %s", rec.Code, rec.Body)
	}
}

func TestRunConfigsCorruptFile(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	touch(t, a, ".alllang/run.json", `{"configs": [`)
	rec := do(mux, "GET", "/_/api/runconfigs", "")
	if rec.Code != 409 || !strings.Contains(rec.Body.String(), ".alllang/run.json") {
		t.Errorf("%d %s", rec.Code, rec.Body)
	}
	// saving replaces the damaged file
	if rec := do(mux, "PUT", "/_/api/runconfigs", `{"configs":[]}`); rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if rec := do(mux, "GET", "/_/api/runconfigs", ""); rec.Code != 200 {
		t.Errorf("%d %s", rec.Code, rec.Body)
	}
}
