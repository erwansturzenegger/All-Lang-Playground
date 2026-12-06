package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	defaultRegistryURL = "https://erwansturzenegger.github.io/All-Lang-Playground/plugins/"
	maxIndexBytes      = 8 << 20
	maxManifestBytes   = 1 << 20
	maxArchiveBytes    = 64 << 20
	indexTimeout       = 8 * time.Second
)

var httpClientLong = http.Client{Timeout: 10 * time.Minute}

type indexImage struct {
	Ref         string            `json:"ref"`
	Digest      string            `json:"digest"`
	Platforms   map[string]string `json:"platforms"`
	Fingerprint string            `json:"fingerprint"`
	Reused      bool              `json:"reused"`
	BuiltIn     string            `json:"builtIn"`
	SizeMB      int               `json:"sizeMB"`
	ToolVersion string            `json:"toolVersion"`
}

type indexPlugin struct {
	ID             string                `json:"id"`
	Type           string                `json:"type"`
	Version        string                `json:"version"`
	Name           string                `json:"name"`
	Icon           string                `json:"icon"`
	Description    i18n                  `json:"description"`
	Tags           []string              `json:"tags"`
	Bundles        []string              `json:"bundles"`
	Tiobe          *int                  `json:"tiobe"`
	Compat         struct{ Core string } `json:"compat"`
	Manifest       string                `json:"manifest"`
	ManifestSha256 string                `json:"manifestSha256"`
	Archive        string                `json:"archive"`
	ArchiveSha256  string                `json:"archiveSha256"`
	ArchiveSize    int64                 `json:"archiveSize"`
	Images         map[string]indexImage `json:"images"`
}

type registryIndex struct {
	Schema      int    `json:"schema"`
	GeneratedAt string `json:"generatedAt"`
	Release     string `json:"release"`
	Core        struct {
		Image   string `json:"image"`
		Version string `json:"version"`
		Digest  string `json:"digest"`
	} `json:"core"`
	Plugins []*indexPlugin `json:"plugins"`
}

type registryStatus struct {
	URL       string `json:"url"`
	OK        bool   `json:"ok"`
	Error     string `json:"error"`
	Release   string `json:"release"`
	FetchedAt string `json:"fetchedAt"`
	Signed    bool   `json:"signed"`
	Verified  bool   `json:"verified"`
}

// registry is the client of the static plugin registry (http(s):// or file://), with an on-disk cache.
type registry struct {
	base     string // normalised, trailing slash; "" = disabled
	pubKey   ed25519.PublicKey
	keyErr   error
	cacheDir string
	client   *http.Client

	mu     sync.Mutex
	idx    *registryIndex
	status registryStatus
}

func newRegistry(base, pubKeyB64, cacheDir string) *registry {
	r := &registry{cacheDir: cacheDir, client: &http.Client{Timeout: indexTimeout}}
	base = strings.TrimSpace(base)
	if base != "" && base != "off" {
		if !strings.HasSuffix(base, "/") {
			base += "/"
		}
		r.base = base
	}
	r.status.URL = r.base
	switch k := strings.TrimSpace(pubKeyB64); {
	case k == "none" || k == "off":
		log.Printf("WARN: registry signature check disabled (PG_REGISTRY_PUBKEY=%s)", k)
	case k == "":
		log.Printf("WARN: no registry public key in this build; the plugin index is accepted unsigned")
	default:
		b, err := base64.StdEncoding.DecodeString(k)
		if err != nil || len(b) != ed25519.PublicKeySize {
			r.keyErr = errors.New("PG_REGISTRY_PUBKEY must be a base64 raw 32-byte ed25519 key")
		} else {
			r.pubKey = ed25519.PublicKey(b)
		}
	}
	if r.base == "" {
		r.status.Error = "registry disabled"
		return r
	}
	r.loadCache()
	return r
}

func (r *registry) enabled() bool { return r.base != "" }

// snapshot returns the current index (may be nil) and status.
func (r *registry) snapshot() (*registryIndex, registryStatus) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.idx, r.status
}

func (r *registry) entry(id string) *indexPlugin {
	idx, _ := r.snapshot()
	if idx == nil {
		return nil
	}
	for _, p := range idx.Plugins {
		if p.ID == id {
			return p
		}
	}
	return nil
}

