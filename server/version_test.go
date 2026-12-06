package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNormalizeVersion(t *testing.T) {
	java := []string{"25", "21", "17", "11", "8"}
	py := []string{"3.13", "3.12", "3.9", "2.7"}
	php := []string{"8.4", "8.3"}
	golang := []string{"1.27", "1.26"}
	rust := []string{"stable", "nightly", "1.80"}
	cases := []struct {
		raw   string
		avail []string
		want  string
	}{
		{"17.0.2", java, "17"}, {"17", java, "17"}, {"21.0.1+12", java, "21"}, {"temurin-21.0.2", java, "21"},
		{"openjdk-17", java, "17"}, {"v8", java, "8"}, {"1.8.0_292", java, ""}, {"  25  ", java, "25"}, {"26", java, ""},
		{"3.13.1", py, "3.13"}, {"3.12.1", py, "3.12"}, {"3.9.18", py, "3.9"}, {"3.13.x", py, "3.13"}, {"3", py, "3.13"},
		{"^3.12", py, "3.12"}, {">=3.9", py, "3.9"}, {"~3.13.0", py, "3.13"}, {"3.10", py, ""}, {"2", py, "2.7"},
		{"^8.3", php, "8.3"}, {"8.4.1", php, "8.4"}, {"8.2", php, ""}, {"8", php, "8.4"},
		{"go 1.27.3", golang, "1.27"}, {"go1.26.1", golang, "1.26"}, {"1.27.0-rc1", golang, "1.27"},
		{"stable", rust, "stable"}, {"NIGHTLY", rust, "nightly"}, {"1.80.1", rust, "1.80"}, {"beta", rust, ""},
		{"", java, ""}, {"lts/*", java, ""}, {"1", php, ""},
	}
	for _, c := range cases {
		got, ok := normalizeVersion(c.raw, c.avail)
		if got != c.want || ok != (c.want != "") {
			t.Errorf("normalize(%q,%v)=%q,%v want %q", c.raw, c.avail, got, ok, c.want)
		}
	}
}

func TestParseToolVersions(t *testing.T) {
	content := "# comment\nnodejs 22.1.0 20.0.0\n  python   3.13.1  # inline\njava temurin-21.0.2\n"
	for tool, want := range map[string]string{"nodejs": "22.1.0", "python": "3.13.1", "java": "temurin-21.0.2", "ruby": ""} {
		if got := parseToolVersions(content, tool); got != want {
			t.Errorf("%s: %q want %q", tool, got, want)
		}
	}
}

func TestVersionFileExtract(t *testing.T) {
	plain := &versionFile{File: ".python-version"}
	if got := plain.extract("# pinned\n\n3.13.1\n3.12\n"); got != "3.13.1" {
		t.Errorf("plain: %q", got)
	}
	m, err := parseManifest([]byte(goodManifest))
	if err != nil {
		t.Fatal(err)
	}
	vf := &m.Language.VersionFiles[1]
	if vf.extract("java=21.0.1-tem") != "21" || vf.extract("nothing") != "" {
		t.Error("regex extract")
	}
}

func TestResolveVersionIn(t *testing.T) {
	ws := t.TempDir()
	w := func(rel, c string) {
		p := filepath.Join(ws, rel)
		os.MkdirAll(filepath.Dir(p), 0o755)
		os.WriteFile(p, []byte(c), 0o644)
	}
	m, err := parseManifest([]byte(strings.Replace(goodManifest, `{"version":"21","label":"21"}`, `{"version":"21","label":"21"},{"version":"17","label":"17"}`, 1)))
	if err != nil {
		t.Fatal(err)
	}
	spec := m.Language
	all := func(string) bool { return true }
	none := func(string) bool { return false }
	only := func(vs ...string) func(string) bool {
		return func(v string) bool {
			for _, x := range vs {
				if x == v {
					return true
				}
			}
			return false
		}
	}

	w("a/.alllang.json", `{"versions":{"java":"21.0.5"}}`)
	w("a/b/.java-version", "17\n")
	w("c/.java-version", "17.0.2\n")
	w("c/d/.alllang.json", `{"versions":{"python":"3.13"}}`)
	w("e/.tool-versions", "java 21.0.1\n")
	w("e/.java-version", "17\n")
	w("f/.sdkmanrc", "java=17.0.9-tem\n")
	w("g/.java-version", "garbage-version\n")

	cases := []struct {
		name, dir, req, def string
		inst                func(string) bool
		ver, src            string
		instd, implicit     bool
	}{
		{"request wins", "a/b", "17", "", all, "17", "request", true, false},
		{"unknown request ignored", "c", "99", "", all, "17", ".java-version", true, true},
		{"alllang.json beats nearer version file", "a/b", "", "", all, "21", "alllang.json", true, false},
		{"version file", "c", "", "", all, "17", ".java-version", true, true},
		{"walks up past unrelated alllang.json", "c/d", "", "", all, "17", ".java-version", true, true},
		{"file order beats tool-versions in same dir", "e", "", "", all, "17", ".java-version", true, true},
		{"sdkmanrc regex", "f", "", "", all, "17", ".sdkmanrc", true, true},
		{"unparsable file falls to default", "g", "", "", all, "25", "default", true, false},
		{"state default installed", "", "", "17", all, "17", "default", true, false},
		{"state default not installed -> manifest default", "", "", "17", only("25"), "25", "default", true, false},
		{"first installed when default missing", "", "", "", only("21"), "21", "default", true, false},
		{"nothing installed -> manifest default", "", "", "", none, "25", "default", false, false},
		{"not installed flag", "c", "", "", only("25"), "17", ".java-version", false, true},
	}
	for _, c := range cases {
		r := resolveVersionIn(ws, spec, c.dir, c.req, c.inst, c.def)
		if r.Version != c.ver || r.Source != c.src || r.Installed != c.instd || r.Implicit != c.implicit {
			t.Errorf("%s: got %+v", c.name, r)
		}
	}
}
