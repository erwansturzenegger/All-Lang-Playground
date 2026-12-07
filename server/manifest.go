package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var (
	pluginIDRe   = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,40}$`)
	versionStrRe = regexp.MustCompile(`^[a-z0-9][a-z0-9.+-]{0,30}$`)
	langIDRe     = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)
)

type projectRun struct {
	Marker  string `json:"marker"`
	Command string `json:"command"`
}

type i18n struct {
	En string `json:"en"`
	Fr string `json:"fr"`
}

type toolLicense struct {
	Name    string `json:"name"`
	License string `json:"license"`
}

type versionSpec struct {
	Version   string            `json:"version"`
	Label     string            `json:"label"`
	BuildArgs map[string]string `json:"buildArgs"`
	LTS       bool              `json:"lts"`
}

type versionFile struct {
	File  string `json:"file"`
	Regex string `json:"regex"`
	re    *regexp.Regexp
}

type langTest struct {
	File    string `json:"file"`
	Command string `json:"command"`
}

// debugSpec: how to debug a program of the language. The program runs as a normal run session
// with a debug agent listening on {port}; the IDE then speaks the Debug Adapter Protocol to that port.
type debugSpec struct {
	FileRun    map[string]string `json:"fileRun"`
	ProjectRun []projectRun      `json:"projectRun"`
	Request    string            `json:"request"` // DAP request sent after initialize: attach (default) or launch
	Config     map[string]any    `json:"config"`  // arguments of that request; strings may hold {port}, {cwd}, {workspace}
}

func (d *debugSpec) validate() error {
	if len(d.FileRun) == 0 && len(d.ProjectRun) == 0 {
		return fmt.Errorf("debug: fileRun or projectRun required")
	}
	for e, cmd := range d.FileRun {
		if len(e) < 2 || e[0] != '.' {
			return fmt.Errorf("invalid debug.fileRun key %q", e)
		}
		if !strings.Contains(cmd, "{port}") {
			return fmt.Errorf("debug.fileRun[%q] must contain {port}", e)
		}
	}
	for i, pr := range d.ProjectRun {
		if pr.Marker == "" || !strings.Contains(pr.Command, "{port}") {
			return fmt.Errorf("debug.projectRun[%d] needs a marker and a command containing {port}", i)
		}
	}
	switch d.Request {
	case "", "attach", "launch":
	default:
		return fmt.Errorf("debug.request must be attach or launch")
	}
	return nil
}

type langSpec struct {
	ID             string            `json:"id"`
	DefaultVersion string            `json:"defaultVersion"`
	Versions       []versionSpec     `json:"versions"`
	VersionFiles   []versionFile     `json:"versionFiles"`
	ToolVersions   map[string]string `json:"toolVersions"`
	DefaultMemMB   int               `json:"defaultMemMB"`
	Extensions     []string          `json:"extensions"`
	CodeMirror     *string           `json:"codemirror"`
	VersionCmd     string            `json:"versionCmd"`
	Env            map[string]string `json:"env"`
	FileRun        map[string]string `json:"fileRun"`
	Format         map[string]string `json:"format"`
	Debug          *debugSpec        `json:"debug"`
	ProjectRun     []projectRun      `json:"projectRun"`
	Shell          string            `json:"shell"`
	Test           *langTest         `json:"test"`
}

type Manifest struct {
	Schema       int           `json:"schema"`
	ID           string        `json:"id"`
	Type         string        `json:"type"`
	Version      string        `json:"version"`
	Name         string        `json:"name"`
	Icon         string        `json:"icon"`
	Description  i18n          `json:"description"`
	Homepage     string        `json:"homepage"`
	License      string        `json:"license"`
	ToolLicenses []toolLicense `json:"toolLicenses"`
	Tags         []string      `json:"tags"`
	Bundles      []string      `json:"bundles"`
	Tiobe        *int          `json:"tiobe"`
	Compat       struct {
		Core string `json:"core"`
	} `json:"compat"`
	Permissions []string  `json:"permissions"`
	Language    *langSpec `json:"language"`
}

// parseManifest decodes and validates a manifest (schema 1).
func parseManifest(b []byte) (*Manifest, error) {
	var m Manifest
	if err := json.Unmarshal(b, &m); err != nil {
		return nil, fmt.Errorf("manifest: %w", err)
	}
	if err := m.validate(); err != nil {
		return nil, fmt.Errorf("manifest %q: %w", m.ID, err)
	}
	return &m, nil
}

func (m *Manifest) validate() error {
	if m.Schema != 1 {
		return fmt.Errorf("unsupported schema %d", m.Schema)
	}
	if !pluginIDRe.MatchString(m.ID) {
		return fmt.Errorf("invalid id")
	}
	switch m.Type {
	case "language", "theme", "template", "ui":
	default:
		return fmt.Errorf("unknown type %q", m.Type)
	}
	if !strings.HasPrefix(m.ID, m.typePrefix()) {
		return fmt.Errorf("id must start with %q", m.typePrefix())
	}
	if _, ok := parseSemver(m.Version); !ok {
		return fmt.Errorf("invalid plugin version %q", m.Version)
	}
	if strings.TrimSpace(m.Name) == "" {
		return fmt.Errorf("name required")
	}
	if c := m.Compat.Core; c != "" {
		if _, err := semverSatisfies("1.0.0", c); err != nil {
			return fmt.Errorf("compat.core: %w", err)
		}
	}
	if m.Type != "language" {
		return nil
	}
	l := m.Language
	if l == nil {
		return fmt.Errorf("language section required")
	}
	return l.validate()
}

func (m *Manifest) typePrefix() string {
	if m.Type == "language" {
		return "lang-"
	}
	return m.Type + "-"
}

func (l *langSpec) validate() error {
	if !langIDRe.MatchString(l.ID) || l.ID == "core" {
		return fmt.Errorf("invalid language id %q", l.ID)
	}
	if len(l.Versions) == 0 {
		return fmt.Errorf("language.versions is empty")
	}
	seen := map[string]bool{}
	for _, v := range l.Versions {
		if !versionStrRe.MatchString(v.Version) {
			return fmt.Errorf("invalid version %q", v.Version)
		}
		if seen[v.Version] {
			return fmt.Errorf("duplicate version %q", v.Version)
		}
		seen[v.Version] = true
	}
	if !seen[l.DefaultVersion] {
		return fmt.Errorf("defaultVersion %q is not in versions", l.DefaultVersion)
	}
	for i := range l.VersionFiles {
		f := &l.VersionFiles[i]
		if f.File == "" || filepath.IsAbs(f.File) || strings.Contains(f.File, "..") {
			return fmt.Errorf("invalid versionFiles[%d].file %q", i, f.File)
		}
		if f.Regex != "" {
			re, err := regexp.Compile("(?m)" + f.Regex)
			if err != nil {
				return fmt.Errorf("versionFiles[%d].regex: %w", i, err)
			}
			f.re = re
		}
	}
	for _, e := range l.Extensions {
		if len(e) < 2 || e[0] != '.' || strings.ContainsAny(e, "/ ") {
			return fmt.Errorf("invalid extension %q", e)
		}
	}
	for e := range l.FileRun {
		if len(e) < 2 || e[0] != '.' {
			return fmt.Errorf("invalid fileRun key %q", e)
		}
	}
	for e, cmd := range l.Format {
		if len(e) < 2 || e[0] != '.' {
			return fmt.Errorf("invalid format key %q", e)
		}
		if !strings.Contains(cmd, "{files}") {
			return fmt.Errorf("format[%q] must contain {files}", e)
		}
	}
	if l.Debug != nil {
		if err := l.Debug.validate(); err != nil {
			return err
		}
	}
	if l.DefaultMemMB < 0 {
		return fmt.Errorf("defaultMemMB must be >= 0")
	}
	return nil
}

// loadManifestFile reads and validates dir/manifest.json.
func loadManifestFile(path string) (*Manifest, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(b) > 1<<20 {
		return nil, fmt.Errorf("manifest too large")
	}
	return parseManifest(b)
}

func (l *langSpec) hasVersion(v string) bool {
	for _, s := range l.Versions {
		if s.Version == v {
			return true
		}
	}
	return false
}

func (l *langSpec) versionList() []string {
	out := make([]string, len(l.Versions))
	for i, v := range l.Versions {
		out[i] = v.Version
	}
	return out
}
