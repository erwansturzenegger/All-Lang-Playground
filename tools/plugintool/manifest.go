package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Manifest is plugins/<id>/manifest.json (schema 1, see docs/PLUGINS.md section 3).
type Manifest struct {
	Schema       int               `json:"schema"`
	ID           string            `json:"id"`
	Type         string            `json:"type"`
	Version      string            `json:"version"`
	Name         string            `json:"name"`
	Icon         string            `json:"icon"`
	Description  map[string]string `json:"description"`
	Homepage     string            `json:"homepage"`
	License      string            `json:"license"`
	ToolLicenses []ToolLicense     `json:"toolLicenses"`
	Tags         []string          `json:"tags"`
	Bundles      []string          `json:"bundles"`
	Tiobe        *int              `json:"tiobe"`
	Compat       map[string]string `json:"compat"`
	Permissions  []string          `json:"permissions"`
	Language     *Language         `json:"language,omitempty"`

	Dir string `json:"-"` // plugin directory on disk
}

type ToolLicense struct {
	Name    string `json:"name"`
	License string `json:"license"`
}

type Language struct {
	ID             string            `json:"id"`
	DefaultVersion string            `json:"defaultVersion"`
	Versions       []LangVersion     `json:"versions"`
	VersionFiles   []VersionFile     `json:"versionFiles"`
	ToolVersions   map[string]string `json:"toolVersions"`
	DefaultMemMB   int               `json:"defaultMemMB"`
	Extensions     []string          `json:"extensions"`
	CodeMirror     *string           `json:"codemirror"`
	VersionCmd     string            `json:"versionCmd"`
	Env            map[string]string `json:"env"`
	FileRun        map[string]string `json:"fileRun"`
	Format         map[string]string `json:"format"`
	Debug          *DebugSpec        `json:"debug"`
	ProjectRun     []ProjectRun      `json:"projectRun"`
	Shell          string            `json:"shell"`
	Test           TestSpec          `json:"test"`
}

// DebugSpec: commands that start a program under a debug agent listening on {port}, and the
// Debug Adapter Protocol request (attach or launch) the IDE then sends with Config as arguments.
type DebugSpec struct {
	FileRun    map[string]string `json:"fileRun"`
	ProjectRun []ProjectRun      `json:"projectRun"`
	Request    string            `json:"request"`
	Config     map[string]any    `json:"config"`
}

type LangVersion struct {
	Version   string            `json:"version"`
	Label     string            `json:"label"`
	BuildArgs map[string]string `json:"buildArgs"`
	LTS       bool              `json:"lts"`
}

type VersionFile struct {
	File  string `json:"file"`
	Regex string `json:"regex"`
}

type ProjectRun struct {
	Marker  string `json:"marker"`
	Command string `json:"command"`
}

type TestSpec struct {
	File    string `json:"file"`
	Command string `json:"command"`
}

var (
	reID      = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,40}$`)
	reLangID  = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,30}$`)
	reVersion = regexp.MustCompile(`^[a-z0-9][a-z0-9.+-]{0,30}$`)
	reSemver  = regexp.MustCompile(`^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$`)
	reCompat  = regexp.MustCompile(`^(>=|<=|>|<|=|\^|~)?\s*\d+(\.\d+){0,2}$`)
	reArgKey  = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)
)

var (
	knownTypes   = map[string]bool{"language": true, "theme": true, "template": true, "ui": true}
	idPrefix     = map[string]string{"language": "lang-", "theme": "theme-", "template": "template-", "ui": "ui-"}
	knownBundles = map[string]bool{"web": true, "systems": true, "jvm": true, "dotnet": true, "data": true,
		"logic": true, "scripting": true, "mobile": true, "legacy": true}
	knownPerms = map[string]bool{"docker.image": true, "network": true}
)

// LoadManifest reads one plugin directory. The second result lists unknown JSON fields.
func LoadManifest(dir string) (*Manifest, []string, error) {
	b, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return nil, nil, err
	}
	var m Manifest
	if err := json.Unmarshal(b, &m); err != nil {
		return nil, nil, fmt.Errorf("manifest.json: %w", err)
	}
	m.Dir = dir
	var unknown []string
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	var probe Manifest
	if err := dec.Decode(&probe); err != nil && strings.Contains(err.Error(), "unknown field") {
		unknown = append(unknown, err.Error())
	}
	return &m, unknown, nil
}

// LoadAll loads every plugins/<dir>/manifest.json, sorted by directory name.
// Directories without manifest.json are reported in the error list.
func LoadAll(pluginsDir string) ([]*Manifest, []Issue) {
	var issues []Issue
	entries, err := os.ReadDir(pluginsDir)
	if err != nil {
		return nil, []Issue{{File: pluginsDir, Msg: err.Error()}}
	}
	var out []*Manifest
	for _, e := range entries {
		if !e.IsDir() || strings.HasPrefix(e.Name(), ".") {
			continue
		}
		dir := filepath.Join(pluginsDir, e.Name())
		m, unknown, err := LoadManifest(dir)
		if err != nil {
			issues = append(issues, Issue{File: filepath.Join(dir, "manifest.json"), Msg: err.Error()})
			continue
		}
		for _, u := range unknown {
			issues = append(issues, Issue{File: filepath.Join(dir, "manifest.json"), Msg: u, Warn: true})
		}
		out = append(out, m)
	}
	sort.Slice(out, func(i, j int) bool { return filepath.Base(out[i].Dir) < filepath.Base(out[j].Dir) })
	return out, issues
}

// VersionByName returns the version entry or nil.
func (l *Language) VersionByName(v string) *LangVersion {
	for i := range l.Versions {
		if l.Versions[i].Version == v {
			return &l.Versions[i]
		}
	}
	return nil
}
