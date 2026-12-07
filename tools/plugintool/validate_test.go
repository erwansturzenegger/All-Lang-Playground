package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func errorsOf(issues []Issue) string {
	var s []string
	for _, i := range issues {
		if !i.Warn {
			s = append(s, i.Msg)
		}
	}
	return strings.Join(s, "\n")
}

func TestValidateFixturesOK(t *testing.T) {
	ms, issues := Validate("testdata/plugins")
	if len(ms) != 2 {
		t.Fatalf("want 2 plugins, got %d", len(ms))
	}
	if e := errorsOf(issues); e != "" {
		t.Fatalf("unexpected errors:\n%s", e)
	}
}

func TestValidateFailures(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(t *testing.T, root string)
		want   string
	}{
		{"bad version", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"version": "1.0.0"`, `"version": "1.0"`)
		}, "is not x.y.z"},
		{"bad id prefix", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"id": "lang-alpha"`, `"id": "foo-alpha"`)
		}, "must start with"},
		{"dir != id", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"id": "lang-alpha"`, `"id": "lang-gamma"`)
		}, "must equal id"},
		{"duplicate language", func(t *testing.T, r string) { sub(t, r, "lang-beta/manifest.json", `"id": "beta"`, `"id": "alpha"`) }, "duplicate language"},
		{"default not listed", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"defaultVersion": "2"`, `"defaultVersion": "9"`)
		}, "not listed in versions"},
		{"bad version string", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"version": "1", "label"`, `"version": "V 1", "label"`)
		}, "does not match"},
		{"fileRun not in extensions", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"fileRun": { ".al"`, `"fileRun": { ".zz"`)
		}, "not in extensions"},
		{"debug without port", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"fileRun": { ".al": "alpha {file}" },`, `"fileRun": { ".al": "alpha {file}" }, "debug": { "fileRun": { ".al": "alpha --debug {file}" } },`)
		}, "must contain {port}"},
		{"debug bad request", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"fileRun": { ".al": "alpha {file}" },`, `"fileRun": { ".al": "alpha {file}" }, "debug": { "fileRun": { ".al": "alpha --debug={port} {file}" }, "request": "connect" },`)
		}, "attach or launch"},
		{"missing test file", func(t *testing.T, r string) { os.Remove(filepath.Join(r, "lang-alpha/test/hello.al")) }, "missing test file"},
		{"missing expected", func(t *testing.T, r string) { os.Remove(filepath.Join(r, "lang-alpha/test/expected.txt")) }, "missing file test/expected.txt"},
		{"missing dockerfile", func(t *testing.T, r string) { os.Remove(filepath.Join(r, "lang-alpha/Dockerfile")) }, "missing file Dockerfile"},
		{"bad regex", func(t *testing.T, r string) { sub(t, r, "lang-alpha/manifest.json", `^version = `, `(^version = `) }, "regex"},
		{"no description fr", func(t *testing.T, r string) {
			sub(t, r, "lang-alpha/manifest.json", `"fr": "Langage Alpha"`, `"fr": ""`)
		}, "description.fr"},
		{"bad bundle", func(t *testing.T, r string) { sub(t, r, "lang-alpha/manifest.json", `"systems"`, `"nope"`) }, "unknown bundle"},
		{"bad compat", func(t *testing.T, r string) { sub(t, r, "lang-alpha/manifest.json", `">=1.0.0"`, `"latest"`) }, "compat.core"},
		{"unparsable dockerfile var", func(t *testing.T, r string) {
			writeFile(t, filepath.Join(r, "lang-alpha/Dockerfile"), "FROM base:${NOPE}\n")
		}, "unresolved variable"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			root := t.TempDir()
			dst := filepath.Join(root, "plugins")
			copyTree(t, "testdata/plugins", dst)
			c.mutate(t, dst)
			_, issues := Validate(dst)
			if e := errorsOf(issues); !strings.Contains(e, c.want) {
				t.Fatalf("want error containing %q, got:\n%s", c.want, e)
			}
		})
	}
}

func TestValidateWarnsOnUnknownField(t *testing.T) {
	dst := filepath.Join(t.TempDir(), "plugins")
	copyTree(t, "testdata/plugins", dst)
	sub(t, dst, "lang-alpha/manifest.json", `"schema": 1,`, `"schema": 1, "surprise": true,`)
	_, issues := Validate(dst)
	found := false
	for _, i := range issues {
		found = found || (i.Warn && strings.Contains(i.Msg, "unknown field"))
	}
	if !found || errorsOf(issues) != "" {
		t.Fatalf("expected one unknown-field warning and no error: %v", issues)
	}
}

func sub(t *testing.T, root, file, old, new string) {
	t.Helper()
	p := filepath.Join(root, file)
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(b), old) {
		t.Fatalf("%s: %q not found", file, old)
	}
	if err := os.WriteFile(p, []byte(strings.Replace(string(b), old, new, 1)), 0o644); err != nil {
		t.Fatal(err)
	}
}
