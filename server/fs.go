package main

import (
	"archive/tar"
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	maxReadFile   = 5 << 20
	maxWriteFile  = 256 << 20
	maxSearchWalk = 20000
	maxGrepFile   = 1 << 20
)

var errPath = errors.New("invalid path")

var ignoredDirs = map[string]bool{
	".git": true, "node_modules": true, "target": true, "build": true, "dist": true,
	".venv": true, "__pycache__": true, ".gradle": true, "bin": true, "obj": true,
}

type fsEntry struct {
	Name  string `json:"name"`
	Path  string `json:"path"`
	Dir   bool   `json:"dir"`
	Size  int64  `json:"size"`
	Mtime int64  `json:"mtime"`
}

// resolveExisting: EvalSymlinks on the nearest existing ancestor, then joins the rest.
func resolveExisting(p string) (string, error) {
	r, err := filepath.EvalSymlinks(p)
	if err == nil {
		return r, nil
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}
	parent := filepath.Dir(p)
	if parent == p {
		return p, nil
	}
	rp, err := resolveExisting(parent)
	if err != nil {
		return "", err
	}
	return filepath.Join(rp, filepath.Base(p)), nil
}

// fsPath validates rel and returns the real absolute path. followLast=false: the last
// component is not dereferenced (deleting/renaming/writing a link itself).
func (a *App) fsPath(rel string, followLast bool) (abs, clean string, err error) {
	if strings.ContainsRune(rel, 0) {
		return "", "", errPath
	}
	for _, seg := range strings.Split(rel, "/") {
		if seg == ".." {
			return "", "", errPath
		}
	}
	clean = strings.TrimPrefix(path.Clean("/"+rel), "/")
	root, err := filepath.EvalSymlinks(a.Cfg.Workspace)
	if err != nil {
		return "", "", err
	}
	if clean == "" {
		return root, "", nil
	}
	full := filepath.Join(root, filepath.FromSlash(clean))
	if followLast {
		abs, err = resolveExisting(full)
	} else {
		var rp string
		rp, err = resolveExisting(filepath.Dir(full))
		abs = filepath.Join(rp, filepath.Base(full))
	}
	if err != nil {
		return "", "", err
	}
	if abs != root && !strings.HasPrefix(abs, root+string(filepath.Separator)) {
		return "", "", errPath
	}
	return abs, clean, nil
}

func fsErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errPath):
		httpError(w, 400, "invalid path")
	case errors.Is(err, fs.ErrNotExist):
		httpError(w, 404, "not found")
	case errors.Is(err, fs.ErrPermission):
		httpError(w, 403, "permission denied")
	default:
		httpError(w, 500, err.Error())
	}
}

func writeAtomic(dst string, r io.Reader) error {
	dir := filepath.Dir(dst)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".pg-tmp-*")
	if err != nil {
		return err
	}
	name := tmp.Name()
	mode := os.FileMode(0o644)
	if st, err := os.Stat(dst); err == nil {
		if st.IsDir() {
			tmp.Close()
			os.Remove(name)
			return errors.New("is a directory")
		}
		mode = st.Mode().Perm()
	}
	_, err = io.Copy(tmp, r)
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Chmod(name, mode)
	}
	if err == nil {
		err = os.Rename(name, dst)
	}
	if err != nil {
		os.Remove(name)
	}
	return err
}

func registerFS(mux *http.ServeMux, a *App) {
	mux.HandleFunc("GET /_/api/fs/list", a.fsList)
	mux.HandleFunc("GET /_/api/fs/file", a.fsRead)
	mux.HandleFunc("PUT /_/api/fs/file", a.fsWrite)
	mux.HandleFunc("POST /_/api/fs/mkdir", a.fsMkdir)
	mux.HandleFunc("POST /_/api/fs/rename", a.fsRename)
	mux.HandleFunc("DELETE /_/api/fs", a.fsDelete)
	mux.HandleFunc("POST /_/api/fs/upload", a.fsUpload)
	mux.HandleFunc("GET /_/api/fs/download", a.fsDownload)
	mux.HandleFunc("GET /_/api/fs/search", a.fsSearch)
	mux.HandleFunc("GET /_/api/fs/grep", a.fsGrep)
	registerFSOps(mux, a)
}

