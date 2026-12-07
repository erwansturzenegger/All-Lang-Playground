package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func testMux(a *App) *http.ServeMux {
	mux := http.NewServeMux()
	registerRuntime(mux, a)
	registerDebug(mux, a)
	return mux
}

func do(mux *http.ServeMux, method, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestProjectVersionEndpoint(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	touch(t, a, "proj/pom.xml", "")
	touch(t, a, "proj/src/A.java", "")
	touch(t, a, "proj/.alllang.json", `{"lang":"java","command":"mvn x","extra":{"k":1}}`)

	rec := do(mux, "POST", "/_/api/project/version", `{"path":"proj/src/A.java","lang":"java","version":"17.0.2"}`)
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	b, _ := os.ReadFile(filepath.Join(a.Cfg.Workspace, "proj", ".alllang.json"))
	var doc map[string]any
	if err := json.Unmarshal(b, &doc); err != nil {
		t.Fatal(err)
	}
	if doc["versions"].(map[string]any)["java"] != "17" || doc["command"] != "mvn x" || doc["extra"] == nil {
		t.Errorf("merge lost keys: %s", b)
	}
	// loose file: written next to it
	touch(t, a, "loose/B.java", "")
	if rec := do(mux, "POST", "/_/api/project/version", `{"path":"loose/B.java","lang":"java","version":"21"}`); rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if _, err := os.Stat(filepath.Join(a.Cfg.Workspace, "loose", ".alllang.json")); err != nil {
		t.Error(err)
	}
	for _, bad := range []string{
		`{"path":"proj/src/A.java","lang":"java","version":"9"}`,
		`{"path":"proj/src/A.java","lang":"core","version":"1"}`,
		`{"path":"proj/src/A.java","lang":"nope","version":"1"}`,
		`{`,
	} {
		if rec := do(mux, "POST", "/_/api/project/version", bad); rec.Code < 400 {
			t.Errorf("%s: %d", bad, rec.Code)
		}
	}
	// detect now sees the pin
	if r, _ := a.detect("proj/src/A.java", "", ""); r.Version != "17" || r.VersionSource != "alllang.json" {
		t.Errorf("%+v", r)
	}
}

func TestPluginsEndpointsShape(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	rec := do(mux, "GET", "/_/api/plugins", "")
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	var resp pluginsResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if len(resp.Plugins) != 4 || !resp.FirstRun || resp.CoreVersion != version || resp.Registry.OK {
		t.Errorf("%+v", resp)
	}
	if rec := do(mux, "POST", "/_/api/plugins/lang-nope/install", ""); rec.Code != 404 && rec.Code != 503 {
		t.Errorf("unknown plugin install: %d", rec.Code)
	}
	if rec := do(mux, "POST", "/_/api/plugins/lang-java/uninstall", `{}`); rec.Code != 200 {
		t.Errorf("uninstall: %d %s", rec.Code, rec.Body)
	}
	if rec := do(mux, "POST", "/_/api/plugins/lang-java/uninstall", `{}`); rec.Code != 404 {
		t.Errorf("second uninstall: %d", rec.Code)
	}
	if a.lang("java") == nil || a.langInstalled("java") {
		t.Error("bundled language is still known but not installed")
	}
	var langs []LangInfo
	rec = do(mux, "GET", "/_/api/langs", "")
	json.Unmarshal(rec.Body.Bytes(), &langs)
	for _, l := range langs {
		if l.ID == "java" {
			t.Error("uninstalled plugin must not be listed")
		}
	}
	if len(langs) == 0 || langs[0].ID != "core" {
		t.Errorf("core first: %+v", langs)
	}
	// firstrun with an empty list only flips the flag
	rec = do(mux, "POST", "/_/api/firstrun", `{"plugins":[]}`)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"jobIds":[]`) {
		t.Errorf("firstrun: %d %s", rec.Code, rec.Body)
	}
	if a.plugins().view().FirstRun {
		t.Error("firstRun must be false afterwards")
	}
	if rec := do(mux, "POST", "/_/api/firstrun", `{"plugins":["lang-nope"]}`); rec.Code != 404 {
		t.Errorf("firstrun unknown: %d", rec.Code)
	}
}

func TestLangsConfig(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	a.runtime().images["java@17"] = 5
	a.runtime().refAt = time.Now() // no docker in unit tests: keep the faked cache
	if rec := do(mux, "PUT", "/_/api/langs/java/config", `{"version":"17","memLimitMB":512,"default":true}`); rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if a.memLimitMB("java", "17") != 512 || a.memLimitMB("java", "21") != a.lang("java").DefaultMemMB {
		t.Error("per-version memory limit")
	}
	if a.defaultVer(a.lang("java")) != "17" {
		t.Error("default version")
	}
	// memLimitMB omitted keeps the limit
	do(mux, "PUT", "/_/api/langs/java/config", `{"version":"17"}`)
	if a.memLimitMB("java", "17") != 512 {
		t.Error("omitted memLimitMB must not reset the limit")
	}
	for _, bad := range []string{`{"version":"17","memLimitMB":10}`, `{"version":"99"}`} {
		if rec := do(mux, "PUT", "/_/api/langs/java/config", bad); rec.Code != 400 {
			t.Errorf("%s: %d", bad, rec.Code)
		}
	}
	if rec := do(mux, "PUT", "/_/api/langs/core/config", `{}`); rec.Code != 400 {
		t.Errorf("core: %d", rec.Code)
	}
	// persisted across a reload
	st := newStateStore(a.Cfg.StateDir)
	if p := st.get("lang-java"); p == nil || p.DefaultVersion != "17" || p.Versions["17"].MemLimitMB != 512 {
		t.Errorf("state: %+v", p)
	}
	// listing exposes versions
	var langs []LangInfo
	json.Unmarshal(do(mux, "GET", "/_/api/langs", "").Body.Bytes(), &langs)
	for _, l := range langs {
		if l.ID == "java" && (l.DefaultVersion != "17" || len(l.Versions) != 2 || !l.Installed || l.PluginID != "lang-java") {
			t.Errorf("%+v", l)
		}
	}
}

func TestPatchSession(t *testing.T) {
	a := testApp(t)
	mux := testMux(a)
	s := &Session{p: sessionParams{Kind: "term", Lang: "java", Version: "21"}, done: make(chan struct{}), ring: &ring{max: 8}}
	s.info = SessionInfo{ID: "s1", Kind: "term", Lang: "java", Version: "21", Title: "Terminal java 21", State: "running"}
	a.runtime().sessions["s1"] = s
	rec := do(mux, "PATCH", "/_/api/sessions/s1", `{"title":"  build shell "}`)
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	var info SessionInfo
	json.Unmarshal(rec.Body.Bytes(), &info)
	if info.Title != "build shell" || info.Version != "21" {
		t.Errorf("%+v", info)
	}
	// empty title resets to the derived one
	json.Unmarshal(do(mux, "PATCH", "/_/api/sessions/s1", `{"title":""}`).Body.Bytes(), &info)
	if info.Title != "Terminal java 21" {
		t.Errorf("%+v", info)
	}
	if rec := do(mux, "PATCH", "/_/api/sessions/s1", `{}`); rec.Code != 400 {
		t.Errorf("%d", rec.Code)
	}
	if rec := do(mux, "PATCH", "/_/api/sessions/s1", `{"title":"`+strings.Repeat("x", 101)+`"}`); rec.Code != 400 {
		t.Errorf("%d", rec.Code)
	}
	if rec := do(mux, "PATCH", "/_/api/sessions/nope", `{"title":"x"}`); rec.Code != 404 {
		t.Errorf("%d", rec.Code)
	}
	if got := a.listSessions(); len(got) != 1 || got[0].Title != "Terminal java 21" || got[0].Version != "21" {
		t.Errorf("%+v", got)
	}
}
