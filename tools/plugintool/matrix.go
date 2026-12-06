package main

import (
	"fmt"
	"sort"
	"strings"
)

// PlanEntry is a fingerprint plus the reuse decision taken by the release workflow.
type PlanEntry struct {
	ImageFP
	Reuse          bool   `json:"reuse"`
	ExistingDigest string `json:"existingDigest,omitempty"`
	BuiltIn        string `json:"builtIn,omitempty"`
}

// MatrixEntry is one GitHub Actions matrix job: one image on one platform.
type MatrixEntry struct {
	Name        string `json:"name"`
	Artifact    string `json:"artifact"`
	Kind        string `json:"kind"`
	Plugin      string `json:"plugin"`
	Lang        string `json:"lang"`
	Version     string `json:"version"`
	Default     bool   `json:"default"`
	Repo        string `json:"repo"`
	Context     string `json:"context"`
	Dockerfile  string `json:"dockerfile"`
	BuildArgs   string `json:"buildArgs"`
	Platform    string `json:"platform"`
	Arch        string `json:"arch"`
	Runner      string `json:"runner"`
	Labels      string `json:"labels"`
	Fingerprint string `json:"fingerprint"`
	Tag         string `json:"tag"`
	TestCommand string `json:"testCommand"`
	TestFile    string `json:"testFile"`
	VersionCmd  string `json:"versionCmd"`
	Shell       string `json:"shell"`
	Env         string `json:"env"`
	MemMB       int    `json:"memMB"`
}

// MatrixOptions controls Matrix.
type MatrixOptions struct {
	Platforms   []string
	DefaultOnly bool
	Core        bool            // include the core image
	Only        map[string]bool // restrict to these image names (nil = all)
	Plan        []PlanEntry     // when set, only images with Reuse == false are emitted
	Release     string
	Source      string
	Revision    string
}

const maxMatrix = 250 // GitHub limit is 256 jobs per matrix

func labelsFor(s ImageSpec, o MatrixOptions, fp string) string {
	var l []string
	if s.Kind == "language" && s.Manifest != nil {
		l = append(l, "alllang.plugin="+s.Plugin, "alllang.plugin.version="+s.Manifest.Version,
			"alllang.lang="+s.Lang, "alllang.version="+s.Version,
			"org.opencontainers.image.title=alllang-"+s.Lang)
	} else {
		l = append(l, "org.opencontainers.image.title=alllang-core")
	}
	if fp != "" {
		l = append(l, "alllang.fingerprint="+fp)
	}
	if o.Release != "" {
		l = append(l, "alllang.release="+o.Release, "org.opencontainers.image.version="+strings.TrimPrefix(o.Release, "v"))
	}
	if o.Source != "" {
		l = append(l, "org.opencontainers.image.source="+o.Source)
	}
	if o.Revision != "" {
		l = append(l, "org.opencontainers.image.revision="+o.Revision)
	}
	l = append(l, "org.opencontainers.image.licenses=MIT")
	return strings.Join(l, "\n")
}

// Matrix expands images into per-platform jobs.
func Matrix(specs []ImageSpec, o MatrixOptions) ([]MatrixEntry, error) {
	plan := map[string]PlanEntry{}
	for _, p := range o.Plan {
		plan[p.Name] = p
	}
	var out []MatrixEntry
	for _, s := range specs {
		if s.Kind == "core" && !o.Core {
			continue
		}
		if s.Kind == "language" && o.DefaultOnly && !s.Default {
			continue
		}
		if o.Only != nil && !o.Only[s.Name] {
			continue
		}
		fp, tag := "", ""
		if o.Plan != nil {
			p, ok := plan[s.Name]
			if !ok {
				return nil, fmt.Errorf("image %s missing from plan", s.Name)
			}
			if p.Reuse {
				continue
			}
			fp, tag = p.Fingerprint, p.Tag
		}
		for _, platform := range o.Platforms {
			runner, arch := runnerFor(platform)
			e := MatrixEntry{
				Name: s.Name, Artifact: s.Name + "-" + arch, Kind: s.Kind, Plugin: s.Plugin, Lang: s.Lang,
				Version: s.Version, Default: s.Default, Repo: s.Repo, Context: s.Context, Dockerfile: s.Dockerfile,
				BuildArgs: s.BuildArgLines(), Platform: platform, Arch: arch, Runner: runner,
				Labels: labelsFor(s, o, fp), Fingerprint: fp, Tag: tag,
			}
			if s.Manifest != nil && s.Manifest.Language != nil {
				l := s.Manifest.Language
				e.TestCommand, e.TestFile, e.VersionCmd, e.Shell, e.MemMB = l.Test.Command, l.Test.File, l.VersionCmd, l.Shell, l.DefaultMemMB
				keys := make([]string, 0, len(l.Env))
				for k := range l.Env {
					keys = append(keys, k)
				}
				sort.Strings(keys)
				var b []string
				for _, k := range keys {
					b = append(b, k+"="+l.Env[k])
				}
				e.Env = strings.Join(b, "\n")
			}
			out = append(out, e)
		}
	}
	if len(out) > maxMatrix {
		return nil, fmt.Errorf("matrix has %d jobs, GitHub allows at most 256", len(out))
	}
	return out, nil
}

// Affected tells which images a set of changed files impacts (for pull request CI).
func Affected(changed []string, ms []*Manifest, pluginsPrefix string) (core, all bool, plugins map[string]bool) {
	plugins = map[string]bool{}
	known := map[string]bool{}
	for _, m := range ms {
		known[m.ID] = true
	}
	for _, f := range changed {
		f = strings.TrimPrefix(strings.TrimSpace(f), "./")
		switch {
		case f == "":
		case f == ".github/scripts/smoke.sh":
			all = true
		case strings.HasPrefix(f, pluginsPrefix+"/"):
			rest := strings.TrimPrefix(f, pluginsPrefix+"/")
			if id, _, ok := strings.Cut(rest, "/"); ok && known[id] {
				plugins[id] = true
			}
		case strings.HasPrefix(f, "server/"), strings.HasPrefix(f, "frontend/"),
			f == "Dockerfile", f == ".dockerignore":
			core = true
		}
	}
	return
}
