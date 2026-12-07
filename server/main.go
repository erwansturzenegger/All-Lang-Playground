package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"embed"
	"hash/fnv"
	"io"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"os/signal"
	"path"
	"runtime/debug"
	"strconv"
	"strings"
	"syscall"
	"time"
)

//go:embed all:web
var webFS embed.FS

// ---- static files: gzip pre-compression in memory, done once ----

type staticFile struct {
	gz    []byte
	ctype string
	etag  string
}

type staticSrv struct {
	fsys  fs.FS
	files map[string]*staticFile
	dev   bool
}

func compressible(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".js", ".mjs", ".css", ".html", ".svg", ".json", ".map", ".txt", ".webmanifest":
		return true
	}
	return false
}

func newStatic(fsys fs.FS, dev bool) *staticSrv {
	s := &staticSrv{fsys: fsys, files: map[string]*staticFile{}, dev: dev}
	if dev {
		return s
	}
	fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		b, err := fs.ReadFile(fsys, p)
		if err != nil {
			return nil
		}
		h := fnv.New64a()
		h.Write(b)
		f := &staticFile{etag: `"` + strconv.FormatUint(h.Sum64(), 36) + `"`, ctype: ctypeOf(p)}
		if compressible(p) && len(b) > 512 {
			var buf bytes.Buffer
			zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
			zw.Write(b)
			zw.Close()
			if buf.Len() < len(b) {
				f.gz = buf.Bytes()
			}
		}
		s.files[p] = f
		return nil
	})
	return s
}

func ctypeOf(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".js", ".mjs":
		return "text/javascript; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".html":
		return "text/html; charset=utf-8"
	case ".svg":
		return "image/svg+xml"
	case ".json", ".map":
		return "application/json"
	case ".wasm":
		return "application/wasm"
	}
	if t := mime.TypeByExtension(path.Ext(name)); t != "" {
		return t
	}
	return "application/octet-stream"
}

// serve serves name (relative to web/); false if it does not exist.
func (s *staticSrv) serve(w http.ResponseWriter, r *http.Request, name string) bool {
	name = strings.TrimPrefix(path.Clean("/"+name), "/")
	if name == "" {
		name = "index.html"
	}
	hdr := w.Header()
	if strings.HasPrefix(name, "assets/") && !s.dev {
		hdr.Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		hdr.Set("Cache-Control", "no-cache")
	}
	if s.dev {
		f, err := s.fsys.Open(name)
		if err != nil {
			return false
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil || st.IsDir() {
			return false
		}
		hdr.Set("Cache-Control", "no-store")
		hdr.Set("Content-Type", ctypeOf(name))
		rs, ok := f.(io.ReadSeeker)
		if !ok {
			b, _ := io.ReadAll(f)
			rs = bytes.NewReader(b)
		}
		http.ServeContent(w, r, name, st.ModTime(), rs)
		return true
	}
	sf := s.files[name]
	if sf == nil {
		return false
	}
	hdr.Set("ETag", sf.etag)
	hdr.Set("Content-Type", sf.ctype)
	hdr.Add("Vary", "Accept-Encoding")
	if r.Header.Get("If-None-Match") == sf.etag {
		w.WriteHeader(http.StatusNotModified)
		return true
	}
	if sf.gz != nil && strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		hdr.Set("Content-Encoding", "gzip")
		hdr.Set("Content-Length", strconv.Itoa(len(sf.gz)))
		if r.Method != http.MethodHead {
			w.Write(sf.gz)
		}
		return true
	}
	f, err := s.fsys.Open(name)
	if err != nil {
		return false
	}
	defer f.Close()
	st, _ := f.Stat()
	rs, ok := f.(io.ReadSeeker)
	if !ok {
		b, _ := io.ReadAll(f)
		rs = bytes.NewReader(b)
	}
	http.ServeContent(w, r, name, st.ModTime(), rs)
	return true
}

// ---- routage ----

func registerCore(mux *http.ServeMux, a *App, st *staticSrv) {
	registerAuth(mux, a)
	registerFS(mux, a)
	registerProcs(mux, a)
	registerStats(mux, a)
	registerPorts(mux, a)
	registerLive(mux, a)
	mux.HandleFunc("GET /_/{path...}", func(w http.ResponseWriter, r *http.Request) {
		if !st.serve(w, r, r.PathValue("path")) {
			http.NotFound(w, r)
		}
	})
}

func (a *App) rootHandler(mux *http.ServeMux, st *staticSrv) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// sous-domaine {port}.{PG_DOMAIN}
		if port := a.subdomainPort(r.Host); port > 0 {
			if a.requireAuth(w, r) {
				a.proxyFor(port, false).ServeHTTP(w, r)
			}
			return
		}
		p := r.URL.Path
		if strings.HasPrefix(p, "/_/") {
			if p == "/_/login" || p == "/_/api/login" || a.requireAuth(w, r) {
				mux.ServeHTTP(w, r)
			}
			return
		}
		if !a.requireAuth(w, r) {
			return
		}
		if p == "/" || p == "" {
			if !st.serve(w, r, "index.html") {
				http.NotFound(w, r)
			}
			return
		}
		if port, slash, ok := a.pathPort(p); ok {
			if !slash {
				u := "/" + strconv.Itoa(port) + "/"
				if r.URL.RawQuery != "" {
					u += "?" + r.URL.RawQuery
				}
				http.Redirect(w, r, u, http.StatusFound)
				return
			}
			a.proxyFor(port, true).ServeHTTP(w, r)
			return
		}
		if port := a.refererPort(r); port > 0 {
			a.proxyFor(port, false).ServeHTTP(w, r)
			return
		}
		http.NotFound(w, r)
	})
}

func main() {
	debug.SetGCPercent(50)
	a := &App{Cfg: loadConfig()}
	if err := os.MkdirAll(a.Cfg.Workspace, 0o755); err != nil {
		log.Printf("WARN: workspace: %v", err)
	}

	var st *staticSrv
	if a.Cfg.StaticDir != "" {
		st = newStatic(os.DirFS(a.Cfg.StaticDir), true)
	} else {
		sub, err := fs.Sub(webFS, "web")
		if err != nil {
			log.Fatal(err)
		}
		st = newStatic(sub, false)
	}

	mux := http.NewServeMux()
	registerCore(mux, a, st)
	registerRuntime(mux, a)
	registerDebug(mux, a)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	a.startRuntime(ctx)

	srv := &http.Server{
		Addr:              a.Cfg.Addr,
		Handler:           a.rootHandler(mux, st),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	go func() {
		<-ctx.Done()
		sc, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		srv.Shutdown(sc)
	}()
	log.Printf("allLang core listening on %s (workspace %s)", a.Cfg.Addr, a.Cfg.Workspace)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