// resolveRel turns an index-relative path into a URL (or local path for file://), refusing escapes.
func (r *registry) resolveRel(rel string) (string, error) {
	if rel == "" || strings.ContainsAny(rel, "\\\x00") || strings.HasPrefix(rel, "/") || strings.Contains(rel, "://") {
		return "", fmt.Errorf("invalid registry path %q", rel)
	}
	for _, seg := range strings.Split(rel, "/") {
		if seg == ".." {
			return "", fmt.Errorf("invalid registry path %q", rel)
		}
	}
	u, err := url.Parse(r.base)
	if err != nil {
		return "", err
	}
	ref, err := url.Parse(rel)
	if err != nil || ref.IsAbs() || ref.Host != "" {
		return "", fmt.Errorf("invalid registry path %q", rel)
	}
	return u.ResolveReference(ref).String(), nil
}

func (r *registry) fetch(ctx context.Context, rel string, max int64, client *http.Client) ([]byte, error) {
	full, err := r.resolveRel(rel)
	if err != nil {
		return nil, err
	}
	if strings.HasPrefix(full, "file://") {
		u, err := url.Parse(full)
		if err != nil {
			return nil, err
		}
		f, err := os.Open(u.Path)
		if err != nil {
			return nil, err
		}
		defer f.Close()
		return readLimited(f, max)
	}
	if !strings.HasPrefix(full, "http://") && !strings.HasPrefix(full, "https://") {
		return nil, fmt.Errorf("unsupported registry URL scheme")
	}
	req, err := http.NewRequestWithContext(ctx, "GET", full, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "alllang-core")
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		return nil, &httpErr{resp.StatusCode, fmt.Sprintf("GET %s: HTTP %d", rel, resp.StatusCode)}
	}
	return readLimited(resp.Body, max)
}

func readLimited(rd io.Reader, max int64) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(rd, max+1))
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > max {
		return nil, fmt.Errorf("response larger than %d bytes", max)
	}
	return b, nil
}

// verifySha256 checks data against a hex digest (optionally prefixed "sha256:").
func verifySha256(data []byte, want string) error {
	want = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(want), "sha256:"))
	if len(want) != 64 {
		return fmt.Errorf("missing or malformed sha256")
	}
	sum := sha256.Sum256(data)
	if hex.EncodeToString(sum[:]) != want {
		return fmt.Errorf("sha256 mismatch")
	}
	return nil
}

// verifySignature checks a base64 ed25519 signature over data.
func verifySignature(pub ed25519.PublicKey, data, sigB64 []byte) error {
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(sigB64)))
	if err != nil || len(sig) != ed25519.SignatureSize {
		return fmt.Errorf("malformed signature")
	}
	if !ed25519.Verify(pub, data, sig) {
		return fmt.Errorf("bad signature")
	}
	return nil
}

// parseIndex decodes and sanity-checks an index.
func parseIndex(b []byte) (*registryIndex, error) {
	var idx registryIndex
	if err := json.Unmarshal(b, &idx); err != nil {
		return nil, fmt.Errorf("index: %w", err)
	}
	if idx.Schema != 1 {
		return nil, fmt.Errorf("index: unsupported schema %d", idx.Schema)
	}
	seen := map[string]bool{}
	out := idx.Plugins[:0]
	for _, p := range idx.Plugins {
		if p == nil || !pluginIDRe.MatchString(p.ID) || seen[p.ID] {
			continue
		}
		if _, ok := parseSemver(p.Version); !ok {
			continue
		}
		seen[p.ID] = true
		out = append(out, p)
	}
	idx.Plugins = out
	return &idx, nil
}

// check verifies the signature policy and parses the index; signed/verified are reported for the status.
func (r *registry) check(data, sig []byte) (idx *registryIndex, signed, verified bool, err error) {
	if r.keyErr != nil {
		return nil, false, false, r.keyErr
	}
	signed = len(sig) > 0
	if r.pubKey != nil {
		if !signed {
			return nil, false, false, errors.New("index.json.sig is required (PG_REGISTRY_PUBKEY is set)")
		}
		if err := verifySignature(r.pubKey, data, sig); err != nil {
			return nil, signed, false, fmt.Errorf("index signature: %w", err)
		}
		verified = true
	}
	idx, err = parseIndex(data)
	return idx, signed, verified, err
}

func (r *registry) set(idx *registryIndex, signed, verified bool, at time.Time, fetchErr string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.idx = idx
	r.status = registryStatus{URL: r.base, OK: idx != nil, Error: fetchErr, Release: idx.release(),
		Signed: signed, Verified: verified}
	if !at.IsZero() {
		r.status.FetchedAt = at.UTC().Format(time.RFC3339)
	}
}

