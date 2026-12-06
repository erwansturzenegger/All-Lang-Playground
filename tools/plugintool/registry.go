package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Resolver turns an image reference into the digest of its manifest for a platform.
type Resolver interface {
	Resolve(ctx context.Context, ref, platform string) (string, error)
}

// ImageRef is a parsed image reference.
type ImageRef struct {
	Host   string // registry host as used on the wire (docker.io -> registry-1.docker.io)
	Repo   string
	Tag    string
	Digest string
}

// ParseImageRef applies the Docker reference rules (default registry, library/ prefix, latest tag).
func ParseImageRef(ref string) (ImageRef, error) {
	var r ImageRef
	if ref == "" {
		return r, fmt.Errorf("empty image reference")
	}
	name := ref
	if i := strings.Index(name, "@"); i >= 0 {
		r.Digest = name[i+1:]
		name = name[:i]
	}
	// tag: last colon after the last slash
	if i := strings.LastIndex(name, ":"); i > strings.LastIndex(name, "/") {
		r.Tag = name[i+1:]
		name = name[:i]
	}
	host := "docker.io"
	rest := name
	if i := strings.Index(name, "/"); i >= 0 {
		first := name[:i]
		if strings.ContainsAny(first, ".:") || first == "localhost" {
			host, rest = first, name[i+1:]
		}
	}
	if host == "docker.io" {
		host = "registry-1.docker.io"
		if !strings.Contains(rest, "/") {
			rest = "library/" + rest
		}
	}
	r.Host, r.Repo = host, rest
	if r.Tag == "" && r.Digest == "" {
		r.Tag = "latest"
	}
	if r.Repo == "" {
		return r, fmt.Errorf("invalid image reference %q", ref)
	}
	return r, nil
}

// OCIResolver talks to registries with the anonymous OCI distribution API.
type OCIResolver struct {
	HTTP    *http.Client
	Retries int
	// RateLimitWait is the base delay between retries after an HTTP 429.
	RateLimitWait time.Duration
	mu            sync.Mutex
	cache         map[string]string
	tokens        map[string]string
}

func NewOCIResolver() *OCIResolver {
	return &OCIResolver{HTTP: &http.Client{Timeout: 30 * time.Second}, Retries: 6, RateLimitWait: 8 * time.Second,
		cache: map[string]string{}, tokens: map[string]string{}}
}

var acceptManifests = strings.Join([]string{
	"application/vnd.oci.image.index.v1+json",
	"application/vnd.docker.distribution.manifest.list.v2+json",
	"application/vnd.oci.image.manifest.v1+json",
	"application/vnd.docker.distribution.manifest.v2+json",
}, ", ")

type manifestDoc struct {
	MediaType string `json:"mediaType"`
	Manifests []struct {
		MediaType string `json:"mediaType"`
		Digest    string `json:"digest"`
		Platform  *struct {
			OS           string `json:"os"`
			Architecture string `json:"architecture"`
			Variant      string `json:"variant"`
		} `json:"platform"`
	} `json:"manifests"`
}

var reDigest = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)

func (o *OCIResolver) Resolve(ctx context.Context, ref, platform string) (string, error) {
	r, err := ParseImageRef(ref)
	if err != nil {
		return "", err
	}
	if r.Digest != "" {
		return r.Digest, nil // already pinned
	}
	key := ref + "|" + platform
	o.mu.Lock()
	if d, ok := o.cache[key]; ok {
		o.mu.Unlock()
		return d, nil
	}
	o.mu.Unlock()
	body, hdrDigest, err := o.fetchManifest(ctx, r, r.Tag)
	if err != nil {
		return "", fmt.Errorf("resolve %s: %w", ref, err)
	}
	var doc manifestDoc
	if err := json.Unmarshal(body, &doc); err != nil {
		return "", fmt.Errorf("resolve %s: bad manifest: %w", ref, err)
	}
	digest := hdrDigest
	if len(doc.Manifests) > 0 {
		os_, arch, variant := splitPlatform(platform)
		digest = ""
		for _, m := range doc.Manifests {
			p := m.Platform
			if p == nil || p.OS != os_ || p.Architecture != arch {
				continue
			}
			if variant != "" && p.Variant != "" && p.Variant != variant {
				continue
			}
			digest = m.Digest
			break
		}
		if digest == "" {
			return "", fmt.Errorf("resolve %s: no manifest for %s", ref, platform)
		}
	}
	if !reDigest.MatchString(digest) {
		sum := sha256.Sum256(body)
		digest = "sha256:" + hex.EncodeToString(sum[:])
	}
	o.mu.Lock()
	o.cache[key] = digest
	o.mu.Unlock()
	return digest, nil
}

