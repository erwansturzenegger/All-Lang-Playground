package main

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode"
)

const (
	maxStatPaths   = 2000
	maxFormatFiles = 2000
	formatBatch    = 100
)

// naturalLess orders names the way people read them: case-insensitive, digit runs compared by value
// ("#2" < "#10", "file9" < "file10").
func naturalLess(a, b string) bool {
	ra, rb := []rune(strings.ToLower(a)), []rune(strings.ToLower(b))
	i, j := 0, 0
	for i < len(ra) && j < len(rb) {
		if unicode.IsDigit(ra[i]) && unicode.IsDigit(rb[j]) {
			si, sj := i, j
			for i < len(ra) && unicode.IsDigit(ra[i]) {
				i++
			}
			for j < len(rb) && unicode.IsDigit(rb[j]) {
				j++
			}
			na, nb := strings.TrimLeft(string(ra[si:i]), "0"), strings.TrimLeft(string(rb[sj:j]), "0")
			if len(na) != len(nb) {
				return len(na) < len(nb)
			}
			if na != nb {
				return na < nb
			}
			continue
		}
		if ra[i] != rb[j] {
			return ra[i] < rb[j]
		}
		i++
		j++
	}
	if len(ra)-i != len(rb)-j {
		return len(ra)-i < len(rb)-j
	}
	return a < b
}

func sortEntries(out []fsEntry) {
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Dir != out[j].Dir {
			return out[i].Dir
		}
		return naturalLess(out[i].Name, out[j].Name)
	})
}

func registerFSOps(mux *http.ServeMux, a *App) {
	mux.HandleFunc("POST /_/api/fs/stat", a.fsStat)
	mux.HandleFunc("POST /_/api/fs/copy", a.fsCopy)
	mux.HandleFunc("POST /_/api/fs/format", a.fsFormat)
}

type statEntry struct {
	Path   string `json:"path"`
	Exists bool   `json:"exists"`
	Dir    bool   `json:"dir"`
	Size   int64  `json:"size"`
	Mtime  int64  `json:"mtime"`
}

// fsStat reports the modification time of several paths at once: the explorer polls it for the
// folders it shows and the files open in the editor.
func (a *App) fsStat(w http.ResponseWriter, r *http.Request) {
	var b struct{ Paths []string }
	if readJSON(r, &b) != nil || len(b.Paths) > maxStatPaths {
		httpError(w, 400, "bad request")
		return
	}
	out := make([]statEntry, 0, len(b.Paths))
	for _, p := range b.Paths {
		abs, clean, err := a.fsPath(p, true)
		if err != nil {
			out = append(out, statEntry{Path: p})
			continue
		}
		e := statEntry{Path: clean}
		if st, err := os.Stat(abs); err == nil {
			e.Exists, e.Dir, e.Mtime = true, st.IsDir(), st.ModTime().UnixMilli()
			if !st.IsDir() {
				e.Size = st.Size()
			}
		}
		out = append(out, e)
	}
	writeJSON(w, 200, out)
}

// fsCopy copies a file or a folder (recursively). The destination must not exist.
func (a *App) fsCopy(w http.ResponseWriter, r *http.Request) {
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
	if ct == cf || strings.HasPrefix(ct, cf+"/") {
		httpError(w, 400, "cannot copy into itself")
		return
	}
	if _, err := os.Lstat(from); err != nil {
		fsErr(w, err)
		return
	}
	if _, err := os.Lstat(to); err == nil {
		httpError(w, 409, "destination exists")
		return
	}
	if err := copyTree(from, to); err != nil {
		os.RemoveAll(to)
		fsErr(w, err)
		return
	}
	w.WriteHeader(204)
}

// copyTree copies src to dst; symbolic links are copied as links, never followed.
func copyTree(src, dst string) error {
	return filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(src, p)
		target := filepath.Join(dst, rel)
		info, err := d.Info()
		if err != nil {
			return err
		}
		switch {
		case d.IsDir():
			return os.MkdirAll(target, info.Mode().Perm()|0o700)
		case info.Mode()&fs.ModeSymlink != 0:
			link, err := os.Readlink(p)
			if err != nil {
				return err
			}
			return os.Symlink(link, target)
		case info.Mode().IsRegular():
			return copyFile(p, target, info.Mode().Perm())
		}
		return nil // sockets, devices, pipes: skipped
	})
}

func copyFile(src, dst string, mode fs.FileMode) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

type formatFailure struct {
	Lang  string   `json:"lang"`
	Files []string `json:"files"`
	Error string   `json:"error"`
}

type formatResult struct {
	Formatted   []string        `json:"formatted"`
	Failed      []formatFailure `json:"failed"`
	Unsupported []string        `json:"unsupported"` // extensions no installed language knows how to format
}

type formatGroup struct {
	lang, version, cmd string
	files              []string
}

