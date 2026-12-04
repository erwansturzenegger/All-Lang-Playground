package main

import (
	"os"
	"path/filepath"
	"testing"
)

const testCatalog = `{"langs":[
{"id":"java","name":"Java","extensions":[".java"],"fileRun":{".java":"jbang {file}"},
 "projectRun":[{"marker":"pom.xml","command":"mvn compile"}]},
{"id":"dotnet","name":"dotnet","extensions":[".cs"],"fileRun":{".cs":"dotnet run {file}"},
 "projectRun":[{"marker":"*.csproj","command":"dotnet run"}]},
{"id":"node","name":"Node","extensions":[".js"],"fileRun":{".js":"node {file}"}},
{"id":"bun","name":"Bun","extensions":[".js"],"fileRun":{".js":"bun {file}"}}]}`

func testApp(t *testing.T) *App {
	ws, ld := t.TempDir(), t.TempDir()
	os.WriteFile(filepath.Join(ld, "catalog.json"), []byte(testCatalog), 0o644)
	return &App{Cfg: Config{Workspace: ws, LangsDir: ld}}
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
	for _, c := range cases {
		r, err := a.detect(c.path, c.force)
		if err != nil {
			t.Fatalf("%s: %v", c.path, err)
		}
		if r.Lang != c.lang || r.Cwd != c.cwd || r.Command != c.cmd || r.Project != c.proj {
			t.Errorf("%s: got %+v", c.path, r)
		}
	}
	if _, err := a.detect("foo.xyz", ""); err == nil {
		t.Error("expected error")
	}
	// bun installé => préféré pour .js
	a.runtime().images["bun"] = 1
	if r, _ := a.detect("a.js", ""); r.Lang != "bun" {
		t.Errorf("installed preference: %+v", r)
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
