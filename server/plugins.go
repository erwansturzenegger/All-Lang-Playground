package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

// version is injected at build time: -ldflags "-X main.version=1.0.0". "dev" is compatible with every plugin.
var version = "dev"

// registryPubKey is the public key of the official registry, injected by release builds:
// -ldflags "-X main.registryPubKey=<base64>". The index must then carry a valid signature.
// PG_REGISTRY_PUBKEY overrides it; PG_REGISTRY_PUBKEY=none disables the check.
var registryPubKey = ""

type bundledPlugin struct {
	m   *Manifest
	dir string
}

// pluginMgr: bundled manifests, registry client, persisted state and install jobs.
type pluginMgr struct {
	a   *App
	st  *stateStore
	reg *registry

	mu        sync.Mutex
	bundled   map[string]*bundledPlugin
	scanAt    time.Time
	scanSig   string
	langCache map[string]*catalogLang
	lastTry   time.Time

	sem chan struct{} // limits concurrent installs
}

func (a *App) plugins() *pluginMgr {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.pm == nil {
		a.pm = &pluginMgr{a: a, st: newStateStore(a.Cfg.StateDir),
			reg:       newRegistry(a.Cfg.PluginRegistry, a.Cfg.RegistryPubKey, filepath.Join(a.Cfg.StateDir, "registry")),
			langCache: map[string]*catalogLang{}, sem: make(chan struct{}, 2)}
		if a.pm.reg.keyErr != nil {
			log.Printf("WARN: %v", a.pm.reg.keyErr)
		}
	}
	return a.pm
}

// refreshRegistryAsync fetches the index in the background (never blocks startup, offline-safe).
func (pm *pluginMgr) refreshRegistryAsync() {
	if !pm.reg.enabled() {
		return
	}
	pm.mu.Lock()
	pm.lastTry = time.Now()
	pm.mu.Unlock()
	go func() {
		if err := pm.reg.refresh(context.Background()); err != nil {
			log.Printf("registry: %v (using cache/bundled plugins)", err)
		}
	}()
}

// ---- bundled manifests ----

func (pm *pluginMgr) scanBundled(force bool) map[string]*bundledPlugin {
	pm.mu.Lock()
	defer pm.mu.Unlock()
	if !force && pm.bundled != nil && time.Since(pm.scanAt) < 10*time.Second {
		return pm.bundled
	}
	out := map[string]*bundledPlugin{}
	var sig strings.Builder
	ents, _ := os.ReadDir(pm.a.Cfg.PluginsDir)
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		dir := filepath.Join(pm.a.Cfg.PluginsDir, e.Name())
		mp := filepath.Join(dir, "manifest.json")
		st, err := os.Stat(mp)
		if err != nil {
			continue
		}
		m, err := loadManifestFile(mp)
		if err != nil {
			log.Printf("WARN: bundled plugin %s: %v", e.Name(), err)
			continue
		}
		if prev := out[m.ID]; prev != nil {
			if c, ok := semverCompare(prev.m.Version, m.Version); ok && c >= 0 {
				continue
			}
		}
		out[m.ID] = &bundledPlugin{m: m, dir: dir}
		fmt.Fprintf(&sig, "%s|%d;", mp, st.ModTime().UnixNano())
	}
	if s := sig.String(); s != pm.scanSig {
		pm.scanSig = s
		pm.langCache = map[string]*catalogLang{}
	}
	pm.bundled, pm.scanAt = out, time.Now()
	return out
}

func (pm *pluginMgr) downloadedDir(id, ver string) string {
	return filepath.Join(pm.a.Cfg.StateDir, "plugins", id, ver)
}

// manifestOf returns the manifest of an installed plugin and the directory holding its files (if any).
func (pm *pluginMgr) manifestOf(id string, ps *pluginState) (*Manifest, string) {
	if ps.Source == "registry" {
		d := pm.downloadedDir(id, ps.Version)
		if m, err := loadManifestFile(filepath.Join(d, "manifest.json")); err == nil {
			return m, d
		}
	}
	if b := pm.scanBundled(false)[id]; b != nil {
		return b.m, b.dir
	}
	return nil, ""
}

func newCatalogLang(m *Manifest) *catalogLang {
	l := m.Language
	cp := *l
	if cp.Shell == "" {
		cp.Shell = "bash"
	}
	return &catalogLang{langSpec: &cp, Name: m.Name, Icon: m.Icon, Description: m.Description.En,
		DescriptionFr: m.Description.Fr, PluginID: m.ID, PluginVersion: m.Version}
}

