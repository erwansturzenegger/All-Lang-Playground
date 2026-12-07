package main

import (
	"os"
	"path/filepath"
	"testing"
)

func mfJSON(id, lang, def string, versions []string, extra string) string {
	vs := ""
	for i, v := range versions {
		if i > 0 {
			vs += ","
		}
		vs += `{"version":"` + v + `","label":"` + v + `","buildArgs":{"VERSION":"` + v + `"}}`
	}
	return `{"schema":1,"id":"` + id + `","type":"language","version":"1.0.0","name":"` + lang + `",
 "compat":{"core":">=1.0.0"},
 "language":{"id":"` + lang + `","defaultVersion":"` + def + `","versions":[` + vs + `]` + extra + `}}`
}

// testApp: bundled plugins java/dotnet/node/bun, all installed in state.
func testApp(t *testing.T) *App {
	ws, pd, sd := t.TempDir(), t.TempDir(), t.TempDir()
	plugs := map[string]string{
		"lang-java": mfJSON("lang-java", "java", "21", []string{"21", "17"}, `,"extensions":[".java"],"fileRun":{".java":"jbang {file}"},"format":{".java":"jfmt {files}"},
 "projectRun":[{"marker":"pom.xml","command":"mvn compile"}],
 "versionFiles":[{"file":".java-version"},{"file":"pom.xml","regex":"<maven\\.compiler\\.release>(\\d+)<"}],
 "toolVersions":{"asdf":"java"},
 "debug":{"fileRun":{".java":"jdbg {port} {file}"},"projectRun":[{"marker":"pom.xml","command":"mvn debug -p {port}"}],"config":{"port":"{port}","root":"{cwd}"}}`),
		"lang-dotnet": mfJSON("lang-dotnet", "dotnet", "10", []string{"10"}, `,"extensions":[".cs"],"fileRun":{".cs":"dotnet run {file}"},
 "projectRun":[{"marker":"*.csproj","command":"dotnet run"}]`),
		"lang-node": mfJSON("lang-node", "node", "24", []string{"24"}, `,"extensions":[".js"],"fileRun":{".js":"node {file}"}`),
		"lang-bun":  mfJSON("lang-bun", "bun", "1", []string{"1"}, `,"extensions":[".js"],"fileRun":{".js":"bun {file}"}`),
	}
	for id, m := range plugs {
		os.MkdirAll(filepath.Join(pd, id), 0o755)
		os.WriteFile(filepath.Join(pd, id, "manifest.json"), []byte(m), 0o644)
	}
	a := &App{Cfg: Config{Workspace: ws, PluginsDir: pd, StateDir: sd, PluginRegistry: "off"}}
	for id := range plugs {
		if err := a.plugins().st.update(id, func(p *pluginState) { p.Version, p.Source = "1.0.0", "bundled" }); err != nil {
			t.Fatal(err)
		}
	}
	return a
}

func touch(t *testing.T, a *App, rel, content string) {
	p := filepath.Join(a.Cfg.Workspace, rel)
	os.MkdirAll(filepath.Dir(p), 0o755)
	os.WriteFile(p, []byte(content), 0o644)
}

func TestDetect(t *testing.T) {
	a := testApp(t)
	touch(t, a, "demo/Main.java", "")
	touch(t, a, "my dir/My File.java", "")
	touch(t, a, "proj/pom.xml", "")
	touch(t, a, "proj/src/App.java", "")
	touch(t, a, "x/app.csproj", "")
	touch(t, a, "x/Program.cs", "")
	touch(t, a, "o/.alllang.json", `{"lang":"core","command":"make {name}"}`)
	touch(t, a, "o/z/a.java", "")
	touch(t, a, "run.sh", "")
	touch(t, a, "a.js", "")

	cases := []struct {
		path, force, lang, cwd, cmd string
		proj                        bool
	}{
		{"demo/Main.java", "", "java", "demo", "jbang Main.java", false},
		{"my dir/My File.java", "", "java", "my dir", "jbang 'My File.java'", false},
		{"proj/src/App.java", "", "java", "proj", "mvn compile", true},
		{"x/Program.cs", "", "dotnet", "x", "dotnet run", true},
		{"o/z/a.java", "", "core", "o", "make a", true},
		{"run.sh", "", "core", "", "bash run.sh", false},
		{"a.js", "", "node", "", "node a.js", false},
		{"a.js", "bun", "bun", "", "bun a.js", false},
	}
	a.runtime().images["node@24"] = 1 // several languages handle .js: the installed one wins
	for _, c := range cases {
		r, err := a.detect(c.path, c.force, "")
		if err != nil {
			t.Fatalf("%s: %v", c.path, err)
		}
		if r.Lang != c.lang || r.Cwd != c.cwd || r.Command != c.cmd || r.Project != c.proj {
			t.Errorf("%s: got %+v", c.path, r)
		}
	}
	if _, err := a.detect("foo.xyz", "", ""); err == nil {
		t.Error("expected error")
	}
	// bun installed too: first installed language in catalog order (bun < node)
	a.runtime().images["bun@1"] = 1
	if r, _ := a.detect("a.js", "", ""); r.Lang != "bun" {
		t.Errorf("installed preference: %+v", r)
	}
}

