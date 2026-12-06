package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

func pluginKey(id string) string { return "p:" + id }

// startInstall launches (or joins) the job installing the given versions of a plugin
// (nil = default version; update=true = move to the latest plugin version and rebuild installed versions).
func (pm *pluginMgr) startInstall(id string, versions []string, update bool) (*Job, error) {
	if !pluginIDRe.MatchString(id) {
		return nil, badReq("invalid plugin id")
	}
	if !dockerAvailable() {
		return nil, errNoDocker
	}
	src, ver, err := pm.pickSource(id)
	if err != nil {
		return nil, err
	}
	ps := pm.st.get(id)
	if update && ps == nil {
		return nil, &httpErr{409, "plugin not installed"}
	}
	typ := ""
	if b := pm.scanBundled(false)[id]; b != nil {
		typ = b.m.Type
	} else if e := pm.reg.entry(id); e != nil {
		typ = e.Type
	}
	if typ != "language" {
		return nil, badReq("only language plugins can be installed")
	}
	a := pm.a
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if jid, ok := rt.building[pluginKey(id)]; ok {
		return rt.jobs[jid], nil
	}
	rt.jobSeq++
	j := newJob(fmt.Sprintf("j%d", rt.jobSeq), id)
	rt.jobs[j.ID] = j
	rt.building[pluginKey(id)] = j.ID
	go func() {
		ok := false
		keys := []string{}
		defer func() {
			rt.mu.Lock()
			delete(rt.building, pluginKey(id))
			for _, k := range keys {
				delete(rt.building, k)
			}
			rt.mu.Unlock()
			j.finish(ok)
		}()
		pm.sem <- struct{}{}
		defer func() { <-pm.sem }()
		err := pm.runInstall(j, id, src, ver, versions, update, func(lang string, vs []string) {
			rt.mu.Lock()
			for _, v := range vs {
				k := lvKey(lang, v)
				rt.building[k] = j.ID
				keys = append(keys, k)
			}
			rt.mu.Unlock()
		})
		if err != nil {
			fmt.Fprintf(j, "\nERROR: %v\n", err)
			return
		}
		ok = true
		fmt.Fprintf(j, "\nOK: %s installed\n", id)
	}()
	return j, nil
}

func (pm *pluginMgr) runInstall(j *Job, id, src, ver string, requested []string, update bool, mark func(string, []string)) error {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Minute)
	defer cancel()
	a := pm.a
	old := pm.st.get(id)

	if update && old != nil {
		if c, ok := semverCompare(ver, old.Version); ok && c <= 0 {
			fmt.Fprintf(j, "%s is already up to date (%s)\n", id, old.Version)
			return nil
		}
	}
	m, dir, err := pm.materialize(ctx, j, id, src, ver)
	if err != nil {
		return err
	}
	if m.Type != "language" || m.Language == nil {
		return errors.New("not a language plugin")
	}
	spec := m.Language

	// which versions
	var vers []string
	switch {
	case len(requested) > 0:
		for _, r := range requested {
			v, ok := normalizeVersion(r, spec.versionList())
			if !ok {
				return fmt.Errorf("%s has no version %q", id, r)
			}
			vers = append(vers, v)
		}
	case update && old != nil:
		for _, s := range spec.Versions {
			if a.imageInstalled(spec.ID, s.Version) || old.Versions[s.Version] != nil {
				vers = append(vers, s.Version)
			}
		}
		if len(vers) == 0 {
			vers = []string{spec.DefaultVersion}
		}
	default:
		vers = []string{spec.DefaultVersion}
	}
	vers = uniqStrings(vers)
	mark(spec.ID, vers)

	var failed []string
	var done []string
	for _, v := range vers {
		if err := pm.installVersion(ctx, j, m, dir, src, v, update); err != nil {
			fmt.Fprintf(j, "\nERROR (%s %s): %v\n", spec.ID, v, err)
			failed = append(failed, v)
			continue
		}
		done = append(done, v)
	}
	if len(done) > 0 {
		err := pm.st.update(id, func(p *pluginState) {
			p.Version, p.Source = m.Version, src
			for _, v := range done {
				if p.Versions[v] == nil {
					p.Versions[v] = &versionState{}
				}
			}
			if p.DefaultVersion == "" || !spec.hasVersion(p.DefaultVersion) {
				p.DefaultVersion = defaultVersion(spec, "", func(v string) bool {
					for _, d := range done {
						if d == v {
							return true
						}
					}
					return a.imageInstalled(spec.ID, v)
				})
			}
		})
		if err != nil {
			return err
		}
		pm.invalidateLangs()
		if src == "registry" && old != nil && old.Source == "registry" && old.Version != m.Version {
			os.RemoveAll(pm.downloadedDir(id, old.Version))
		}
		a.refreshDocker(true)
	}
	if len(failed) > 0 {
		return fmt.Errorf("failed versions: %s", strings.Join(failed, ", "))
	}
	return nil
}