// installedLangs: languages of installed plugins, ordered by plugin id.
func (pm *pluginMgr) installedLangs() []*catalogLang {
	states := pm.st.all()
	ids := make([]string, 0, len(states))
	for id := range states {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	var out []*catalogLang
	for _, id := range ids {
		ps := states[id]
		key := id + "|" + ps.Version + "|" + ps.Source
		pm.mu.Lock()
		cl := pm.langCache[key]
		pm.mu.Unlock()
		if cl == nil {
			m, _ := pm.manifestOf(id, ps)
			if m == nil || m.Language == nil {
				continue
			}
			cl = newCatalogLang(m)
			pm.mu.Lock()
			pm.langCache[key] = cl
			pm.mu.Unlock()
		}
		out = append(out, cl)
	}
	return out
}

// bundledLang finds a language by runtime id among bundled manifests.
func (pm *pluginMgr) bundledLang(langID string) *catalogLang {
	for _, b := range pm.scanBundled(false) {
		if b.m.Language != nil && b.m.Language.ID == langID {
			return newCatalogLang(b.m)
		}
	}
	return nil
}

func (pm *pluginMgr) invalidateLangs() {
	pm.mu.Lock()
	pm.langCache = map[string]*catalogLang{}
	pm.mu.Unlock()
}

// ---- source selection ----

func platformKey() string { return "linux/" + runtime.GOARCH }

// pickSource chooses where to install id from: highest compatible version, bundled on ties.
func (pm *pluginMgr) pickSource(id string) (src, ver string, err error) {
	b := pm.scanBundled(false)[id]
	e := pm.reg.entry(id)
	if b == nil && e == nil {
		return "", "", &httpErr{404, "unknown plugin " + id}
	}
	bOK := b != nil && coreCompatible(version, b.m.Compat.Core)
	eOK := e != nil && coreCompatible(version, e.Compat.Core)
	switch {
	case bOK && eOK:
		if c, ok := semverCompare(e.Version, b.m.Version); ok && c > 0 {
			return "registry", e.Version, nil
		}
		return "bundled", b.m.Version, nil
	case bOK:
		return "bundled", b.m.Version, nil
	case eOK:
		return "registry", e.Version, nil
	}
	need := ""
	if b != nil {
		need = b.m.Compat.Core
	} else {
		need = e.Compat.Core
	}
	return "", "", &httpErr{409, fmt.Sprintf("plugin %s requires core %s (running %s)", id, need, version)}
}

// ---- API view ----

type pluginLangVer struct {
	Version   string `json:"version"`
	Label     string `json:"label"`
	LTS       bool   `json:"lts"`
	Installed bool   `json:"installed"`
	Prebuilt  bool   `json:"prebuilt"`
}

type pluginLang struct {
	ID             string          `json:"id"`
	DefaultVersion string          `json:"defaultVersion"`
	Versions       []pluginLangVer `json:"versions"`
}

type pluginView struct {
	ID               string      `json:"id"`
	Type             string      `json:"type"`
	Name             string      `json:"name"`
	Icon             string      `json:"icon"`
	Description      i18n        `json:"description"`
	Tags             []string    `json:"tags"`
	Bundles          []string    `json:"bundles"`
	Tiobe            *int        `json:"tiobe"`
	LatestVersion    string      `json:"latestVersion"`
	InstalledVersion *string     `json:"installedVersion"`
	Source           string      `json:"source"`
	UpdateAvailable  bool        `json:"updateAvailable"`
	Compatible       bool        `json:"compatible"`
	SizeMB           *int        `json:"sizeMB,omitempty"`
	Language         *pluginLang `json:"language,omitempty"`
}

type pluginsResponse struct {
	Registry    registryStatus `json:"registry"`
	FirstRun    bool           `json:"firstRun"`
	CoreVersion string         `json:"coreVersion"`
	Plugins     []pluginView   `json:"plugins"`
}

func nz(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func (pm *pluginMgr) view() pluginsResponse {
	idx, status := pm.reg.snapshot()
	_ = idx
	bundled := pm.scanBundled(false)
	states := pm.st.all()
	ids := map[string]bool{}
	for id := range bundled {
		ids[id] = true
	}
	for id := range states {
		ids[id] = true
	}
	if idx != nil {
		for _, p := range idx.Plugins {
			ids[p.ID] = true
		}
	}
	out := make([]pluginView, 0, len(ids))
	for id := range ids {
		if v, ok := pm.viewOf(id, bundled[id], pm.reg.entry(id), states[id]); ok {
			out = append(out, v)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		ti, tj := 1<<30, 1<<30
		if out[i].Tiobe != nil {
			ti = *out[i].Tiobe
		}
		if out[j].Tiobe != nil {
			tj = *out[j].Tiobe
		}
		if ti != tj {
			return ti < tj
		}
		return out[i].ID < out[j].ID
	})
	return pluginsResponse{Registry: status, FirstRun: !pm.st.firstRunDone(), CoreVersion: version, Plugins: out}
}

func (pm *pluginMgr) viewOf(id string, b *bundledPlugin, e *indexPlugin, ps *pluginState) (pluginView, bool) {
	var v pluginView
	latestSrc, latest := "", ""
	switch {
	case b != nil && e != nil:
		if c, ok := semverCompare(e.Version, b.m.Version); ok && c > 0 {
			latestSrc, latest = "registry", e.Version
		} else {
			latestSrc, latest = "bundled", b.m.Version
		}
	case b != nil:
		latestSrc, latest = "bundled", b.m.Version
	case e != nil:
		latestSrc, latest = "registry", e.Version
	}
	var m *Manifest // best full manifest for the latest version
	switch {
	case latestSrc == "bundled":
		m = b.m
	case latestSrc == "registry":
		if mm, err := loadManifestFile(filepath.Join(pm.downloadedDir(id, latest), "manifest.json")); err == nil {
			m = mm
		} else if b != nil {
			m = b.m // older bundled manifest: good enough for labels and version list until the new one is downloaded
		}
	}
	if latestSrc == "" { // installed, but neither bundled nor in the index any more
		if ps == nil {
			return v, false
		}
		m, _ = pm.manifestOf(id, ps)
		if m == nil {
			return v, false
		}
		latestSrc, latest = ps.Source, ps.Version
	}
	v = pluginView{ID: id, Type: "language", LatestVersion: latest, Source: latestSrc, Tags: []string{}, Bundles: []string{}}
	compat := ""
	if m != nil {
		v.Type, v.Name, v.Icon, v.Description = m.Type, m.Name, m.Icon, m.Description
		v.Tags, v.Bundles, v.Tiobe, compat = nz(m.Tags), nz(m.Bundles), m.Tiobe, m.Compat.Core
	}
	if e != nil && latestSrc == "registry" {
		if m == nil {
			v.Type, v.Name, v.Icon, v.Description = e.Type, e.Name, e.Icon, e.Description
			v.Tags, v.Bundles, v.Tiobe = nz(e.Tags), nz(e.Bundles), e.Tiobe
		}
		compat = e.Compat.Core
	}
	if v.Type == "" {
		v.Type = "language"
	}
	v.Compatible = coreCompatible(version, compat)
	if ps != nil {
		iv := ps.Version
		v.InstalledVersion = &iv
		v.Source = ps.Source
		if c, ok := semverCompare(latest, ps.Version); ok && c > 0 && v.Compatible {
			v.UpdateAvailable = true
		}
	}
	if v.Type != "language" {
		return v, true
	}
	// language section
	var spec *langSpec
	if m != nil {
		spec = m.Language
	}
	prebuilt := func(ver string) bool {
		if e == nil || e.Version != latest {
			return false
		}
		img, ok := e.Images[ver]
		return ok && img.Platforms[platformKey()] != ""
	}
	pl := &pluginLang{Versions: []pluginLangVer{}}
	if spec != nil {
		pl.ID, pl.DefaultVersion = spec.ID, spec.DefaultVersion
		for _, s := range spec.Versions {
			pl.Versions = append(pl.Versions, pluginLangVer{Version: s.Version, Label: s.Label, LTS: s.LTS, Prebuilt: prebuilt(s.Version)})
		}
	} else if e != nil {
		// registry-only plugin whose manifest is not downloaded yet: derive from the image list
		pl.ID = strings.TrimPrefix(id, "lang-")
		vers := make([]string, 0, len(e.Images))
		for ver := range e.Images {
			vers = append(vers, ver)
		}
		sort.Slice(vers, func(i, j int) bool { return versionLess(vers[j], vers[i]) })
		for _, ver := range vers {
			pl.Versions = append(pl.Versions, pluginLangVer{Version: ver, Label: ver, Prebuilt: prebuilt(ver)})
		}
		if len(vers) > 0 {
			pl.DefaultVersion = vers[0]
		}
	}
	for i := range pl.Versions {
		pl.Versions[i].Installed = pm.a.imageInstalled(pl.ID, pl.Versions[i].Version)
	}
	if e != nil && pl.DefaultVersion != "" {
		if img, ok := e.Images[pl.DefaultVersion]; ok && img.SizeMB > 0 {
			s := img.SizeMB
			v.SizeMB = &s
		}
	}
	v.Language = pl
	return v, true
}

// versionLess orders version strings numerically when possible ("3.9" < "3.13").
func versionLess(a, b string) bool {
	x, ok1 := parseSemver(a)
	y, ok2 := parseSemver(b)
	if ok1 && ok2 {
		return x.cmp(y) < 0
	}
	return a < b
}

// ---- HTTP ----

func registerPlugins(mux *http.ServeMux, a *App) {
	pm := a.plugins()
	mux.HandleFunc("GET /_/api/plugins", func(w http.ResponseWriter, r *http.Request) {
		pm.mu.Lock()
		stale := pm.reg.enabled() && time.Since(pm.lastTry) > 30*time.Minute
		pm.mu.Unlock()
		if stale {
			pm.refreshRegistryAsync()
		}
		if a.staleDocker() {
			a.refreshDocker(true)
		}
		writeJSON(w, 200, pm.view())
	})
	mux.HandleFunc("POST /_/api/plugins/refresh", func(w http.ResponseWriter, r *http.Request) {
		pm.mu.Lock()
		pm.lastTry = time.Now()
		pm.mu.Unlock()
		pm.scanBundled(true)
		if pm.reg.enabled() {
			if err := pm.reg.refresh(r.Context()); err != nil {
				log.Printf("registry: %v", err)
			}
		}
		a.refreshDocker(true)
		writeJSON(w, 200, pm.view())
	})
	mux.HandleFunc("POST /_/api/plugins/{id}/install", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Versions []string `json:"versions"`
		}
		if r.ContentLength != 0 {
			_ = readJSON(r, &body)
		}
		j, err := pm.startInstall(r.PathValue("id"), body.Versions, false)
		if err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]string{"jobId": j.ID})
	})
	mux.HandleFunc("POST /_/api/plugins/{id}/update", func(w http.ResponseWriter, r *http.Request) {
		j, err := pm.startInstall(r.PathValue("id"), nil, true)
		if err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]string{"jobId": j.ID})
	})
	mux.HandleFunc("POST /_/api/plugins/{id}/uninstall", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			RemoveImages bool `json:"removeImages"`
		}
		if r.ContentLength != 0 {
			_ = readJSON(r, &body)
		}
		if err := pm.uninstall(r.PathValue("id"), body.RemoveImages); err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /_/api/firstrun", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Plugins []string `json:"plugins"`
		}
		if r.ContentLength != 0 {
			if err := readJSON(r, &body); err != nil {
				httpError(w, 400, "bad json")
				return
			}
		}
		ids, err := pm.firstRun(body.Plugins)
		if err != nil {
			rtErr(w, err)
			return
		}
		writeJSON(w, 200, map[string][]string{"jobIds": ids})
	})
}

// firstRun starts one install job per selected plugin and marks the wizard as done.
func (pm *pluginMgr) firstRun(ids []string) ([]string, error) {
	seen := map[string]bool{}
	var uniq []string
	for _, id := range ids {
		if seen[id] {
			continue
		}
		seen[id] = true
		if !pluginIDRe.MatchString(id) {
			return nil, badReq("invalid plugin id " + id)
		}
		if _, _, err := pm.pickSource(id); err != nil {
			return nil, err
		}
		uniq = append(uniq, id)
	}
	if len(uniq) > 0 && !dockerAvailable() {
		return nil, errNoDocker
	}
	jobs := []string{}
	for _, id := range uniq {
		j, err := pm.startInstall(id, nil, false)
		if err != nil {
			return nil, err
		}
		jobs = append(jobs, j.ID)
	}
	if err := pm.st.setFirstRunDone(); err != nil {
		return nil, err
	}
	return jobs, nil
}
