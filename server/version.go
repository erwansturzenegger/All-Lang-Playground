package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var numRe = regexp.MustCompile(`\d+(?:\.\d+)*`)

// normalizeVersion maps a raw version string found in a project (or typed by a user) to one of the
// available release lines: exact match first, then progressively shorter dotted prefixes
// ("17.0.2" -> "17.0" -> "17"), then the newest available line starting with the given prefix ("3" -> "3.13").
// Operators and decorations are ignored: "^8.3" -> "8.3", "go 1.27.3" -> "1.27", "temurin-21.0.2" -> "21",
// "3.13.x" -> "3.13". available is ordered newest first.
func normalizeVersion(raw string, available []string) (string, bool) {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return "", false
	}
	for _, a := range available {
		if a == s {
			return a, true
		}
	}
	m := numRe.FindString(s)
	if m == "" {
		return "", false
	}
	parts := strings.Split(m, ".")
	for n := len(parts); n >= 1; n-- {
		cand := strings.Join(parts[:n], ".")
		for _, a := range available {
			if a == cand {
				return a, true
			}
		}
	}
	// a bare major ("3") selects the newest available line of that major
	if len(parts) == 1 {
		for _, a := range available {
			if strings.HasPrefix(a, parts[0]+".") {
				return a, true
			}
		}
	}
	return "", false
}

// parseToolVersions returns the first version listed for tool in an asdf .tool-versions file.
func parseToolVersions(content, tool string) string {
	for _, line := range strings.Split(content, "\n") {
		if i := strings.IndexByte(line, '#'); i >= 0 {
			line = line[:i]
		}
		f := strings.Fields(line)
		if len(f) >= 2 && f[0] == tool {
			return f[1]
		}
	}
	return ""
}

// extractVersion pulls the raw version out of a version file's content.
func (vf *versionFile) extract(content string) string {
	if vf.re != nil {
		m := vf.re.FindStringSubmatch(content)
		switch {
		case m == nil:
			return ""
		case len(m) > 1:
			return m[1]
		}
		return m[0]
	}
	for _, line := range strings.Split(content, "\n") {
		line = strings.TrimSpace(line)
		if line != "" && !strings.HasPrefix(line, "#") {
			return line
		}
	}
	return ""
}

// readSmallFile reads at most 256 KiB of a regular file.
func readSmallFile(p string) (string, bool) {
	f, err := os.Open(p)
	if err != nil {
		return "", false
	}
	defer f.Close()
	if st, err := f.Stat(); err != nil || !st.Mode().IsRegular() {
		return "", false
	}
	buf := make([]byte, 256<<10)
	n, _ := f.Read(buf)
	return string(buf[:n]), true
}

type alllangFile struct {
	Lang     string            `json:"lang"`
	Command  string            `json:"command"`
	Version  string            `json:"version"`
	Versions map[string]string `json:"versions"`
}

// readAlllang parses dir/.alllang.json (nil if absent or invalid).
func readAlllang(dir string) *alllangFile {
	b, err := os.ReadFile(filepath.Join(dir, ".alllang.json"))
	if err != nil {
		return nil
	}
	var o alllangFile
	if json.Unmarshal(b, &o) != nil {
		return nil
	}
	return &o
}

type versionResolution struct {
	Version   string // resolved line ("" when nothing could be resolved, e.g. core)
	Source    string // request | alllang.json | <file name> | default
	Installed bool
	Implicit  bool // true when Source is a project version file (soft preference)
}

// resolveVersionIn applies spec §5 for language ll starting from workspace-relative folder dir.
// installed reports whether a version of the language has its image.
func resolveVersionIn(ws string, ll *langSpec, dir, request string, installed func(string) bool, stateDefault string) versionResolution {
	dir = cleanRel(dir)
	res := func(v, src string) versionResolution {
		return versionResolution{Version: v, Source: src, Installed: installed(v), Implicit: src != "request" && src != "alllang.json" && src != "default"}
	}
	avail := ll.versionList()
	// 1. explicit request
	if request != "" {
		if v, ok := normalizeVersion(request, avail); ok {
			return res(v, "request")
		}
	}
	// 2. nearest .alllang.json with a version for this language
	for d := dir; ; d = parentDir(d) {
		abs := filepath.Join(ws, filepath.FromSlash(d))
		if o := readAlllang(abs); o != nil {
			raw := o.Versions[ll.ID]
			if raw == "" && o.Version != "" && (o.Lang == "" || o.Lang == ll.ID) {
				raw = o.Version
			}
			if raw != "" {
				if v, ok := normalizeVersion(raw, avail); ok {
					return res(v, "alllang.json")
				}
			}
		}
		if d == "" {
			break
		}
	}
	// 3. nearest version file, then .tool-versions, walking up
	for d := dir; ; d = parentDir(d) {
		abs := filepath.Join(ws, filepath.FromSlash(d))
		for i := range ll.VersionFiles {
			vf := &ll.VersionFiles[i]
			if c, ok := readSmallFile(filepath.Join(abs, filepath.FromSlash(vf.File))); ok {
				if v, ok := normalizeVersion(vf.extract(c), avail); ok {
					return res(v, vf.File)
				}
			}
		}
		if key := ll.ToolVersions["asdf"]; key != "" {
			if c, ok := readSmallFile(filepath.Join(abs, ".tool-versions")); ok {
				if v, ok := normalizeVersion(parseToolVersions(c, key), avail); ok {
					return res(v, ".tool-versions")
				}
			}
		}
		if d == "" {
			break
		}
	}
	// 4. default installed version
	return res(defaultVersion(ll, stateDefault, installed), "default")
}

// defaultVersion: the user's choice if installed, else the manifest default if installed,
// else the first installed version, else the manifest default.
func defaultVersion(ll *langSpec, stateDefault string, installed func(string) bool) string {
	if stateDefault != "" && ll.hasVersion(stateDefault) && installed(stateDefault) {
		return stateDefault
	}
	if installed(ll.DefaultVersion) {
		return ll.DefaultVersion
	}
	for _, v := range ll.Versions {
		if installed(v.Version) {
			return v.Version
		}
	}
	if stateDefault != "" && ll.hasVersion(stateDefault) {
		return stateDefault
	}
	return ll.DefaultVersion
}
