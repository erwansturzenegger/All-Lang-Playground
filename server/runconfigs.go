package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
)

// Run configurations: the named, editable ways to run something, stored in the workspace at
// .alllang/run.json so they travel with the project and diff well in git.

const (
	runConfigsFile = ".alllang/run.json"
	maxRunConfigs  = 200
	maxRunBody     = 256 << 10
	maxEnvEntries  = 64
	maxEnvKey      = 128
	maxEnvValue    = 4096
)

// reservedEnv: set by the server on every session, so a user value would be silently overridden.
var reservedEnv = map[string]bool{"TERM": true, "PG_SESSION": true, "COLUMNS": true, "LINES": true}

// RunConfig mirrors the frontend type; unknown fields are dropped on decode.
type RunConfig struct {
	ID         string            `json:"id"`
	Name       string            `json:"name"`
	Kind       string            `json:"kind"`
	Path       string            `json:"path,omitempty"`
	Lang       string            `json:"lang,omitempty"`
	Version    string            `json:"version,omitempty"`
	Cwd        string            `json:"cwd,omitempty"`
	Command    string            `json:"command,omitempty"`
	Args       string            `json:"args,omitempty"`
	Env        map[string]string `json:"env,omitempty"`
	MemLimitMB int               `json:"memLimitMB,omitempty"`
}

var rcMu sync.Mutex

func validEnvKey(k string) bool {
	if k == "" || len(k) > maxEnvKey {
		return false
	}
	for i := 0; i < len(k); i++ {
		c := k[i]
		if c == '_' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || i > 0 && c >= '0' && c <= '9' {
			continue
		}
		return false
	}
	return true
}

// validateEnv checks user-provided environment variables (sessions and run configurations).
func validateEnv(env map[string]string) error {
	if len(env) > maxEnvEntries {
		return badReq(fmt.Sprintf("env: at most %d variables", maxEnvEntries))
	}
	for k, v := range env {
		switch {
		case !validEnvKey(k):
			return badReq(fmt.Sprintf("env: invalid name %q (letters, digits and _, not starting with a digit, at most %d bytes)", k, maxEnvKey))
		case reservedEnv[k]:
			return badReq("env: " + k + " is set by the server and cannot be overridden")
		case len(v) > maxEnvValue:
			return badReq(fmt.Sprintf("env: value of %s is longer than %d bytes", k, maxEnvValue))
		case strings.IndexByte(v, 0) >= 0:
			return badReq("env: value of " + k + " contains a NUL byte")
		}
	}
	return nil
}

// envList renders env as KEY=VALUE entries sorted by key, so the process environment is deterministic.
func envList(env map[string]string) []string {
	if len(env) == 0 {
		return nil
	}
	keys := make([]string, 0, len(env))
	for k := range env {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	out := make([]string, len(keys))
	for i, k := range keys {
		out[i] = k + "=" + env[k]
	}
	return out
}

func validID(s string) bool {
	if s == "" || len(s) > 64 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c == '_' || c == '-' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9') {
			return false
		}
	}
	return true
}

// relInside checks a workspace-relative path: no absolute form, no "..", no NUL, no symlink out.
func (a *App) relInside(field, p string) error {
	if p == "" {
		return nil
	}
	if strings.ContainsAny(p, "\x00\\") || strings.HasPrefix(p, "/") || strings.Contains(p, ":") {
		return badReq(field + " must be a path relative to the workspace")
	}
	if _, _, err := a.fsPath(p, true); err != nil {
		if errors.Is(err, errPath) {
			return badReq(field + " must stay inside the workspace")
		}
		return badReq(field + ": " + err.Error())
	}
	return nil
}