func TestDetectVersion(t *testing.T) {
	a := testApp(t)
	a.runtime().images["java@21"] = 1
	a.runtime().images["java@17"] = 1
	touch(t, a, "plain/A.java", "")
	touch(t, a, "pinned/A.java", "")
	touch(t, a, "pinned/.alllang.json", `{"versions":{"java":"17.0.2"}}`)
	touch(t, a, "mvn/pom.xml", "<maven.compiler.release>17</maven.compiler.release>")
	touch(t, a, "mvn/A.java", "")
	touch(t, a, "tv/.tool-versions", "nodejs 22\njava temurin-17.0.9 # c\n")
	touch(t, a, "tv/A.java", "")
	touch(t, a, "jv/.java-version", "21.0.1\n")
	touch(t, a, "jv/A.java", "")

	cases := []struct{ path, req, ver, src string }{
		{"plain/A.java", "", "21", "default"},
		{"plain/A.java", "17", "17", "request"},
		{"pinned/A.java", "", "17", "alllang.json"},
		{"pinned/A.java", "21", "21", "request"},
		{"mvn/A.java", "", "17", "pom.xml"},
		{"tv/A.java", "", "17", ".tool-versions"},
		{"jv/A.java", "", "21", ".java-version"},
	}
	for _, c := range cases {
		r, err := a.detect(c.path, "", c.req)
		if err != nil {
			t.Fatal(err)
		}
		if r.Version != c.ver || r.VersionSource != c.src || !r.VersionInstalled || len(r.Versions) != 2 {
			t.Errorf("%s req=%q: got %+v", c.path, c.req, r)
		}
	}
	// not installed => reported as such
	delete(a.runtime().images, "java@17")
	if r, _ := a.detect("pinned/A.java", "", ""); r.Version != "17" || r.VersionInstalled {
		t.Errorf("uninstalled: %+v", r)
	}
	// legacy single "version" key
	touch(t, a, "leg/.alllang.json", `{"lang":"java","command":"make","version":"21"}`)
	touch(t, a, "leg/A.java", "")
	if r, _ := a.detect("leg/A.java", "", ""); r.Version != "21" || r.VersionSource != "alllang.json" {
		t.Errorf("legacy: %+v", r)
	}
}

func TestSessionVersionFallback(t *testing.T) {
	a := testApp(t)
	a.runtime().images["java@21"] = 1
	touch(t, a, "jv/.java-version", "17\n")
	touch(t, a, "pin/.alllang.json", `{"versions":{"java":"17"}}`)
	ll := a.lang("java")
	// soft source (version file) not installed: falls back to the installed default
	if v, err := a.sessionVersion(ll, sessionParams{Cwd: "jv"}); err != nil || v != "21" {
		t.Errorf("soft fallback: %q %v", v, err)
	}
	// hard source not installed: error
	if _, err := a.sessionVersion(ll, sessionParams{Cwd: "pin"}); err == nil {
		t.Error("expected not installed error")
	}
	if _, err := a.sessionVersion(ll, sessionParams{Cwd: "", Version: "17"}); err == nil {
		t.Error("expected not installed error for explicit request")
	}
	if v, _ := a.sessionVersion(ll, sessionParams{Cwd: "jv", Version: "21"}); v != "21" {
		t.Errorf("request: %q", v)
	}
}

func TestProjectVersion(t *testing.T) {
	a := testApp(t)
	touch(t, a, "proj/pom.xml", "")
	touch(t, a, "proj/src/A.java", "")
	touch(t, a, "proj/.alllang.json", `{"lang":"java","command":"mvn x"}`)
	ll := a.lang("java")
	if got := a.projectRoot("proj/src/A.java", ll); got != "proj" {
		t.Errorf("root: %q", got)
	}
	if got := a.projectRoot("loose/A.java", ll); got != "loose" {
		t.Errorf("root: %q", got)
	}
}

func TestRing(t *testing.T) {
	r := &ring{max: 8}
	r.write([]byte("abc"))
	r.write([]byte("defgh"))
	r.write([]byte("ij"))
	if string(r.snapshot()) != "cdefghij" {
		t.Fatal(string(r.snapshot()))
	}
	r.write([]byte("0123456789ABC"))
	if string(r.snapshot()) != "56789ABC" {
		t.Fatal(string(r.snapshot()))
	}
}

func TestLangForFileContent(t *testing.T) {
	a := testApp(t)
	pd := a.Cfg.PluginsDir
	for id, lang := range map[string]string{"lang-octave": "octave", "lang-objc": "objc", "lang-perl": "perl", "lang-prolog": "prolog"} {
		ext := map[string]string{"octave": ".m", "objc": ".m", "perl": ".pl", "prolog": ".pl"}[lang]
		os.MkdirAll(filepath.Join(pd, id), 0o755)
		os.WriteFile(filepath.Join(pd, id, "manifest.json"), []byte(mfJSON(id, lang, "1", []string{"1"}, `,"extensions":["`+ext+`"],"fileRun":{"`+ext+`":"run {file}"}`)), 0o644)
	}
	a.plugins().scanBundled(true)
	a.runtime().images["octave@1"] = 1
	a.runtime().images["perl@1"] = 1
	touch(t, a, "a.m", "x = 1;\ndisp(x)\n")
	touch(t, a, "b.m", "#import <Foundation/Foundation.h>\nint main(){}\n")
	touch(t, a, "c.M", "@interface Foo\n@end\n")
	touch(t, a, "a.pl", "use strict;\nprint \"hi\";\n")
	touch(t, a, "b.pl", "% facts\nparent(a, b).\nmain :- write(hi).\n")
	touch(t, a, "c.PL", ":- initialization(main).\n")
	for p, want := range map[string]string{"a.m": "octave", "b.m": "objc", "c.M": "objc", "a.pl": "perl", "b.pl": "prolog", "c.PL": "prolog"} {
		if l := a.langForFile(p); l == nil || l.ID != want {
			t.Errorf("%s: got %v want %s", p, l, want)
		}
	}
}