func splitPlatform(p string) (os_, arch, variant string) {
	parts := strings.Split(p, "/")
	os_ = parts[0]
	if len(parts) > 1 {
		arch = parts[1]
	}
	if len(parts) > 2 {
		variant = parts[2]
	}
	return
}

func scheme(host string) string {
	h := host
	if i := strings.LastIndex(h, ":"); i >= 0 {
		h = h[:i]
	}
	if h == "localhost" || h == "127.0.0.1" || h == "[::1]" {
		return "http"
	}
	return "https"
}

// backoff is longer when the registry rate-limits us (anonymous Docker Hub pulls).
func (o *OCIResolver) backoff(last error) time.Duration {
	if last != nil && last.Error() == "HTTP 429" {
		return o.RateLimitWait
	}
	return 700 * time.Millisecond
}

func (o *OCIResolver) fetchManifest(ctx context.Context, r ImageRef, ref string) ([]byte, string, error) {
	u := fmt.Sprintf("%s://%s/v2/%s/manifests/%s", scheme(r.Host), r.Host, r.Repo, ref)
	var lastErr error
	for attempt := 0; attempt <= o.Retries; attempt++ {
		if attempt > 0 {
			select {
			case <-ctx.Done():
				return nil, "", ctx.Err()
			case <-time.After(time.Duration(attempt) * o.backoff(lastErr)):
			}
		}
		body, digest, status, err := o.get(ctx, u, r)
		if err == nil && status == 200 {
			return body, digest, nil
		}
		if err != nil {
			lastErr = err
			continue
		}
		lastErr = fmt.Errorf("HTTP %d", status)
		if status != 429 && status < 500 {
			break
		}
	}
	return nil, "", lastErr
}

func (o *OCIResolver) get(ctx context.Context, u string, r ImageRef) ([]byte, string, int, error) {
	do := func(token string) (*http.Response, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("Accept", acceptManifests)
		req.Header.Set("User-Agent", "plugintool")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		return o.HTTP.Do(req)
	}
	o.mu.Lock()
	tok := o.tokens[r.Host+"/"+r.Repo]
	o.mu.Unlock()
	resp, err := do(tok)
	if err != nil {
		return nil, "", 0, err
	}
	if resp.StatusCode == http.StatusUnauthorized {
		challenge := resp.Header.Get("Www-Authenticate")
		resp.Body.Close()
		t, err := o.fetchToken(ctx, challenge, r)
		if err != nil {
			return nil, "", 0, err
		}
		o.mu.Lock()
		o.tokens[r.Host+"/"+r.Repo] = t
		o.mu.Unlock()
		if resp, err = do(t); err != nil {
			return nil, "", 0, err
		}
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	return body, resp.Header.Get("Docker-Content-Digest"), resp.StatusCode, err
}

var reChallenge = regexp.MustCompile(`(\w+)="([^"]*)"`)

func (o *OCIResolver) fetchToken(ctx context.Context, challenge string, r ImageRef) (string, error) {
	if !strings.HasPrefix(strings.ToLower(challenge), "bearer ") {
		return "", fmt.Errorf("unsupported auth challenge %q", challenge)
	}
	p := map[string]string{}
	for _, m := range reChallenge.FindAllStringSubmatch(challenge, -1) {
		p[strings.ToLower(m[1])] = m[2]
	}
	if p["realm"] == "" {
		return "", fmt.Errorf("auth challenge without realm")
	}
	q := url.Values{}
	if p["service"] != "" {
		q.Set("service", p["service"])
	}
	scope := p["scope"]
	if scope == "" {
		scope = "repository:" + r.Repo + ":pull"
	}
	q.Set("scope", scope)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p["realm"]+"?"+q.Encode(), nil)
	if err != nil {
		return "", err
	}
	resp, err := o.HTTP.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("token endpoint: HTTP %d", resp.StatusCode)
	}
	var t struct {
		Token       string `json:"token"`
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&t); err != nil {
		return "", err
	}
	if t.Token != "" {
		return t.Token, nil
	}
	return t.AccessToken, nil
}

// StaticResolver answers from a map ref -> platform -> digest ("" platform key = any platform),
// and falls back to Next when the reference is absent.
type StaticResolver struct {
	Digests map[string]map[string]string
	Next    Resolver
}

func (s StaticResolver) Resolve(ctx context.Context, ref, platform string) (string, error) {
	if m, ok := s.Digests[ref]; ok {
		if d, ok := m[platform]; ok {
			return d, nil
		}
		if d, ok := m["*"]; ok {
			return d, nil
		}
	}
	if s.Next == nil {
		return "", fmt.Errorf("no digest for %s (%s) and network resolution is disabled", ref, platform)
	}
	return s.Next.Resolve(ctx, ref, platform)
}