func (a *App) fsList(w http.ResponseWriter, r *http.Request) {
	abs, clean, err := a.fsPath(r.URL.Query().Get("path"), true)
	if err != nil {
		fsErr(w, err)
		return
	}
	ents, err := os.ReadDir(abs)
	if err != nil {
		fsErr(w, err)
		return
	}
	out := make([]fsEntry, 0, len(ents))
	for _, e := range ents {
		info, err := e.Info()
		if err != nil {
			continue
		}
		isDir := e.IsDir()
		if e.Type()&fs.ModeSymlink != 0 {
			if st, err := os.Stat(filepath.Join(abs, e.Name())); err == nil {
				info, isDir = st, st.IsDir()
			}
		}
		sz := info.Size()
		if isDir {
			sz = 0
		}
		out = append(out, fsEntry{Name: e.Name(), Path: path.Join(clean, e.Name()), Dir: isDir, Size: sz, Mtime: info.ModTime().UnixMilli()})
	}
	sortEntries(out)
	writeJSON(w, 200, out)
}

func (a *App) fsRead(w http.ResponseWriter, r *http.Request) {
	abs, _, err := a.fsPath(r.URL.Query().Get("path"), true)
	if err != nil {
		fsErr(w, err)
		return
	}
	f, err := os.Open(abs)
	if err != nil {
		fsErr(w, err)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		fsErr(w, err)
		return
	}
	if st.IsDir() {
		httpError(w, 400, "is a directory")
		return
	}
	if st.Size() > maxReadFile {
		httpError(w, 413, "file too large")
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.FormatInt(st.Size(), 10))
	w.Header().Set("Cache-Control", "no-store")
	io.Copy(w, f)
}

func (a *App) fsWrite(w http.ResponseWriter, r *http.Request) {
	abs, clean, err := a.fsPath(r.URL.Query().Get("path"), false)
	if err != nil || clean == "" {
		fsErr(w, errors.Join(errPath, err))
		return
	}
	if err := writeAtomic(abs, http.MaxBytesReader(w, r.Body, maxWriteFile)); err != nil {
		fsErr(w, err)
		return
	}
	w.WriteHeader(204)
}

func (a *App) fsMkdir(w http.ResponseWriter, r *http.Request) {
	var b struct{ Path string }
	if readJSON(r, &b) != nil {
		httpError(w, 400, "bad request")
		return
	}
	abs, _, err := a.fsPath(b.Path, true)
	if err == nil {
		err = os.MkdirAll(abs, 0o755)
	}
	if err != nil {
		fsErr(w, err)
		return
	}
	w.WriteHeader(204)
}

func (a *App) fsRename(w http.ResponseWriter, r *http.Request) {
	var b struct{ From, To string }
	if readJSON(r, &b) != nil {
		httpError(w, 400, "bad request")
		return
	}
	from, cf, err := a.fsPath(b.From, false)
	if err != nil {
		fsErr(w, err)
		return
	}
	to, ct, err := a.fsPath(b.To, false)
	if err != nil {
		fsErr(w, err)
		return
	}
	if cf == "" || ct == "" {
		httpError(w, 400, "invalid path")
		return
	}
	if ct == cf {
		w.WriteHeader(204)
		return
	}
	if strings.HasPrefix(ct, cf+"/") {
		httpError(w, 400, "cannot move into itself")
		return
	}
	if _, err := os.Lstat(to); err == nil {
		httpError(w, 409, "destination exists")
		return
	}
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err == nil {
		err = os.Rename(from, to)
		if err != nil {
			fsErr(w, err)
			return
		}
	} else {
		fsErr(w, err)
		return
	}
	w.WriteHeader(204)
}