func (i *registryIndex) release() string {
	if i == nil {
		return ""
	}
	return i.Release
}

func (r *registry) loadCache() {
	data, err := os.ReadFile(filepath.Join(r.cacheDir, "index.json"))
	if err != nil {
		return
	}
	sig, _ := os.ReadFile(filepath.Join(r.cacheDir, "index.json.sig"))
	idx, signed, verified, err := r.check(data, sig)
	if err != nil {
		return
	}
	var at time.Time
	if st, err := os.Stat(filepath.Join(r.cacheDir, "index.json")); err == nil {
		at = st.ModTime()
	}
	r.set(idx, signed, verified, at, "")
}

// refresh fetches the index (never panics, bounded by indexTimeout); on failure the cached index stays in use.
func (r *registry) refresh(ctx context.Context) error {
	if !r.enabled() {
		return errors.New("registry disabled")
	}
	fail := func(err error) error {
		r.mu.Lock()
		r.status.Error = err.Error()
		r.mu.Unlock()
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, indexTimeout)
	defer cancel()
	data, err := r.fetch(ctx, "index.json", maxIndexBytes, r.client)
	if err != nil {
		return fail(err)
	}
	sig, serr := r.fetch(ctx, "index.json.sig", 4096, r.client)
	if serr != nil && r.pubKey != nil {
		return fail(fmt.Errorf("index.json.sig: %w", serr))
	}
	idx, signed, verified, err := r.check(data, sig)
	if err != nil {
		return fail(err)
	}
	if err := os.MkdirAll(r.cacheDir, 0o755); err == nil {
		writeFileAtomic(filepath.Join(r.cacheDir, "index.json"), data, 0o644)
		if len(sig) > 0 {
			writeFileAtomic(filepath.Join(r.cacheDir, "index.json.sig"), sig, 0o644)
		} else {
			os.Remove(filepath.Join(r.cacheDir, "index.json.sig"))
		}
	}
	r.set(idx, signed, verified, time.Now(), "")
	return nil
}

// download fetches rel and verifies its sha256.
func (r *registry) download(ctx context.Context, rel, sha string, max int64, client *http.Client) ([]byte, error) {
	b, err := r.fetch(ctx, rel, max, client)
	if err != nil {
		return nil, err
	}
	if err := verifySha256(b, sha); err != nil {
		return nil, fmt.Errorf("%s: %w", rel, err)
	}
	return b, nil
}

// extractTarGz unpacks a .tar.gz into dest: regular files and directories only, no escape, bounded size.
func extractTarGz(data []byte, dest string, maxTotal int64) error {
	zr, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return err
	}
	defer zr.Close()
	tr := tar.NewReader(zr)
	var total int64
	for {
		h, err := tr.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		name := filepath.ToSlash(filepath.Clean(h.Name))
		if name == "." {
			continue
		}
		if filepath.IsAbs(h.Name) || strings.Contains(name, "..") {
			return fmt.Errorf("unsafe path in archive: %q", h.Name)
		}
		target := filepath.Join(dest, filepath.FromSlash(name))
		switch h.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
		case tar.TypeReg:
			total += h.Size
			if total > maxTotal || h.Size < 0 {
				return fmt.Errorf("archive too large")
			}
			if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
				return err
			}
			mode := os.FileMode(0o644)
			if h.Mode&0o111 != 0 {
				mode = 0o755
			}
			f, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, mode)
			if err != nil {
				return err
			}
			_, err = io.Copy(f, io.LimitReader(tr, h.Size))
			if cerr := f.Close(); err == nil {
				err = cerr
			}
			if err != nil {
				return err
			}
		default:
			// symlinks, hardlinks, devices: ignored on purpose
		}
	}
}

// findPluginRoot returns the directory under dir holding manifest.json (dir itself or a single sub-folder).
func findPluginRoot(dir string) (string, error) {
	if _, err := os.Stat(filepath.Join(dir, "manifest.json")); err == nil {
		return dir, nil
	}
	ents, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	for _, e := range ents {
		if e.IsDir() {
			if _, err := os.Stat(filepath.Join(dir, e.Name(), "manifest.json")); err == nil {
				return filepath.Join(dir, e.Name()), nil
			}
		}
	}
	return "", errors.New("archive has no manifest.json")
}
