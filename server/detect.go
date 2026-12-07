package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

type detectResult struct {
	Lang             string   `json:"lang"`
	Cwd              string   `json:"cwd"`
	Command          string   `json:"command"`
	Project          bool     `json:"project"`
	Version          string   `json:"version"`
	VersionSource    string   `json:"versionSource"`
	VersionInstalled bool     `json:"versionInstalled"`
	Versions         []string `json:"versions"`
}

// resolveVersion applies spec §5 for language ll from workspace-relative folder dir.
func (a *App) resolveVersion(ll *catalogLang, dir, request string) versionResolution {
	if ll.ID == "core" {
		return versionResolution{Source: "default", Installed: true}
	}
	return resolveVersionIn(a.Cfg.Workspace, ll.langSpec, dir, request,
		func(v string) bool { return a.imageInstalled(ll.ID, v) }, a.stateDefault(ll.ID))
}

// withVersion fills the version fields of a detection result.
func (a *App) withVersion(res *detectResult, ll *catalogLang, request string) *detectResult {
	vr := a.resolveVersion(ll, res.Cwd, request)
	res.Version, res.VersionSource, res.VersionInstalled = vr.Version, vr.Source, vr.Installed
	res.Versions = []string{}
	if ll.ID != "core" {
		res.Versions = ll.versionList()
	}
	return res
}

// cleanRel cleans a workspace-relative path (never outside the root).
func cleanRel(p string) string {
	p = filepath.ToSlash(p)
	// filepath.Clean("/" + p) cannot climb above the root.
	return strings.TrimPrefix(filepath.ToSlash(filepath.Clean("/"+p)), "/")
}

func shQuote(s string) string {
	if s == "" {
		return "''"
	}
	safe := true
	for _, c := range s {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || strings.ContainsRune("._-/+=:,@%", c)) {
			safe = false
			break
		}
	}
	if safe {
		return s
	}
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

func relFrom(base, target string) string {
	if base == "" {
		return target
	}
	if target == base {
		return "."
	}
	if strings.HasPrefix(target, base+"/") {
		return target[len(base)+1:]
	}
	return target
}

// expand replaces placeholders; {file} is relative to the execution cwd.
func expand(cmd, rel, cwd string) string {
	file := relFrom(cwd, rel)
	base := path.Base(rel)
	name := strings.TrimSuffix(base, path.Ext(base))
	dir := path.Dir(rel)
	if dir == "." {
		dir = ""
	}
	d := dir
	if d == "" {
		d = "."
	}
	return strings.NewReplacer("{file}", shQuote(file), "{name}", shQuote(name),
		"{path}", shQuote(rel), "{dir}", shQuote(d)).Replace(cmd)
}

// extContent: content rules for extensions shared by several languages. The first rule whose
// pattern matches picks its language; otherwise the default language of the extension wins.
var extContent = map[string]struct {
	def   string
	rules []struct {
		lang string
		re   *regexp.Regexp
	}
}{
	".m": {def: "octave", rules: []struct {
		lang string
		re   *regexp.Regexp
	}{{"objc", regexp.MustCompile(`(?m)^\s*(#import|#include|@interface|@implementation|@import|@protocol)\b`)}}},
	".pl": {def: "perl", rules: []struct {
		lang string
		re   *regexp.Regexp
	}{{"prolog", regexp.MustCompile(`(?m)^\s*(:-|[a-z]\w*(\([^)]*\))?\s*:-)`)}}},
}

