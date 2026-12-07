package main

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Issue is one validation finding.
type Issue struct {
	File string
	Msg  string
	Warn bool
}

func (i Issue) String() string {
	lvl := "error"
	if i.Warn {
		lvl = "warning"
	}
	return fmt.Sprintf("%s: %s: %s", lvl, i.File, i.Msg)
}

// Validate checks every manifest of pluginsDir plus cross-plugin constraints.
func Validate(pluginsDir string) (ms []*Manifest, issues []Issue) {
	ms, issues = LoadAll(pluginsDir)
	ids := map[string]string{}
	langs := map[string]string{}
	names := map[string]string{}
	runExt := map[string]string{}
	exts := map[string]string{}
	for _, m := range ms {
		mf := filepath.Join(m.Dir, "manifest.json")
		add := func(msg string, a ...any) { issues = append(issues, Issue{File: mf, Msg: fmt.Sprintf(msg, a...)}) }
		warn := func(msg string, a ...any) {
			issues = append(issues, Issue{File: mf, Msg: fmt.Sprintf(msg, a...), Warn: true})
		}
		if m.Schema != 1 {
			add("schema must be 1, got %d", m.Schema)
		}
		if !reID.MatchString(m.ID) {
			add("id %q does not match %s", m.ID, reID)
		}
		if filepath.Base(m.Dir) != m.ID {
			add("directory name %q must equal id %q", filepath.Base(m.Dir), m.ID)
		}
		if prev, ok := ids[m.ID]; ok {
			add("duplicate plugin id %q (also in %s)", m.ID, prev)
		}
		ids[m.ID] = m.Dir
		if !knownTypes[m.Type] {
			add("unknown type %q", m.Type)
		} else if p := idPrefix[m.Type]; !strings.HasPrefix(m.ID, p) {
			add("id %q must start with %q (prefix = type)", m.ID, p)
		}
		if !reSemver.MatchString(m.Version) {
			add("version %q is not x.y.z", m.Version)
		}
		if strings.TrimSpace(m.Name) == "" {
			add("name is empty")
		}
		for _, l := range []string{"en", "fr"} {
			if strings.TrimSpace(m.Description[l]) == "" {
				add("description.%s is missing", l)
			}
		}
		if strings.TrimSpace(m.License) == "" {
			add("license is empty")
		}
		if m.Tiobe != nil && (*m.Tiobe < 1 || *m.Tiobe > 100) {
			add("tiobe must be null or a rank between 1 and 100")
		}
		if c, ok := m.Compat["core"]; !ok || !reCompat.MatchString(c) {
			add("compat.core must be a version constraint such as \">=1.0.0\"")
		}
		for _, b := range m.Bundles {
			if !knownBundles[b] {
				add("unknown bundle %q", b)
			}
		}
		for _, p := range m.Permissions {
			if !knownPerms[p] {
				add("unknown permission %q", p)
			}
		}
		for i, tl := range m.ToolLicenses {
			if tl.Name == "" || tl.License == "" {
				add("toolLicenses[%d] needs name and license", i)
			}
		}
		if m.Type != "language" {
			continue
		}
		l := m.Language
		if l == nil {
			add("type language requires a \"language\" object")
			continue
		}
		if !reLangID.MatchString(l.ID) {
			add("language.id %q does not match %s", l.ID, reLangID)
		}
		if prev, ok := langs[l.ID]; ok {
			add("duplicate language %q (also provided by %s)", l.ID, prev)
		}
		langs[l.ID] = m.ID
		if strings.TrimSpace(l.VersionCmd) == "" {
			add("language.versionCmd is empty")
		}
		if l.Shell == "" {
			add("language.shell is empty")
		}
		if l.DefaultMemMB <= 0 {
			add("language.defaultMemMB must be > 0")
		}
		if len(l.Versions) == 0 {
			add("language.versions is empty")
		}
		seenV := map[string]bool{}
		for _, v := range l.Versions {
			if !reVersion.MatchString(v.Version) {
				add("version %q does not match %s", v.Version, reVersion)
			}
			if seenV[v.Version] {
				add("duplicate version %q", v.Version)
			}
			seenV[v.Version] = true
			if v.Label == "" {
				add("version %q has no label", v.Version)
			}
			for k := range v.BuildArgs {
				if !reArgKey.MatchString(k) {
					add("version %q: invalid build arg name %q", v.Version, k)
				}
			}
			name := l.ID + "-" + v.Version
			if prev, ok := names[name]; ok {
				add("image name %q collides with %s", name, prev)
			}
			names[name] = m.ID
		}
		if l.VersionByName(l.DefaultVersion) == nil {
			add("defaultVersion %q is not listed in versions", l.DefaultVersion)
		}
		for i, vf := range l.VersionFiles {
			if vf.File == "" {
				add("versionFiles[%d].file is empty", i)
			}
			if vf.Regex != "" {
				if _, err := regexp.Compile(vf.Regex); err != nil {
					add("versionFiles[%d].regex: %v", i, err)
				}
			}
		}
		if len(l.Extensions) == 0 {
			add("language.extensions is empty")
		}
		own := map[string]bool{}
		for _, e := range l.Extensions {
			if !strings.HasPrefix(e, ".") || len(e) < 2 || e != strings.ToLower(e) || strings.ContainsAny(e, "/ *") {
				add("extension %q must look like \".ext\" (lowercase)", e)
				continue
			}
			if own[e] {
				add("duplicate extension %q", e)
			}
			own[e] = true
			if prev, ok := exts[e]; ok && prev != m.ID {
				warn("extension %q is also claimed by %s", e, prev)
			}
			exts[e] = m.ID
		}
		for e, cmd := range l.FileRun {
			if !own[e] {
				add("fileRun key %q is not in extensions", e)
			}
			if strings.TrimSpace(cmd) == "" {
				add("fileRun[%q] is empty", e)
			}
			if prev, ok := runExt[e]; ok && prev != m.ID {
				warn("fileRun %q is defined by both %s and %s (the core decides)", e, prev, m.ID)
			}
			runExt[e] = m.ID
		}
		for e, cmd := range l.Format {
			if !own[e] {
				add("format key %q is not in extensions", e)
			}
			if !strings.Contains(cmd, "{files}") {
				add("format[%q] must contain {files}", e)
			}
		}
		for i, pr := range l.ProjectRun {
			if pr.Marker == "" || pr.Command == "" {
				add("projectRun[%d] needs marker and command", i)
			}
		}
		if d := l.Debug; d != nil {
			if len(d.FileRun) == 0 && len(d.ProjectRun) == 0 {
				add("debug needs fileRun or projectRun")
			}
			for e, cmd := range d.FileRun {
				if !own[e] {
					add("debug.fileRun key %q is not in extensions", e)
				}
				if !strings.Contains(cmd, "{port}") {
					add("debug.fileRun[%q] must contain {port}", e)
				}
			}
			for i, pr := range d.ProjectRun {
				if pr.Marker == "" || !strings.Contains(pr.Command, "{port}") {
					add("debug.projectRun[%d] needs a marker and a command containing {port}", i)
				}
			}
			if d.Request != "" && d.Request != "attach" && d.Request != "launch" {
				add("debug.request must be attach or launch")
			}
		}
		// files
		for _, f := range []string{"Dockerfile", "README.md", "test/expected.txt"} {
			if _, err := os.Stat(filepath.Join(m.Dir, f)); err != nil {
				add("missing file %s", f)
			}
		}
		if l.Test.File == "" || l.Test.Command == "" {
			add("language.test.file and language.test.command are required")
		} else {
			if !strings.HasPrefix(l.Test.File, "test/") {
				add("test.file %q must be under test/", l.Test.File)
			}
			if _, err := os.Stat(filepath.Join(m.Dir, filepath.FromSlash(l.Test.File))); err != nil {
				add("missing test file %s", l.Test.File)
			}
			if !own[strings.ToLower(filepath.Ext(l.Test.File))] {
				warn("test file extension is not listed in extensions")
			}
		}
		issues = append(issues, checkDockerfile(m)...)
	}
	sort.SliceStable(issues, func(i, j int) bool { return issues[i].File < issues[j].File })
	return ms, issues
}

