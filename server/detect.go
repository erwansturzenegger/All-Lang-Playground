package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

type detectResult struct {
	Lang    string `json:"lang"`
	Cwd     string `json:"cwd"`
	Command string `json:"command"`
	Project bool   `json:"project"`
}

// cleanRel nettoie un chemin relatif au workspace (jamais en dehors de la racine).
func cleanRel(p string) string {
	return strings.TrimPrefix(path.Clean("/"+filepath.ToSlash(p)), "/")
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

// expand remplace les placeholders ; {file} relatif au cwd d'exécution.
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

// langForExt : premier langage installé gérant l'extension, sinon le premier.
func (a *App) langForExt(ext string) *catalogLang {
	ext = strings.ToLower(ext)
	rt := a.runtime()
	var first *catalogLang
	for _, l := range a.catalog() {
		for _, e := range l.Extensions {
			if strings.ToLower(e) != ext {
				continue
			}
			if first == nil {
				first = l
			}
			rt.mu.Lock()
			_, inst := rt.images[l.ID]
			rt.mu.Unlock()
			if inst || l.ID == "core" {
				return l
			}
			break
		}
	}
	return first
}

func markerExists(dir, marker string) bool {
	if strings.ContainsAny(marker, "*?[") {
		m, _ := filepath.Glob(filepath.Join(dir, marker))
		return len(m) > 0
	}
	_, err := os.Stat(filepath.Join(dir, marker))
	return err == nil
}

func (a *App) detect(relIn, force string) (*detectResult, error) {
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
			}
			if json.Unmarshal(b, &o) == nil && (o.Command != "" || o.Lang != "") {
				ll := a.lang(o.Lang)
				if ll == nil {
					ll = a.lang(force)
				}
				if ll == nil {
					ll = a.langForExt(ext)
				}
				if ll != nil {
					cmd := o.Command
					if cmd == "" {
						cmd = ll.FileRun[strings.ToLower(ext)]
					}
					if cmd != "" {
						return &detectResult{Lang: ll.ID, Cwd: d, Command: expand(cmd, rel, d), Project: o.Command != "" && d != fileDir}, nil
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
		ll = a.langForExt(ext)
	}
	if ll == nil {
		return nil, &httpErr{404, "no language for extension " + ext}
	}
	// 2. markers projet
	for d := fileDir; ; d = parentDir(d) {
		abs := filepath.Join(ws, filepath.FromSlash(d))
		for _, pr := range ll.ProjectRun {
			if markerExists(abs, pr.Marker) {
				return &detectResult{Lang: ll.ID, Cwd: d, Command: expand(pr.Command, rel, d), Project: true}, nil
			}
		}
		if d == "" {
			break
		}
	}
	// 3. fileRun
	cmd := ll.FileRun[strings.ToLower(ext)]
	if cmd == "" {
		cmd = ll.FileRun[ext]
	}
	if cmd == "" {
		return nil, &httpErr{404, "no run command for " + ext}
	}
	return &detectResult{Lang: ll.ID, Cwd: fileDir, Command: expand(cmd, rel, fileDir)}, nil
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
	res, err := a.detect(r.URL.Query().Get("path"), r.URL.Query().Get("lang"))
	if err != nil {
		rtErr(w, err)
		return
	}
	writeJSON(w, 200, res)
}