// formatFiles lists the files to format under paths (folders are walked, ignored folders skipped).
func (a *App) formatFiles(paths []string) ([]string, error) {
	seen := map[string]bool{}
	var out []string
	add := func(rel string) error {
		if !seen[rel] {
			seen[rel] = true
			out = append(out, rel)
		}
		if len(out) > maxFormatFiles {
			return fmt.Errorf("too many files (max %d)", maxFormatFiles)
		}
		return nil
	}
	for _, p := range paths {
		abs, clean, err := a.fsPath(p, true)
		if err != nil {
			return nil, err
		}
		st, err := os.Stat(abs)
		if err != nil {
			return nil, err
		}
		if !st.IsDir() {
			if err := add(clean); err != nil {
				return nil, err
			}
			continue
		}
		err = filepath.WalkDir(abs, func(fp string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				if fp != abs && (ignoredDirs[d.Name()] || strings.HasPrefix(d.Name(), ".")) {
					return filepath.SkipDir
				}
				return nil
			}
			if !d.Type().IsRegular() {
				return nil
			}
			rel, _ := filepath.Rel(abs, fp)
			return add(path.Join(clean, filepath.ToSlash(rel)))
		})
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}

// planFormat groups files by language, version and formatter command.
func (a *App) planFormat(files []string) (groups []*formatGroup, unsupported []string, failed []formatFailure) {
	byKey := map[string]*formatGroup{}
	unsup := map[string]bool{}
	notInstalled := map[string]*formatFailure{}
	for _, rel := range files {
		ext := strings.ToLower(path.Ext(rel))
		ll := a.langForFile(rel)
		cmd := ""
		if ll != nil {
			cmd = ll.Format[ext]
		}
		if cmd == "" {
			if ext == "" {
				ext = path.Base(rel)
			}
			unsup[ext] = true
			continue
		}
		vr := a.resolveVersion(ll, path.Dir(rel), "")
		if !vr.Installed || vr.Version == "" {
			f := notInstalled[ll.ID]
			if f == nil {
				f = &formatFailure{Lang: ll.ID, Error: ll.Name + " is not installed"}
				notInstalled[ll.ID] = f
			}
			f.Files = append(f.Files, rel)
			continue
		}
		key := ll.ID + "\x00" + vr.Version + "\x00" + cmd
		g := byKey[key]
		if g == nil {
			g = &formatGroup{lang: ll.ID, version: vr.Version, cmd: cmd}
			byKey[key] = g
			groups = append(groups, g)
		}
		g.files = append(g.files, rel)
	}
	for e := range unsup {
		unsupported = append(unsupported, e)
	}
	sort.Strings(unsupported)
	ids := make([]string, 0, len(notInstalled))
	for id := range notInstalled {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	for _, id := range ids {
		failed = append(failed, *notInstalled[id])
	}
	return groups, unsupported, failed
}

// formatCommand fills {files} with the quoted paths, relative to /workspace.
func formatCommand(cmd string, files []string) string {
	q := make([]string, len(files))
	for i, f := range files {
		q[i] = shQuote(f)
	}
	return strings.ReplaceAll(cmd, "{files}", strings.Join(q, " "))
}

// fsFormat runs the formatter of each file's language in that language's container.
func (a *App) fsFormat(w http.ResponseWriter, r *http.Request) {
	var b struct{ Paths []string }
	if readJSON(r, &b) != nil || len(b.Paths) == 0 {
		httpError(w, 400, "bad request")
		return
	}
	files, err := a.formatFiles(b.Paths)
	if err != nil {
		if errors.Is(err, errPath) || errors.Is(err, fs.ErrNotExist) {
			fsErr(w, err)
		} else {
			httpError(w, 400, err.Error())
		}
		return
	}
	groups, unsupported, failed := a.planFormat(files)
	res := formatResult{Formatted: []string{}, Failed: failed, Unsupported: unsupported}
	if res.Failed == nil {
		res.Failed = []formatFailure{}
	}
	if res.Unsupported == nil {
		res.Unsupported = []string{}
	}
	for _, g := range groups {
		if err := a.ensureSidecar(g.lang, g.version); err != nil {
			res.Failed = append(res.Failed, formatFailure{Lang: g.lang, Files: g.files, Error: err.Error()})
			continue
		}
		for i := 0; i < len(g.files); i += formatBatch {
			batch := g.files[i:min(i+formatBatch, len(g.files))]
			_, err := dockerOut(3*time.Minute, "exec", "-w", "/workspace", scName(g.lang, g.version), "bash", "-c", formatCommand(g.cmd, batch))
			if err != nil {
				res.Failed = append(res.Failed, formatFailure{Lang: g.lang, Files: batch, Error: clipErr(err.Error())})
				continue
			}
			res.Formatted = append(res.Formatted, batch...)
		}
	}
	writeJSON(w, 200, res)
}

func clipErr(s string) string {
	s = strings.TrimSpace(s)
	if len(s) > 2000 {
		s = s[:2000] + "…"
	}
	return s
}