func (a *App) fsDelete(w http.ResponseWriter, r *http.Request) {
	abs, clean, err := a.fsPath(r.URL.Query().Get("path"), false)
	if err != nil {
		fsErr(w, err)
		return
	}
	if clean == "" {
		httpError(w, 400, "cannot delete root")
		return
	}
	if _, err := os.Lstat(abs); err != nil {
		fsErr(w, err)
		return
	}
	if err := os.RemoveAll(abs); err != nil {
		fsErr(w, err)
		return
	}
	w.WriteHeader(204)
}

func (a *App) fsUpload(w http.ResponseWriter, r *http.Request) {
	dir := strings.Trim(r.URL.Query().Get("dir"), "/")
	mr, err := r.MultipartReader()
	if err != nil {
		httpError(w, 400, "multipart expected")
		return
	}
	n := 0
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			httpError(w, 400, err.Error())
			return
		}
		if part.FormName() != "files" || part.FileName() == "" {
			continue
		}
		// part.FileName() strips directories (filepath.Base); read the raw filename to keep relative subpaths.
		name := part.FileName()
		if _, params, e := mime.ParseMediaType(part.Header.Get("Content-Disposition")); e == nil && params["filename"] != "" {
			name = params["filename"]
		}
		name = strings.ReplaceAll(name, "\\", "/")
		abs, clean, err := a.fsPath(dir+"/"+name, false)
		if err != nil || clean == "" {
			httpError(w, 400, "invalid path")
			return
		}
		if err := writeAtomic(abs, part); err != nil {
			fsErr(w, err)
			return
		}
		n++
	}
	w.Header().Set("X-Uploaded", strconv.Itoa(n))
	w.WriteHeader(204)
}

func (a *App) fsDownload(w http.ResponseWriter, r *http.Request) {
	paths := r.URL.Query()["path"]
	if len(paths) > 1 {
		a.fsDownloadMany(w, r, paths)
		return
	}
	abs, clean, err := a.fsPath(r.URL.Query().Get("path"), true)
	if err != nil {
		fsErr(w, err)
		return
	}
	st, err := os.Stat(abs)
	if err != nil {
		fsErr(w, err)
		return
	}
	name := path.Base(clean)
	if clean == "" {
		name = "workspace"
	}
	cd := mime.FormatMediaType("attachment", map[string]string{"filename": name})
	if !st.IsDir() {
		f, err := os.Open(abs)
		if err != nil {
			fsErr(w, err)
			return
		}
		defer f.Close()
		w.Header().Set("Content-Disposition", cd)
		w.Header().Set("Content-Type", "application/octet-stream")
		http.ServeContent(w, r, name, st.ModTime(), f)
		return
	}
	cd = mime.FormatMediaType("attachment", map[string]string{"filename": name + ".tar.gz"})
	w.Header().Set("Content-Disposition", cd)
	w.Header().Set("Content-Type", "application/gzip")
	gz := gzip.NewWriter(w)
	tw := tar.NewWriter(gz)
	tarTree(r.Context(), tw, abs, name)
	tw.Close()
	gz.Close()
}

// fsDownloadMany: several paths in one selection.tar.gz, each under its own name.
func (a *App) fsDownloadMany(w http.ResponseWriter, r *http.Request, paths []string) {
	type item struct{ abs, name string }
	var items []item
	used := map[string]int{}
	for _, p := range paths {
		abs, clean, err := a.fsPath(p, true)
		if err == nil && clean == "" {
			err = errPath
		}
		if err == nil {
			_, err = os.Stat(abs)
		}
		if err != nil {
			fsErr(w, err)
			return
		}
		name := path.Base(clean)
		if n := used[name]; n > 0 {
			name = fmt.Sprintf("%s (%d)", name, n+1)
		}
		used[path.Base(clean)]++
		items = append(items, item{abs, name})
	}
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": "selection.tar.gz"}))
	w.Header().Set("Content-Type", "application/gzip")
	gz := gzip.NewWriter(w)
	tw := tar.NewWriter(gz)
	for _, it := range items {
		if tarTree(r.Context(), tw, it.abs, it.name) != nil {
			break
		}
	}
	tw.Close()
	gz.Close()
}