// checkDockerfile verifies that the Dockerfile parses for every version and that ARG VERSION
// has the default version as default value (docs/PLUGINS.md section 2).
func checkDockerfile(m *Manifest) []Issue {
	var out []Issue
	df := filepath.Join(m.Dir, "Dockerfile")
	b, err := os.ReadFile(df)
	if err != nil {
		return nil
	}
	for _, v := range m.Language.Versions {
		froms, err := ParseFroms(string(b), v.BuildArgs, "linux/amd64")
		if err != nil {
			out = append(out, Issue{File: df, Msg: fmt.Sprintf("version %s: %v", v.Version, err)})
			continue
		}
		if len(froms) == 0 {
			out = append(out, Issue{File: df, Msg: "no external FROM image"})
		}
	}
	if def := m.Language.VersionByName(m.Language.DefaultVersion); def != nil {
		got, ok := dockerfileArgDefault(string(b), "VERSION")
		if !ok {
			// ARG declared inside the stage (fixed base image) is fine too.
			if mm := stageArgVersionRe.FindSubmatch(b); mm != nil {
				got, ok = strings.Trim(string(mm[1]), `"'`), true
			}
		}
		if !ok {
			out = append(out, Issue{File: df, Msg: "no `ARG VERSION=<defaultVersion>` declared", Warn: true})
		} else if got != m.Language.DefaultVersion {
			out = append(out, Issue{File: df, Msg: fmt.Sprintf("ARG VERSION default %q differs from defaultVersion %q", got, m.Language.DefaultVersion), Warn: true})
		}
	}
	return out
}

// Report prints issues (GitHub annotations when running in Actions) and returns the error count.
func Report(issues []Issue, w *os.File) int {
	gha := os.Getenv("GITHUB_ACTIONS") == "true"
	n := 0
	for _, i := range issues {
		if !i.Warn {
			n++
		}
		if gha {
			lvl := "error"
			if i.Warn {
				lvl = "warning"
			}
			fmt.Fprintf(w, "::%s file=%s::%s\n", lvl, filepath.ToSlash(i.File), strings.ReplaceAll(i.Msg, "\n", " "))
		} else {
			fmt.Fprintln(w, i)
		}
	}
	return n
}

var stageArgVersionRe = regexp.MustCompile(`(?m)^\s*ARG\s+VERSION=(\S+)`)
