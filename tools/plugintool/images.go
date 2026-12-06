package main

import (
	"fmt"
	"path/filepath"
	"sort"
	"strings"
)

const defaultRegistry = "ghcr.io/erwansturzenegger"

// ImageSpec describes one image of the release: the core, or one (language, version).
type ImageSpec struct {
	Name       string            `json:"name"` // "core" or "<lang>-<version>"
	Kind       string            `json:"kind"` // core | language
	Plugin     string            `json:"plugin,omitempty"`
	Lang       string            `json:"lang,omitempty"`
	Version    string            `json:"version,omitempty"`
	Default    bool              `json:"default"`
	Repo       string            `json:"repo"`       // ghcr.io/<owner>/alllang-<lang>
	Context    string            `json:"context"`    // build context, relative to the repository root
	Dockerfile string            `json:"dockerfile"` // relative to the repository root
	BuildArgs  map[string]string `json:"buildArgs,omitempty"`
	Manifest   *Manifest         `json:"-"`
}

// Images lists the core and every language version, core first.
func Images(root, pluginsDir, registry string, ms []*Manifest) []ImageSpec {
	out := []ImageSpec{{
		Name: "core", Kind: "core", Repo: registry + "/alllang-core", Context: ".", Dockerfile: "Dockerfile", Default: true,
	}}
	for _, m := range ms {
		if m.Type != "language" || m.Language == nil {
			continue
		}
		rel, err := filepath.Rel(root, m.Dir)
		if err != nil {
			rel = m.Dir
		}
		rel = filepath.ToSlash(rel)
		for _, v := range m.Language.Versions {
			out = append(out, ImageSpec{
				Name: m.Language.ID + "-" + v.Version, Kind: "language", Plugin: m.ID, Lang: m.Language.ID,
				Version: v.Version, Default: v.Version == m.Language.DefaultVersion,
				Repo:    registry + "/alllang-" + m.Language.ID,
				Context: rel, Dockerfile: rel + "/Dockerfile", BuildArgs: v.BuildArgs, Manifest: m,
			})
		}
	}
	return out
}

// Ref returns the full reference for a tag.
func (s ImageSpec) Ref(tag string) string { return s.Repo + ":" + tag }

// BuildArgLines renders build args as KEY=VALUE lines sorted by key.
func (s ImageSpec) BuildArgLines() string {
	keys := make([]string, 0, len(s.BuildArgs))
	for k := range s.BuildArgs {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var b strings.Builder
	for _, k := range keys {
		fmt.Fprintf(&b, "%s=%s\n", k, s.BuildArgs[k])
	}
	return strings.TrimRight(b.String(), "\n")
}

func parsePlatforms(s string) ([]string, error) {
	var out []string
	for _, p := range strings.Split(s, ",") {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if parts := strings.Split(p, "/"); len(parts) < 2 {
			return nil, fmt.Errorf("invalid platform %q", p)
		}
		out = append(out, p)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("no platform given")
	}
	return out, nil
}

func runnerFor(platform string) (runner, arch string) {
	_, arch, _ = splitPlatform(platform)
	if arch == "arm64" {
		return "ubuntu-24.04-arm", arch
	}
	return "ubuntu-24.04", arch
}