// tarTree writes abs (a file or a folder) into tw under name.
func tarTree(ctx context.Context, tw *tar.Writer, abs, name string) error {
	return filepath.WalkDir(abs, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		rel, _ := filepath.Rel(abs, p)
		info, err := d.Info()
		if err != nil {
			return nil
		}
		link := ""
		if info.Mode()&fs.ModeSymlink != 0 {
			link, _ = os.Readlink(p)
		}
		h, err := tar.FileInfoHeader(info, link)
		if err != nil {
			return nil
		}
		h.Name = filepath.ToSlash(filepath.Join(name, rel))
		if d.IsDir() {
			h.Name += "/"
		}
		if !info.Mode().IsRegular() && !d.IsDir() && link == "" {
			return nil
		}
		if tw.WriteHeader(h) != nil {
			return io.EOF
		}
		if info.Mode().IsRegular() {
			f, err := os.Open(p)
			if err != nil {
				return nil
			}
			_, err = io.CopyN(tw, f, h.Size)
			f.Close()
			if err != nil {
				return io.EOF
			}
		}
		return nil
	})
}

// ---- fuzzy search on names ----

// fuzzyScore: subsequence of q (lowercase) in s; -1 if no match.
func fuzzyScore(q, s string) int {
	qi, score, last := 0, 0, -2
	for i := 0; i < len(s) && qi < len(q); i++ {
		c := s[i]
		if c >= 'A' && c <= 'Z' {
			c += 32
		}
		if c != q[qi] {
			continue
		}
		score += 10
		if last == i-1 {
			score += 15
		}
		if i == 0 || strings.IndexByte("/._-", s[i-1]) >= 0 {
			score += 10
		}
		last = i
		qi++
	}
	if qi < len(q) {
		return -1
	}
	return score
}

func (a *App) fsSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	limit := atoiDef(r.URL.Query().Get("limit"), 200, 1, 5000)
	root, _, err := a.fsPath("", true)
	if err != nil {
		fsErr(w, err)
		return
	}
	type hit struct {
		p string
		s int
	}
	var hits []hit
	count := 0
	filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if p != root && ignoredDirs[d.Name()] {
				return filepath.SkipDir
			}
			return nil
		}
		if count++; count > maxSearchWalk || r.Context().Err() != nil {
			return io.EOF
		}
		rel, _ := filepath.Rel(root, p)
		rel = filepath.ToSlash(rel)
		if q == "" {
			hits = append(hits, hit{rel, -len(rel)})
			return nil
		}
		base := path.Base(rel)
		if s := fuzzyScore(q, base); s >= 0 {
			if strings.HasPrefix(strings.ToLower(base), q) {
				s += 50
			}
			hits = append(hits, hit{rel, 1000 + s - len(rel)/4})
		} else if s := fuzzyScore(q, rel); s >= 0 {
			hits = append(hits, hit{rel, s - len(rel)/4})
		}
		return nil
	})
	sort.Slice(hits, func(i, j int) bool {
		if hits[i].s != hits[j].s {
			return hits[i].s > hits[j].s
		}
		return hits[i].p < hits[j].p
	})
	if len(hits) > limit {
		hits = hits[:limit]
	}
	out := make([]string, len(hits))
	for i, h := range hits {
		out[i] = h.p
	}
	writeJSON(w, 200, out)
}

func atoiDef(s string, def, min, max int) int {
	n, err := strconv.Atoi(s)
	if err != nil {
		return def
	}
	if n < min {
		return min
	}
	if n > max {
		return max
	}
	return n
}

// ---- grep ----

type grepHit struct {
	Path string `json:"path"`
	Line int    `json:"line"`
	Text string `json:"text"`
}

var (
	rgOnce sync.Once
	rgPath string
)

