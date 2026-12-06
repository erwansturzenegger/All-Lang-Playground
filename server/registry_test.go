package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

func sha(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }

func TestVerifySha256(t *testing.T) {
	data := []byte("hello")
	good := sha(data)
	for _, w := range []string{good, "sha256:" + good, strings.ToUpper(good), " " + good + " "} {
		if err := verifySha256(data, w); err != nil {
			t.Errorf("%q: %v", w, err)
		}
	}
	for _, w := range []string{"", "abc", sha([]byte("other")), strings.Repeat("0", 64)} {
		if verifySha256(data, w) == nil {
			t.Errorf("%q must fail", w)
		}
	}
}

func TestVerifySignature(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	data := []byte(`{"schema":1}`)
	sig := base64.StdEncoding.EncodeToString(ed25519.Sign(priv, data))
	if err := verifySignature(pub, data, []byte(sig+"\n")); err != nil {
		t.Fatal(err)
	}
	if verifySignature(pub, []byte(`{"schema":2}`), []byte(sig)) == nil {
		t.Error("tampered data must fail")
	}
	pub2, _, _ := ed25519.GenerateKey(rand.Reader)
	if verifySignature(pub2, data, []byte(sig)) == nil {
		t.Error("wrong key must fail")
	}
	for _, bad := range []string{"", "%%%", base64.StdEncoding.EncodeToString([]byte("short"))} {
		if verifySignature(pub, data, []byte(bad)) == nil {
			t.Errorf("malformed %q must fail", bad)
		}
	}
}

const testIndex = `{"schema":1,"generatedAt":"2026-12-06T12:00:00Z","release":"v1.0.0",
 "core":{"image":"ghcr.io/x/alllang-core","version":"1.0.0","digest":"sha256:aa"},
 "plugins":[
  {"id":"lang-java","type":"language","version":"1.2.0","name":"Java","compat":{"core":">=1.0.0"},
   "manifest":"lang-java/1.2.0/manifest.json","manifestSha256":"%s",
   "archive":"lang-java/1.2.0/a.tar.gz","archiveSha256":"%s","archiveSize":1,
   "images":{"21":{"ref":"ghcr.io/x/alllang-java:21-v1.0.0","digest":"sha256:bb","platforms":{"linux/amd64":"sha256:c1","linux/arm64":"sha256:c2"},"sizeMB":200}}},
  {"id":"BAD ID","version":"1.0.0"},
  {"id":"lang-java","version":"9.9.9"},
  {"id":"lang-bad","version":"nope"}]}`

func newTestRegistry(t *testing.T, base, pub string) *registry {
	return newRegistry(base, pub, filepath.Join(t.TempDir(), "registry"))
}

func TestRegistryHTTPRefreshAndCache(t *testing.T) {
	var hits atomic.Int32
	idx := fmt.Sprintf(testIndex, strings.Repeat("a", 64), strings.Repeat("b", 64))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.URL.Path == "/plugins/index.json" {
			w.Write([]byte(idx))
			return
		}
		http.NotFound(w, r)
	}))
	r := newTestRegistry(t, srv.URL+"/plugins", "")
	if idx, st := r.snapshot(); idx != nil || st.OK {
		t.Fatal("nothing before the first fetch")
	}
	if err := r.refresh(context.Background()); err != nil {
		t.Fatal(err)
	}
	i, st := r.snapshot()
	if !st.OK || st.Release != "v1.0.0" || st.Signed || st.Verified || st.FetchedAt == "" || st.URL != srv.URL+"/plugins/" {
		t.Errorf("status: %+v", st)
	}
	if len(i.Plugins) != 1 || r.entry("lang-java").Version != "1.2.0" || r.entry("lang-bad") != nil {
		t.Errorf("invalid/duplicate entries must be dropped: %+v", i.Plugins)
	}
	if r.entry("lang-java").Images["21"].Platforms["linux/arm64"] != "sha256:c2" {
		t.Error("platform digests")
	}

	// a new client works offline from the cache
	srv.Close()
	r2 := newRegistry(srv.URL+"/plugins", "", r.cacheDir)
	if _, st := r2.snapshot(); !st.OK || r2.entry("lang-java") == nil {
		t.Errorf("cache not used: %+v", st)
	}
	if err := r2.refresh(context.Background()); err == nil {
		t.Error("refresh against a closed server must fail")
	}
	_, st = r2.snapshot()
	if !st.OK || st.Error == "" {
		t.Errorf("offline: cached index stays usable and the error is reported: %+v", st)
	}
}

func TestRegistryDisabledAndBadURL(t *testing.T) {
	r := newTestRegistry(t, "off", "")
	if r.enabled() {
		t.Error("off must disable")
	}
	if err := r.refresh(context.Background()); err == nil {
		t.Error("disabled refresh must error")
	}
	// unreachable host: must return quickly with an error and never panic
	r = newTestRegistry(t, "http://127.0.0.1:1/plugins/", "")
	if err := r.refresh(context.Background()); err == nil {
		t.Error("expected connection error")
	}
}