// langForFile picks the language of a workspace file: by (case-insensitive) extension, using
// file content when several languages claim it, then preferring installed languages.
func (a *App) langForFile(rel string) *catalogLang {
	ext := strings.ToLower(path.Ext(rel))
	handles := func(l *catalogLang) bool {
		for _, e := range l.Extensions {
			if strings.ToLower(e) == ext {
				return true
			}
		}
		return false
	}
	var cands []*catalogLang
	seen := map[string]bool{}
	for _, l := range a.catalog() {
		if handles(l) {
			cands = append(cands, l)
			seen[l.ID] = true
		}
	}
	bundled := a.plugins().scanBundled(false)
	ids := make([]string, 0, len(bundled))
	for id, b := range bundled {
		if b.m.Language != nil {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	for _, id := range ids {
		if l := newCatalogLang(bundled[id].m); !seen[l.ID] && handles(l) {
			cands = append(cands, l)
			seen[l.ID] = true
		}
	}
	if len(cands) == 0 {
		return nil
	}
	byID := func(id string) *catalogLang {
		for _, c := range cands {
			if c.ID == id {
				return c
			}
		}
		return nil
	}
	if rule, ok := extContent[ext]; ok && len(cands) > 1 {
		want := rule.def
		if b, err := os.ReadFile(filepath.Join(a.Cfg.Workspace, filepath.FromSlash(cleanRel(rel)))); err == nil || len(b) > 0 {
			if len(b) > 16<<10 {
				b = b[:16<<10]
			}
			for _, r := range rule.rules {
				if r.re.Match(b) {
					want = r.lang
					break
				}
			}
		}
		if c := byID(want); c != nil {
			return c
		}
	}
	for _, c := range cands {
		if a.langInstalled(c.ID) {
			return c
		}
	}
	return cands[0]
}

func markerExists(dir, marker string) bool {
	if strings.ContainsAny(marker, "*?[") {
		m, _ := filepath.Glob(filepath.Join(dir, marker))
		return len(m) > 0
	}
	_, err := os.Stat(filepath.Join(dir, marker))
	return err == nil
}

func (a *App) detect(relIn, force, reqVersion string) (*detectResult, error) {
	return a.detectMode(relIn, force, reqVersion, false)
}

// runSpec returns the run commands of a language: the normal ones, or those of its debug section.
func runSpec(ll *catalogLang, debug bool) (fileRun map[string]string, projectRuns []projectRun) {
	if !debug {
		return ll.FileRun, ll.ProjectRun
	}
	if ll.Debug == nil {
		return nil, nil
	}
	return ll.Debug.FileRun, ll.Debug.ProjectRun
}

// detectMode finds the language, folder and command for a file. In debug mode the commands come
// from the language's debug section (they hold a {port} placeholder, filled when the session starts)
// and the "debug" key of .alllang.json replaces its "command".
func (a *App) detectMode(relIn, force, reqVersion string, debug bool) (*detectResult, error) {
	rel := cleanRel(relIn)
	if rel == "" {
		return nil, badReq("path required")
	}
	fileDir := path.Dir(rel)
	if fileDir == "." {
		fileDir = ""
	}
	ws := a.Cfg.Workspace
	ext := path.Ext(rel)

	// 1. override .alllang.json en remontant
	for d := fileDir; ; d = parentDir(d) {
		if b, err := os.ReadFile(filepath.Join(ws, filepath.FromSlash(d), ".alllang.json")); err == nil {
			var o struct {
				Lang    string `json:"lang"`
				Command string `json:"command"`
				Debug   string `json:"debug"`
			}
			ok := json.Unmarshal(b, &o) == nil
			if ok && debug {
				o.Command = o.Debug
			}
			if ok && (o.Command != "" || o.Lang != "") {
				ll := a.lang(o.Lang)
				if ll == nil {
					ll = a.lang(force)
				}
				if ll == nil {
					ll = a.langForFile(rel)
				}
				if ll != nil {
					cmd := o.Command
					if cmd == "" {
						fr, _ := runSpec(ll, debug)
						cmd = fr[strings.ToLower(ext)]
					}
					if cmd != "" {
						return a.withVersion(&detectResult{Lang: ll.ID, Cwd: d, Command: expand(cmd, rel, d), Project: o.Command != "" && d != fileDir}, ll, reqVersion), nil
					}
				}
			}
		}
		if d == "" {
			break
		}
	}

	ll := a.lang(force)
	if ll == nil {
		ll = a.langForFile(rel)
	}
	if ll == nil {
		return nil, &httpErr{404, "no language for extension " + ext}
	}
	fileRun, projectRuns := runSpec(ll, debug)
	if debug && ll.Debug == nil {
		return nil, &httpErr{404, "no debugger for " + ll.ID}
	}
	// 2. markers projet
	for d := fileDir; ; d = parentDir(d) {
		abs := filepath.Join(ws, filepath.FromSlash(d))
		for _, pr := range projectRuns {
			if markerExists(abs, pr.Marker) {
				return a.withVersion(&detectResult{Lang: ll.ID, Cwd: d, Command: expand(pr.Command, rel, d), Project: true}, ll, reqVersion), nil
			}
		}
		if d == "" {
			break
		}
	}
	// 3. fileRun
	cmd := fileRun[strings.ToLower(ext)]
	if cmd == "" {
		cmd = fileRun[ext]
	}
	if cmd == "" {
		return nil, &httpErr{404, "no run command for " + ext}
	}
	return a.withVersion(&detectResult{Lang: ll.ID, Cwd: fileDir, Command: expand(cmd, rel, fileDir)}, ll, reqVersion), nil
}

func parentDir(d string) string {
	if d == "" {
		return ""
	}
	p := path.Dir(d)
	if p == "." {
		return ""
	}
	return p
}

func (a *App) handleDetect(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	res, err := a.detectMode(q.Get("path"), q.Get("lang"), q.Get("version"), q.Get("debug") == "1")
	if err != nil {
		rtErr(w, err)
		return
	}
	writeJSON(w, 200, res)
}

// projectRoot: nearest folder (from the file's folder up) holding a project marker of the language,
// else the file's folder (or the folder itself when rel is a directory).
func (a *App) projectRoot(rel string, ll *catalogLang) string {
	ws := a.Cfg.Workspace
	dir := rel
	if fi, err := os.Stat(filepath.Join(ws, filepath.FromSlash(rel))); err != nil || !fi.IsDir() {
		dir = parentDir(rel)
	}
	for d := dir; ; d = parentDir(d) {
		abs := filepath.Join(ws, filepath.FromSlash(d))
		for _, pr := range ll.ProjectRun {
			if markerExists(abs, pr.Marker) {
				return d
			}
		}
		if d == "" {
			break
		}
	}
	return dir
}

// handleProjectVersion pins a language version for a project by merging it into .alllang.json.
func (a *App) handleProjectVersion(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Path    string `json:"path"`
		Lang    string `json:"lang"`
		Version string `json:"version"`
	}
	if readJSON(r, &b) != nil {
		httpError(w, 400, "bad json")
		return
	}
	ll := a.lang(b.Lang)
	if b.Lang == "core" || ll == nil {
		rtErr(w, badReqOrUnknown(b.Lang))
		return
	}
	v, ok := normalizeVersion(b.Version, ll.versionList())
	if !ok {
		httpError(w, 400, "unknown version "+b.Version+" for "+ll.ID)
		return
	}
	rel := cleanRel(b.Path)
	root := a.projectRoot(rel, ll)
	abs, _, err := a.fsPath(root, true)
	if err != nil {
		httpError(w, 403, "invalid path")
		return
	}
	file := filepath.Join(abs, ".alllang.json")
	doc := map[string]any{}
	if raw, err := os.ReadFile(file); err == nil {
		if json.Unmarshal(raw, &doc) != nil || doc == nil {
			httpError(w, 409, ".alllang.json is not a valid JSON object")
			return
		}
	}
	vers, _ := doc["versions"].(map[string]any)
	if vers == nil {
		vers = map[string]any{}
	}
	vers[ll.ID] = v
	doc["versions"] = vers
	out, _ := json.MarshalIndent(doc, "", "  ")
	if err := os.MkdirAll(abs, 0o755); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	if err := writeFileAtomic(file, append(out, '\n'), 0o644); err != nil {
		httpError(w, 500, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "path": path.Join(root, ".alllang.json"), "lang": ll.ID, "version": v})
}
