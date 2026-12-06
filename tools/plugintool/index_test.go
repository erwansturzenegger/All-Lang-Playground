package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestPackDeterministic(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "lang-alpha")
	copyTree(t, "testdata/plugins/lang-alpha", dir)
	a, err := PackPlugin(dir, "lang-alpha")
	if err != nil {
		t.Fatal(err)
	}
	// touch every file: mtimes must not matter
	future := time.Now().Add(48 * time.Hour)
	filepath.Walk(dir, func(p string, i os.FileInfo, err error) error { return os.Chtimes(p, future, future) })
	b, _ := PackPlugin(dir, "lang-alpha")
	if !bytes.Equal(a, b) {
		t.Fatal("archive must be byte-identical regardless of mtime")
	}
	gz, err := gzip.NewReader(bytes.NewReader(a))
	if err != nil {
		t.Fatal(err)
	}
	tr := tar.NewReader(gz)
	var names []string
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		if h.Uid != 0 || h.Gid != 0 || h.Uname != "" || !h.ModTime.IsZero() && h.ModTime.Unix() != 0 {
			t.Fatalf("non deterministic header: %+v", h)
		}
		names = append(names, h.Name)
	}
	want := []string{"lang-alpha/Dockerfile", "lang-alpha/README.md", "lang-alpha/manifest.json", "lang-alpha/test/expected.txt", "lang-alpha/test/hello.al"}
	if len(names) != len(want) {
		t.Fatalf("%v", names)
	}
	for i := range want {
		if names[i] != want[i] {
			t.Fatalf("%v", names)
		}
	}
	// content change changes the archive
	os.WriteFile(filepath.Join(dir, "README.md"), []byte("x"), 0o644)
	c, _ := PackPlugin(dir, "lang-alpha")
	if bytes.Equal(a, c) {
		t.Fatal("content change must change the archive")
	}
}

func sampleImages() []ImageMeta {
	d := func(c string) string { return "sha256:" + rep(c) }
	return []ImageMeta{
		{Name: "core", Kind: "core", Repo: "ghcr.io/o/alllang-core", Ref: "ghcr.io/o/alllang-core:1.0.0", Digest: d("0"),
			Platforms: map[string]string{"linux/amd64": d("1"), "linux/arm64": d("2")}, SizeBytes: map[string]int64{"linux/amd64": 30_000_000}},
		{Name: "alpha-2", Kind: "language", Plugin: "lang-alpha", Lang: "alpha", Version: "2", Repo: "ghcr.io/o/alllang-alpha", Ref: "ghcr.io/o/alllang-alpha:2-v1.0.0", Digest: d("3"),
			Platforms: map[string]string{"linux/amd64": d("4")}, Fingerprint: "ff", Reused: true, BuiltIn: "v0.9.0", SizeBytes: map[string]int64{"linux/amd64": 210_400_001, "linux/arm64": 200_000_000}, ToolVersion: "alpha 2.1"},
		{Name: "alpha-1", Kind: "language", Plugin: "lang-alpha", Lang: "alpha", Version: "1", Repo: "ghcr.io/o/alllang-alpha", Ref: "ghcr.io/o/alllang-alpha:1-v1.0.0", Digest: d("5")},
		{Name: "beta-nightly", Kind: "language", Plugin: "lang-beta", Lang: "beta", Version: "nightly", Repo: "ghcr.io/o/alllang-beta", Ref: "ghcr.io/o/alllang-beta:nightly-v1.0.0", Digest: d("6")},
	}
}

func TestBuildIndex(t *testing.T) {
	ms, _ := Validate("testdata/plugins")
	out := t.TempDir()
	idx, err := BuildIndex(ms, sampleImages(), out, "v1.0.0", "2026-12-06T12:00:00Z", false)
	if err != nil {
		t.Fatal(err)
	}
	if idx.Core.Version != "1.0.0" || idx.Core.Digest != "sha256:"+rep("0") || len(idx.Plugins) != 2 {
		t.Fatalf("%+v", idx)
	}
	a := idx.Plugins[0]
	if a.ID != "lang-alpha" || a.Manifest != "lang-alpha/1.0.0/manifest.json" || a.Archive != "lang-alpha/1.0.0/lang-alpha-1.0.0.tar.gz" {
		t.Fatalf("%+v", a)
	}
	if img := a.Images["2"]; img.SizeMB != 211 || !img.Reused || img.BuiltIn != "v0.9.0" || img.ToolVersion != "alpha 2.1" {
		t.Fatalf("%+v", img)
	}
	ab, err := os.ReadFile(filepath.Join(out, a.Archive))
	if err != nil || sha256Hex(ab) != a.ArchiveSha256 || int64(len(ab)) != a.ArchiveSize {
		t.Fatal("archive hash/size mismatch")
	}
	mb, _ := os.ReadFile(filepath.Join(out, a.Manifest))
	if sha256Hex(mb) != a.ManifestSha256 {
		t.Fatal("manifest hash mismatch")
	}
	var back Index
	b, _ := os.ReadFile(filepath.Join(out, "index.json"))
	if err := json.Unmarshal(b, &back); err != nil || back.Release != "v1.0.0" || back.Schema != 1 {
		t.Fatalf("%v %+v", err, back)
	}
	// deterministic
	out2 := t.TempDir()
	BuildIndex(ms, sampleImages(), out2, "v1.0.0", "2026-12-06T12:00:00Z", false)
	b2, _ := os.ReadFile(filepath.Join(out2, "index.json"))
	if !bytes.Equal(b, b2) {
		t.Fatal("index must be reproducible")
	}
}

func TestBuildIndexMissingImage(t *testing.T) {
	ms, _ := Validate("testdata/plugins")
	if _, err := BuildIndex(ms, sampleImages()[:2], t.TempDir(), "v1.0.0", "x", false); err == nil {
		t.Fatal("missing image metadata must fail")
	}
	if _, err := BuildIndex(ms, nil, t.TempDir(), "v1.0.0", "x", true); err != nil {
		t.Fatalf("allowMissing: %v", err)
	}
	if _, err := BuildIndex(ms, nil, t.TempDir(), "v1.0.0", "x", false); err == nil {
		t.Fatal("missing core must fail")
	}
}