func TestRegistrySignature(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	pubB64 := base64.StdEncoding.EncodeToString(pub)
	idx := []byte(fmt.Sprintf(testIndex, strings.Repeat("a", 64), strings.Repeat("b", 64)))
	sig := base64.StdEncoding.EncodeToString(ed25519.Sign(priv, idx))
	serveSig := sig
	serve := true
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/index.json":
			w.Write(idx)
		case "/index.json.sig":
			if serve {
				w.Write([]byte(serveSig))
			} else {
				http.NotFound(w, r)
			}
		}
	}))
	defer srv.Close()

	r := newTestRegistry(t, srv.URL, pubB64)
	if err := r.refresh(context.Background()); err != nil {
		t.Fatal(err)
	}
	if _, st := r.snapshot(); !st.Signed || !st.Verified {
		t.Errorf("status: %+v", st)
	}

	// bad signature refused, nothing cached
	other, otherPriv, _ := ed25519.GenerateKey(rand.Reader)
	_ = other
	serveSig = base64.StdEncoding.EncodeToString(ed25519.Sign(otherPriv, idx))
	r = newTestRegistry(t, srv.URL, pubB64)
	if err := r.refresh(context.Background()); err == nil || !strings.Contains(err.Error(), "signature") {
		t.Errorf("bad signature must be refused: %v", err)
	}
	if i, _ := r.snapshot(); i != nil {
		t.Error("index with a bad signature must not be used")
	}
	if _, err := os.Stat(filepath.Join(r.cacheDir, "index.json")); err == nil {
		t.Error("index with a bad signature must not be cached")
	}

	// missing signature with a key configured: refused
	serve = false
	r = newTestRegistry(t, srv.URL, pubB64)
	if err := r.refresh(context.Background()); err == nil {
		t.Error("missing signature must be refused when a key is configured")
	}
	// no key configured: unsigned index accepted, signed=false
	r = newTestRegistry(t, srv.URL, "")
	if err := r.refresh(context.Background()); err != nil {
		t.Fatal(err)
	}
	if _, st := r.snapshot(); st.Signed || st.Verified {
		t.Errorf("status: %+v", st)
	}
	// signature present but no key: signed, not verified
	serve, serveSig = true, sig
	r = newTestRegistry(t, srv.URL, "")
	r.refresh(context.Background())
	if _, st := r.snapshot(); !st.Signed || st.Verified {
		t.Errorf("status: %+v", st)
	}
	// malformed key: registry refuses to work
	r = newTestRegistry(t, srv.URL, "not-a-key")
	if err := r.refresh(context.Background()); err == nil {
		t.Error("malformed pubkey must be refused")
	}
}

func TestRegistryFileScheme(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "index.json"), []byte(fmt.Sprintf(testIndex, strings.Repeat("a", 64), strings.Repeat("b", 64))), 0o644)
	r := newTestRegistry(t, "file://"+dir, "")
	if err := r.refresh(context.Background()); err != nil {
		t.Fatal(err)
	}
	if r.entry("lang-java") == nil {
		t.Error("file:// index not loaded")
	}
	// download of a mirrored file with checksum
	body := []byte("manifest")
	os.MkdirAll(filepath.Join(dir, "lang-java"), 0o755)
	os.WriteFile(filepath.Join(dir, "lang-java", "m.json"), body, 0o644)
	if b, err := r.download(context.Background(), "lang-java/m.json", sha(body), 1<<20, r.client); err != nil || string(b) != "manifest" {
		t.Fatalf("%v", err)
	}
	if _, err := r.download(context.Background(), "lang-java/m.json", strings.Repeat("0", 64), 1<<20, r.client); err == nil {
		t.Error("checksum mismatch must fail")
	}
	if _, err := r.download(context.Background(), "lang-java/m.json", sha(body), 3, r.client); err == nil {
		t.Error("size limit must fail")
	}
}

func TestRegistryRejectsPathEscapes(t *testing.T) {
	r := newTestRegistry(t, "https://example.org/plugins/", "")
	for _, bad := range []string{"", "../x", "a/../../x", "/etc/passwd", "https://evil.test/x", "//evil.test/x", `a\b`, "a/b/.."} {
		if _, err := r.resolveRel(bad); err == nil {
			t.Errorf("%q must be refused", bad)
		}
	}
	u, err := r.resolveRel("lang-java/1.0.0/manifest.json")
	if err != nil || u != "https://example.org/plugins/lang-java/1.0.0/manifest.json" {
		t.Errorf("%q %v", u, err)
	}
}

func makeTarGz(t *testing.T, files map[string]string, extra ...tar.Header) []byte {
	var buf bytes.Buffer
	zw := gzip.NewWriter(&buf)
	tw := tar.NewWriter(zw)
	for name, c := range files {
		tw.WriteHeader(&tar.Header{Name: name, Mode: 0o644, Size: int64(len(c)), Typeflag: tar.TypeReg})
		tw.Write([]byte(c))
	}
	for _, h := range extra {
		h := h
		tw.WriteHeader(&h)
	}
	tw.Close()
	zw.Close()
	return buf.Bytes()
}

