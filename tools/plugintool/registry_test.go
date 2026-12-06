package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParseImageRef(t *testing.T) {
	cases := map[string]ImageRef{
		"node:26":                           {Host: "registry-1.docker.io", Repo: "library/node", Tag: "26"},
		"debian":                            {Host: "registry-1.docker.io", Repo: "library/debian", Tag: "latest"},
		"docker.io/foo/bar:1":               {Host: "registry-1.docker.io", Repo: "foo/bar", Tag: "1"},
		"ghcr.io/o/r:t":                     {Host: "ghcr.io", Repo: "o/r", Tag: "t"},
		"localhost:5000/x/y":                {Host: "localhost:5000", Repo: "x/y", Tag: "latest"},
		"mcr.microsoft.com/dotnet/sdk:10.0": {Host: "mcr.microsoft.com", Repo: "dotnet/sdk", Tag: "10.0"},
		"golang@sha256:" + strings.Repeat("a", 64): {Host: "registry-1.docker.io", Repo: "library/golang", Digest: "sha256:" + strings.Repeat("a", 64)},
	}
	for in, want := range cases {
		got, err := ParseImageRef(in)
		if err != nil || got != want {
			t.Errorf("%s: got %+v err %v, want %+v", in, got, err, want)
		}
	}
}

func fakeRegistry(t *testing.T, authRequired bool) (*httptest.Server, string) {
	t.Helper()
	d := func(c string) string { return "sha256:" + strings.Repeat(c, 64) }
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			if r.URL.Query().Get("scope") != "repository:lib/img:pull" {
				w.WriteHeader(400)
				return
			}
			fmt.Fprint(w, `{"token":"tok"}`)
		case r.URL.Path == "/v2/lib/img/manifests/multi":
			if authRequired && r.Header.Get("Authorization") != "Bearer tok" {
				w.Header().Set("Www-Authenticate", fmt.Sprintf(`Bearer realm="%s/token",service="fake"`, srv.URL))
				w.WriteHeader(401)
				return
			}
			w.Header().Set("Content-Type", "application/vnd.oci.image.index.v1+json")
			fmt.Fprintf(w, `{"mediaType":"application/vnd.oci.image.index.v1+json","manifests":[
			 {"digest":%q,"platform":{"os":"linux","architecture":"amd64"}},
			 {"digest":%q,"platform":{"os":"linux","architecture":"arm64","variant":"v8"}},
			 {"digest":%q,"platform":{"os":"unknown","architecture":"unknown"}}]}`, d("1"), d("2"), d("3"))
		case r.URL.Path == "/v2/lib/img/manifests/single":
			w.Header().Set("Docker-Content-Digest", d("4"))
			fmt.Fprint(w, `{"mediaType":"application/vnd.oci.image.manifest.v1+json"}`)
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(srv.Close)
	return srv, strings.TrimPrefix(srv.URL, "http://")
}

func TestOCIResolver(t *testing.T) {
	for _, auth := range []bool{false, true} {
		_, host := fakeRegistry(t, auth)
		r := NewOCIResolver()
		r.Retries = 0
		ctx := context.Background()
		d := func(c string) string { return "sha256:" + strings.Repeat(c, 64) }
		if got, err := r.Resolve(ctx, host+"/lib/img:multi", "linux/amd64"); err != nil || got != d("1") {
			t.Fatalf("auth=%v amd64: %q %v", auth, got, err)
		}
		if got, err := r.Resolve(ctx, host+"/lib/img:multi", "linux/arm64"); err != nil || got != d("2") {
			t.Fatalf("arm64: %q %v", got, err)
		}
		if got, err := r.Resolve(ctx, host+"/lib/img:single", "linux/amd64"); err != nil || got != d("4") {
			t.Fatalf("single: %q %v", got, err)
		}
		if _, err := r.Resolve(ctx, host+"/lib/img:multi", "linux/s390x"); err == nil {
			t.Fatal("unknown platform must fail")
		}
		if _, err := r.Resolve(ctx, host+"/lib/img:nope", "linux/amd64"); err == nil {
			t.Fatal("missing tag must fail")
		}
		pinned := host + "/lib/img@" + d("9")
		if got, err := r.Resolve(ctx, pinned, "linux/amd64"); err != nil || got != d("9") {
			t.Fatalf("pinned: %q %v", got, err)
		}
	}
}

func TestStaticResolver(t *testing.T) {
	s := StaticResolver{Digests: map[string]map[string]string{"a:1": {"*": "sha256:x"}, "b:1": {"linux/arm64": "sha256:y"}}}
	if d, _ := s.Resolve(context.Background(), "a:1", "linux/amd64"); d != "sha256:x" {
		t.Fatal(d)
	}
	if d, _ := s.Resolve(context.Background(), "b:1", "linux/arm64"); d != "sha256:y" {
		t.Fatal(d)
	}
	if _, err := s.Resolve(context.Background(), "b:1", "linux/amd64"); err == nil {
		t.Fatal("offline resolver must fail on unknown digest")
	}
}