func clip(s string) string {
	s = strings.TrimRight(s, "\r\n")
	if len(s) > 300 {
		s = strings.ToValidUTF8(s[:300], "")
	}
	return s
}

func (a *App) fsGrep(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	limit := atoiDef(r.URL.Query().Get("limit"), 500, 1, 5000)
	if q == "" {
		writeJSON(w, 200, []grepHit{})
		return
	}
	root, _, err := a.fsPath("", true)
	if err != nil {
		fsErr(w, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	rgOnce.Do(func() { rgPath, _ = exec.LookPath("rg") })
	var out []grepHit
	if rgPath != "" {
		out, err = grepRG(ctx, root, q, limit)
	}
	if rgPath == "" || err != nil {
		out = grepWalk(ctx, root, q, limit)
	}
	if out == nil {
		out = []grepHit{}
	}
	writeJSON(w, 200, out)
}

func grepRG(ctx context.Context, root, q string, limit int) ([]grepHit, error) {
	args := []string{"--json", "--fixed-strings", "--smart-case", "--max-filesize", "1M", "--no-messages", "--max-columns", "400", "--max-columns-preview"}
	for d := range ignoredDirs {
		args = append(args, "-g", "!"+d)
	}
	args = append(args, "-e", q, "--", ".")
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	cmd := exec.CommandContext(ctx, rgPath, args...)
	cmd.Dir = root
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	var out []grepHit
	rd := bufio.NewReaderSize(stdout, 64<<10)
	for len(out) < limit {
		line, err := rd.ReadBytes('\n')
		if len(line) > 0 && bytes.Contains(line, []byte(`"type":"match"`)) {
			var m struct {
				Type string `json:"type"`
				Data struct {
					Path  struct{ Text string } `json:"path"`
					Lines struct{ Text string } `json:"lines"`
					Line  int                   `json:"line_number"`
				} `json:"data"`
			}
			if json.Unmarshal(line, &m) == nil && m.Type == "match" {
				out = append(out, grepHit{Path: strings.TrimPrefix(filepath.ToSlash(m.Data.Path.Text), "./"), Line: m.Data.Line, Text: clip(m.Data.Lines.Text)})
			}
		}
		if err != nil {
			break
		}
	}
	cancel()
	io.Copy(io.Discard, stdout)
	cmd.Wait()
	sort.SliceStable(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out, nil
}

func grepWalk(ctx context.Context, root, q string, limit int) []grepHit {
	fold := q == strings.ToLower(q) // smart-case
	needle := []byte(q)
	if fold {
		needle = []byte(strings.ToLower(q))
	}
	var out []grepHit
	filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if p != root && ignoredDirs[d.Name()] {
				return filepath.SkipDir
			}
			return nil
		}
		if len(out) >= limit || ctx.Err() != nil {
			return io.EOF
		}
		if !d.Type().IsRegular() {
			return nil
		}
		if info, err := d.Info(); err != nil || info.Size() > maxGrepFile || info.Size() == 0 {
			return nil
		}
		data, err := os.ReadFile(p)
		if err != nil {
			return nil
		}
		head := data
		if len(head) > 8000 {
			head = head[:8000]
		}
		if bytes.IndexByte(head, 0) >= 0 {
			return nil
		}
		hay := data
		if fold {
			hay = bytes.ToLower(data)
		}
		if !bytes.Contains(hay, needle) {
			return nil
		}
		rel, _ := filepath.Rel(root, p)
		rel = filepath.ToSlash(rel)
		ln := 0
		for len(data) > 0 {
			ln++
			i := bytes.IndexByte(data, '\n')
			var line, hl []byte
			if i < 0 {
				line, hl, data, hay = data, hay, nil, nil
			} else {
				line, hl, data, hay = data[:i], hay[:i], data[i+1:], hay[i+1:]
			}
			if bytes.Contains(hl, needle) {
				out = append(out, grepHit{Path: rel, Line: ln, Text: clip(string(line))})
				if len(out) >= limit {
					break
				}
			}
		}
		return nil
	})
	return out
}