func TestExtractTarGz(t *testing.T) {
	dest := t.TempDir()
	data := makeTarGz(t, map[string]string{"lang-x/manifest.json": "{}", "lang-x/Dockerfile": "FROM scratch", "lang-x/test/a.txt": "a"},
		tar.Header{Name: "lang-x/link", Typeflag: tar.TypeSymlink, Linkname: "/etc/passwd"})
	if err := extractTarGz(data, dest, 1<<20); err != nil {
		t.Fatal(err)
	}
	root, err := findPluginRoot(dest)
	if err != nil || filepath.Base(root) != "lang-x" {
		t.Fatalf("root %q %v", root, err)
	}
	if b, _ := os.ReadFile(filepath.Join(root, "test", "a.txt")); string(b) != "a" {
		t.Error("nested file")
	}
	if _, err := os.Lstat(filepath.Join(root, "link")); err == nil {
		t.Error("symlinks must be skipped")
	}
	// traversal, absolute path, size limit
	for name, d := range map[string][]byte{
		"traversal": makeTarGz(t, map[string]string{"../evil": "x"}),
		"absolute":  makeTarGz(t, map[string]string{"/tmp/evil": "x"}),
		"too large": makeTarGz(t, map[string]string{"big": strings.Repeat("x", 4096)}),
	} {
		limit := int64(1 << 20)
		if name == "too large" {
			limit = 100
		}
		if err := extractTarGz(d, t.TempDir(), limit); err == nil {
			t.Errorf("%s must fail", name)
		}
	}
	if _, err := os.Stat(filepath.Join(dest, "..", "evil")); err == nil {
		t.Error("escaped the destination")
	}
	if err := extractTarGz([]byte("not gzip"), t.TempDir(), 1<<20); err == nil {
		t.Error("garbage must fail")
	}
	if _, err := findPluginRoot(t.TempDir()); err == nil {
		t.Error("no manifest must fail")
	}
}

func TestPickSourceAndView(t *testing.T) {
	a := testApp(t)
	pm := a.plugins()
	// registry with a newer java and a registry-only plugin
	dir := t.TempDir()
	idx := `{"schema":1,"release":"v1","plugins":[
	 {"id":"lang-java","type":"language","version":"1.1.0","name":"Java","compat":{"core":">=1.0.0"},"images":{"21":{"ref":"ghcr.io/x/alllang-java:21","platforms":{"` + platformKey() + `":"sha256:aa"},"sizeMB":99}}},
	 {"id":"lang-zig","type":"language","version":"1.0.0","name":"Zig","compat":{"core":">=1.0.0"},"images":{"0.14":{"platforms":{}},"0.13":{"platforms":{}}}},
	 {"id":"lang-future","type":"language","version":"1.0.0","name":"Future","compat":{"core":">=99.0.0"}}]}`
	os.WriteFile(filepath.Join(dir, "index.json"), []byte(idx), 0o644)
	pm.reg = newTestRegistry(t, "file://"+dir, "")
	if err := pm.reg.refresh(context.Background()); err != nil {
		t.Fatal(err)
	}
	old := version
	defer func() { version = old }()

	version = "1.0.0"
	if src, v, err := pm.pickSource("lang-java"); err != nil || src != "registry" || v != "1.1.0" {
		t.Errorf("java: %s %s %v", src, v, err)
	}
	if src, _, err := pm.pickSource("lang-node"); err != nil || src != "bundled" {
		t.Errorf("node: %s %v", src, err)
	}
	if _, _, err := pm.pickSource("lang-future"); err == nil {
		t.Error("incompatible plugin must be refused")
	} else if he, ok := err.(*httpErr); !ok || he.code != 409 {
		t.Errorf("%v", err)
	}
	if _, _, err := pm.pickSource("lang-nope"); err == nil {
		t.Error("unknown plugin must be refused")
	}
	version = "dev"
	if _, _, err := pm.pickSource("lang-future"); err != nil {
		t.Errorf("dev core is compatible with everything: %v", err)
	}
	version = "1.0.0"

	resp := pm.view()
	byID := map[string]pluginView{}
	for _, p := range resp.Plugins {
		byID[p.ID] = p
	}
	j := byID["lang-java"]
	if j.LatestVersion != "1.1.0" || j.InstalledVersion == nil || *j.InstalledVersion != "1.0.0" || !j.UpdateAvailable || !j.Compatible || j.Source != "bundled" {
		t.Errorf("java view: %+v", j)
	}
	if j.Language == nil || j.Language.DefaultVersion != "21" || len(j.Language.Versions) != 2 {
		t.Errorf("java language: %+v", j.Language)
	}
	z := byID["lang-zig"]
	if z.InstalledVersion != nil || z.Language == nil || z.Language.DefaultVersion != "0.14" || z.Source != "registry" {
		t.Errorf("zig view: %+v", z)
	}
	if byID["lang-future"].Compatible {
		t.Error("lang-future must be flagged incompatible")
	}
	if !resp.FirstRun || resp.CoreVersion != "1.0.0" || !resp.Registry.OK {
		t.Errorf("response: %+v", resp)
	}
	if err := pm.st.setFirstRunDone(); err != nil || pm.view().FirstRun {
		t.Error("firstRun flag")
	}
}