func uniqStrings(in []string) []string {
	seen := map[string]bool{}
	out := in[:0:0]
	for _, s := range in {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

// materialize returns the manifest and the directory with the plugin files. For the registry source the
// manifest is downloaded and verified; the archive is only fetched when a local build needs it (see buildDir).
func (pm *pluginMgr) materialize(ctx context.Context, j io.Writer, id, src, ver string) (*Manifest, string, error) {
	if src == "bundled" {
		b := pm.scanBundled(false)[id]
		if b == nil {
			return nil, "", errors.New("bundled plugin vanished")
		}
		return b.m, b.dir, nil
	}
	e := pm.reg.entry(id)
	if e == nil || e.Version != ver {
		return nil, "", errors.New("registry entry changed, retry")
	}
	dir := pm.downloadedDir(id, ver)
	mp := filepath.Join(dir, "manifest.json")
	if m, err := loadManifestFile(mp); err == nil && m.Version == ver {
		return m, dir, nil
	}
	fmt.Fprintf(j, "Downloading manifest %s %s\n", id, ver)
	b, err := pm.reg.download(ctx, e.Manifest, e.ManifestSha256, maxManifestBytes, pm.reg.client)
	if err != nil {
		return nil, "", err
	}
	m, err := parseManifest(b)
	if err != nil {
		return nil, "", err
	}
	if m.ID != id || m.Version != ver {
		return nil, "", errors.New("manifest does not match the index entry")
	}
	if !coreCompatible(version, m.Compat.Core) {
		return nil, "", &httpErr{409, fmt.Sprintf("plugin %s requires core %s (running %s)", id, m.Compat.Core, version)}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, "", err
	}
	if err := writeFileAtomic(mp, b, 0o644); err != nil {
		return nil, "", err
	}
	return m, dir, nil
}

// buildDir returns a directory with the Dockerfile for a local build (downloads the archive if needed).
func (pm *pluginMgr) buildDir(ctx context.Context, j io.Writer, m *Manifest, dir, src string) (string, error) {
	if src == "bundled" {
		return dir, nil
	}
	srcDir := filepath.Join(dir, "src")
	if _, err := os.Stat(filepath.Join(srcDir, "Dockerfile")); err == nil {
		return srcDir, nil
	}
	e := pm.reg.entry(m.ID)
	if e == nil || e.Version != m.Version || e.Archive == "" {
		return "", errors.New("no archive available for local build")
	}
	fmt.Fprintf(j, "Downloading archive %s\n", e.Archive)
	b, err := pm.reg.download(ctx, e.Archive, e.ArchiveSha256, maxArchiveBytes, &httpClientLong)
	if err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp(dir, "x-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tmp)
	if err := extractTarGz(b, tmp, 256<<20); err != nil {
		return "", err
	}
	root, err := findPluginRoot(tmp)
	if err != nil {
		return "", err
	}
	os.RemoveAll(srcDir)
	if err := os.Rename(root, srcDir); err != nil {
		return "", err
	}
	return srcDir, nil
}

func (pm *pluginMgr) installVersion(ctx context.Context, j io.Writer, m *Manifest, dir, src, v string, update bool) error {
	a := pm.a
	spec := m.Language
	if !update && a.imageInstalled(spec.ID, v) {
		fmt.Fprintf(j, "%s %s already installed\n", spec.ID, v)
		return nil
	}
	if update {
		a.killLang(spec.ID, v)
		a.stopSidecar(spec.ID, v)
	}
	var vs versionSpec
	for _, s := range spec.Versions {
		if s.Version == v {
			vs = s
		}
	}
	img := imgName(spec.ID, v)
	// 1. prebuilt image from the registry, by digest of the current platform
	if !a.Cfg.PreferBuild {
		if e := pm.reg.entry(m.ID); e != nil && e.Version == m.Version {
			if im, ok := e.Images[v]; ok && im.Platforms[platformKey()] != "" {
				fmt.Fprintf(j, "Pulling %s (%s, %s)\n", im.Ref, platformKey(), short(im.Platforms[platformKey()]))
				err := pullAndTag(ctx, j, im.Ref, im.Platforms[platformKey()], img)
				if err == nil {
					fmt.Fprintf(j, "OK: %s pulled\n", img)
					return nil
				}
				fmt.Fprintf(j, "Pull failed (%v), falling back to a local build\n", err)
			}
		}
	}
	// 2. local build
	bd, err := pm.buildDir(ctx, j, m, dir, src)
	if err != nil {
		return err
	}
	if _, err := os.Stat(filepath.Join(bd, "Dockerfile")); err != nil {
		return fmt.Errorf("no Dockerfile in plugin %s", m.ID)
	}
	args := []string{"build", "--progress=plain", "-t", img,
		"--label", "alllang.plugin=" + m.ID, "--label", "alllang.plugin.version=" + m.Version,
		"--label", "alllang.lang=" + spec.ID, "--label", "alllang.version=" + v}
	keys := make([]string, 0, len(vs.BuildArgs))
	for k := range vs.BuildArgs {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		args = append(args, "--build-arg", k+"="+vs.BuildArgs[k])
	}
	args = append(args, bd)
	fmt.Fprintf(j, "$ docker %s\n", strings.Join(args, " "))
	if err := runStreaming(45*time.Minute, j, "docker", args...); err != nil {
		return fmt.Errorf("build: %w", err)
	}
	fmt.Fprintf(j, "OK: %s built\n", img)
	return nil
}

func short(d string) string {
	d = strings.TrimPrefix(d, "sha256:")
	if len(d) > 12 {
		return d[:12]
	}
	return d
}

// uninstall removes a plugin: stops its sidecars and sessions, optionally removes its images, drops its state.
func (pm *pluginMgr) uninstall(id string, removeImages bool) error {
	ps := pm.st.get(id)
	if ps == nil {
		return &httpErr{404, "plugin not installed"}
	}
	a := pm.a
	rt := a.runtime()
	rt.mu.Lock()
	_, busy := rt.building[pluginKey(id)]
	rt.mu.Unlock()
	if busy {
		return &httpErr{409, "install in progress"}
	}
	m, _ := pm.manifestOf(id, ps)
	if m != nil && m.Language != nil {
		spec := m.Language
		for _, s := range spec.Versions {
			a.killLang(spec.ID, s.Version)
			if err := a.stopSidecar(spec.ID, s.Version); err != nil && !errors.Is(err, errNoDocker) {
				return err
			}
			if removeImages {
				if err := a.rmi(spec.ID, s.Version); err != nil && !errors.Is(err, errNoDocker) {
					return err
				}
			}
		}
	}
	if err := pm.st.remove(id); err != nil {
		return err
	}
	os.RemoveAll(filepath.Join(pm.a.Cfg.StateDir, "plugins", id))
	pm.invalidateLangs()
	a.refreshDocker(true)
	return nil
}