func (a *App) validateRunConfigs(list []RunConfig) ([]RunConfig, error) {
	if len(list) > maxRunConfigs {
		return nil, badReq(fmt.Sprintf("at most %d run configurations", maxRunConfigs))
	}
	ids, names := make(map[string]bool, len(list)), make(map[string]bool, len(list))
	for i := range list {
		c := &list[i]
		c.Name = strings.TrimSpace(c.Name)
		at := fmt.Sprintf("configuration %d: ", i+1)
		switch {
		case !validID(c.ID):
			return nil, badReq(at + "id must be 1 to 64 characters among letters, digits, - and _")
		case ids[c.ID]:
			return nil, badReq(at + "duplicate id " + c.ID)
		case c.Name == "" || len([]rune(c.Name)) > 120:
			return nil, badReq(at + "name must be 1 to 120 characters")
		case names[strings.ToLower(c.Name)]:
			return nil, badReq(at + "duplicate name " + c.Name)
		case c.Kind != "file" && c.Kind != "command":
			return nil, badReq(at + "kind must be file or command")
		case len(c.Lang) > 64 || len(c.Version) > 64:
			return nil, badReq(at + "lang and version are limited to 64 characters")
		case len(c.Command) > 4096 || len(c.Args) > 4096:
			return nil, badReq(at + "command and args are limited to 4096 characters")
		case c.MemLimitMB < 0 || c.MemLimitMB > 65536:
			return nil, badReq(at + "memLimitMB must be between 0 and 65536")
		}
		ids[c.ID], names[strings.ToLower(c.Name)] = true, true
		if err := a.relInside(at+"path", c.Path); err != nil {
			return nil, err
		}
		if err := a.relInside(at+"cwd", c.Cwd); err != nil {
			return nil, err
		}
		if err := validateEnv(c.Env); err != nil {
			return nil, badReq(at + err.Error())
		}
		if len(c.Env) == 0 {
			c.Env = nil
		}
	}
	return list, nil
}

// loadRunConfigs: a missing file is an empty list; a damaged one is a 409 the user can fix.
func (a *App) loadRunConfigs() ([]RunConfig, error) {
	b, err := os.ReadFile(filepath.Join(a.Cfg.Workspace, filepath.FromSlash(runConfigsFile)))
	if errors.Is(err, fs.ErrNotExist) {
		return []RunConfig{}, nil
	}
	damaged := &httpErr{409, "Run configurations could not be read: fix or delete " + runConfigsFile + " in the workspace"}
	if err != nil {
		return nil, damaged
	}
	var doc struct {
		Configs []RunConfig `json:"configs"`
	}
	if json.Unmarshal(b, &doc) != nil {
		return nil, damaged
	}
	if doc.Configs == nil {
		doc.Configs = []RunConfig{}
	}
	return doc.Configs, nil
}

// saveRunConfigs writes through a temp file and a rename so a crash never leaves half a file.
func (a *App) saveRunConfigs(list []RunConfig) error {
	b, err := json.MarshalIndent(struct {
		Configs []RunConfig `json:"configs"`
	}{list}, "", "  ")
	if err != nil {
		return err
	}
	dir := filepath.Join(a.Cfg.Workspace, filepath.Dir(filepath.FromSlash(runConfigsFile)))
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".run-*.tmp")
	if err != nil {
		return err
	}
	_, werr := tmp.Write(append(b, '\n'))
	cerr := tmp.Close()
	if err := errors.Join(werr, cerr, os.Chmod(tmp.Name(), 0o644)); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	if err := os.Rename(tmp.Name(), filepath.Join(a.Cfg.Workspace, filepath.FromSlash(runConfigsFile))); err != nil {
		os.Remove(tmp.Name())
		return err
	}
	return nil
}

func registerRunConfigs(mux *http.ServeMux, a *App) {
	mux.HandleFunc("GET /_/api/runconfigs", func(w http.ResponseWriter, r *http.Request) {
		rcMu.Lock()
		list, err := a.loadRunConfigs()
		rcMu.Unlock()
		if err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]any{"configs": list})
	})
	mux.HandleFunc("PUT /_/api/runconfigs", func(w http.ResponseWriter, r *http.Request) {
		var b struct {
			Configs []RunConfig `json:"configs"`
		}
		defer r.Body.Close()
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxRunBody)).Decode(&b); err != nil {
			var mb *http.MaxBytesError
			if errors.As(err, &mb) {
				httpError(w, 413, "run configurations are limited to 256 KiB")
				return
			}
			httpError(w, 400, "bad json")
			return
		}
		list, err := a.validateRunConfigs(b.Configs)
		if err != nil {
			rtErr(w, err)
			return
		}
		if list == nil {
			list = []RunConfig{}
		}
		rcMu.Lock()
		err = a.saveRunConfigs(list)
		rcMu.Unlock()
		if err != nil {
			httpError(w, 500, "could not write "+runConfigsFile+": "+err.Error())
			return
		}
		writeJSON(w, 200, map[string]any{"configs": list})
	})
}
