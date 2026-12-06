package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"testing"
)

func copyTree(t *testing.T, src, dst string) {
	t.Helper()
	err := filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		target := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		return os.WriteFile(target, b, 0o644)
	})
	if err != nil {
		t.Fatal(err)
	}
}

// fixtureRoot copies testdata/plugins into <tmp>/plugins and returns <tmp>.
func fixtureRoot(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	copyTree(t, "testdata/plugins", filepath.Join(root, "plugins"))
	// a minimal core context
	for f, c := range map[string]string{
		"Dockerfile":      "FROM node:26-bookworm-slim AS web\nFROM debian:bookworm-slim\n",
		"server/main.go":  "package main\n",
		"frontend/a.ts":   "export {}\n",
		"server/web/x.js": "ignored\n",
	} {
		p := filepath.Join(root, f)
		os.MkdirAll(filepath.Dir(p), 0o755)
		os.WriteFile(p, []byte(c), 0o644)
	}
	return root
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}
