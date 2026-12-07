package main

import (
	"bytes"
	"sort"
	"sync"
	"time"
	"unicode/utf8"
)

// catalogLang is a language of an installed (or bundled) plugin; the embedded spec comes from its manifest.
type catalogLang struct {
	*langSpec
	Name          string
	Icon          string
	Description   string
	DescriptionFr string
	PluginID      string
	PluginVersion string
}

type LangVersion struct {
	Version     string `json:"version"`
	Label       string `json:"label"`
	LTS         bool   `json:"lts"`
	Installed   bool   `json:"installed"`
	Building    bool   `json:"building"`
	Running     bool   `json:"running"`
	ImageSizeMB int    `json:"imageSizeMB"`
	MemLimitMB  int    `json:"memLimitMB"`
	MemUsedB    uint64 `json:"memUsedBytes"`
	ToolVersion string `json:"toolVersion"`
	IsDefault   bool   `json:"isDefault"`
}

type LangInfo struct {
	ID             string        `json:"id"`
	Name           string        `json:"name"`
	Icon           string        `json:"icon"`
	Description    string        `json:"description"`
	DescriptionFr  string        `json:"descriptionFr"`
	PluginID       string        `json:"pluginId"`
	Installed      bool          `json:"installed"`
	Building       bool          `json:"building"`
	Running        bool          `json:"running"`
	ImageSizeMB    int           `json:"imageSizeMB"`
	MemLimitMB     int           `json:"memLimitMB"`
	MemUsedB       uint64        `json:"memUsedBytes"`
	Extensions     []string      `json:"extensions"`
	Formats        []string      `json:"formats"`
	Debug          bool          `json:"debug"`
	Version        string        `json:"version"`
	DefaultVersion string        `json:"defaultVersion"`
	Versions       []LangVersion `json:"versions"`
}

var coreLang = &catalogLang{
	langSpec: &langSpec{ID: "core", Extensions: []string{".sh"}, FileRun: map[string]string{".sh": "bash {file}"}, Shell: "bash"},
	Name:     "Core (bash)", Icon: "🐚", Description: "Bash shell in the core container", DescriptionFr: "Shell bash dans le conteneur core",
}

// catalog returns the core pseudo-language followed by the languages of installed plugins.
func (a *App) catalog() []*catalogLang {
	return append([]*catalogLang{coreLang}, a.plugins().installedLangs()...)
}

// lang finds a language by id: core, then installed plugins, then bundled plugins (not yet installed).
func (a *App) lang(id string) *catalogLang {
	if id == "core" {
		return coreLang
	}
	for _, l := range a.plugins().installedLangs() {
		if l.ID == id {
			return l
		}
	}
	return a.plugins().bundledLang(id)
}

// ---- per-version settings (state.json) ----

func (a *App) langState(lang string) (*pluginState, string) {
	if ll := a.lang(lang); ll != nil && ll.PluginID != "" {
		return a.plugins().st.get(ll.PluginID), ll.PluginID
	}
	return nil, ""
}

func (a *App) stateDefault(lang string) string {
	if ps, _ := a.langState(lang); ps != nil {
		return ps.DefaultVersion
	}
	return ""
}

// defaultVer: the version used when none is requested (see defaultVersion).
func (a *App) defaultVer(ll *catalogLang) string {
	return defaultVersion(ll.langSpec, a.stateDefault(ll.ID), func(v string) bool { return a.imageInstalled(ll.ID, v) })
}

func (a *App) memLimitMB(lang, ver string) int {
	if lang == "core" {
		return 0
	}
	if ps, _ := a.langState(lang); ps != nil {
		if vs := ps.Versions[ver]; vs != nil && vs.MemLimitMB > 0 {
			return vs.MemLimitMB
		}
	}
	if ll := a.lang(lang); ll != nil {
		return ll.DefaultMemMB
	}
	return 0
}

// setLangConfig stores the memory limit (0 = default) and/or the default version of an installed language.
func (a *App) setLangConfig(lang, ver string, memMB *int, setDefault bool) error {
	ll := a.lang(lang)
	if ll == nil || ll.PluginID == "" {
		return errUnknownLang
	}
	pm := a.plugins()
	if pm.st.get(ll.PluginID) == nil {
		return &httpErr{409, "lang not installed"}
	}
	return pm.st.update(ll.PluginID, func(p *pluginState) {
		vs := p.Versions[ver]
		if vs == nil {
			vs = &versionState{}
			p.Versions[ver] = vs
		}
		if memMB != nil {
			vs.MemLimitMB = *memMB
		}
		if setDefault {
			p.DefaultVersion = ver
		}
	})
}

// ---- liste ----

func (a *App) listLangs() []LangInfo {
	rt := a.runtime()
	if a.staleDocker() {
		go a.refreshDocker(false)
	}
	mem := map[string]uint64{}
	for _, p := range ScanProcs() {
		if p.Lang != "" {
			mem[lvKey(p.Lang, p.Version)] += p.RSS
		} else if p.Session != "" {
			mem["core"] += p.RSS
		}
	}
	cat := a.catalog()
	out := make([]LangInfo, 0, len(cat))
	for _, l := range cat {
		li := LangInfo{ID: l.ID, Name: l.Name, Icon: l.Icon, Description: l.Description, DescriptionFr: l.DescriptionFr,
			PluginID: l.PluginID, Extensions: l.Extensions, Versions: []LangVersion{}}
		if li.Extensions == nil {
			li.Extensions = []string{}
		}
		li.Formats = make([]string, 0, len(l.Format))
		for e := range l.Format {
			li.Formats = append(li.Formats, e)
		}
		sort.Strings(li.Formats)
		li.Debug = l.Debug != nil
		if l.ID == "core" {
			rt.mu.Lock()
			li.Installed, li.Running, li.Version, li.MemUsedB = true, true, rt.versions["core"], mem["core"]
			rt.mu.Unlock()
			out = append(out, li)
			continue
		}
		li.DefaultVersion = a.defaultVer(l)
		for _, s := range l.Versions {
			key := lvKey(l.ID, s.Version)
			lv := LangVersion{Version: s.Version, Label: s.Label, LTS: s.LTS, IsDefault: s.Version == li.DefaultVersion,
				MemLimitMB: a.memLimitMB(l.ID, s.Version), MemUsedB: mem[key]}
			rt.mu.Lock()
			sz, ok := rt.images[key]
			lv.Installed, lv.ImageSizeMB, lv.Running = ok, sz, rt.running[key]
			_, lv.Building = rt.building[key]
			lv.ToolVersion = rt.versions[key]
			rt.mu.Unlock()
			li.Installed = li.Installed || lv.Installed
			li.Running = li.Running || lv.Running
			li.Building = li.Building || lv.Building
			li.ImageSizeMB += lv.ImageSizeMB
			li.MemUsedB += lv.MemUsedB
			if lv.IsDefault {
				li.MemLimitMB, li.Version = lv.MemLimitMB, lv.ToolVersion
			}
			li.Versions = append(li.Versions, lv)
		}
		out = append(out, li)
	}
	sort.SliceStable(out[1:], func(i, j int) bool { return out[1+i].ID < out[1+j].ID })
	return out
}

// ---- build jobs ----

const jobBufMax = 2 << 20

type jobSub struct {
	ch   chan []byte
	lost bool // protected by Job.mu
}

type Job struct {
	ID, Lang string
	mu       sync.Mutex
	buf      []byte
	carry    []byte
	subs     map[*jobSub]struct{}
	done, ok bool
	endedAt  time.Time
}

func newJob(id, lang string) *Job {
	return &Job{ID: id, Lang: lang, subs: map[*jobSub]struct{}{}}
}

// Write implements io.Writer: keeps valid UTF-8 text (WS text frames).
func (j *Job) Write(p []byte) (int, error) {
	j.mu.Lock()
	defer j.mu.Unlock()
	data := append(j.carry, p...)
	cut := len(data)
	for k := 1; k <= 3 && k <= len(data); k++ {
		if !utf8.FullRune(data[len(data)-k:]) {
			cut = len(data) - k
			break
		}
		if utf8.RuneStart(data[len(data)-k]) {
			break
		}
	}
	j.carry = append([]byte(nil), data[cut:]...)
	j.emit(bytes.ToValidUTF8(data[:cut], []byte("�")))
	return len(p), nil
}

func (j *Job) emit(chunk []byte) {
	if len(chunk) == 0 {
		return
	}
	j.buf = append(j.buf, chunk...)
	if len(j.buf) > jobBufMax {
		keep := jobBufMax * 3 / 4
		n := copy(j.buf, j.buf[len(j.buf)-keep:])
		j.buf = j.buf[:n]
	}
	if len(j.subs) == 0 {
		return
	}
	c := append([]byte(nil), chunk...)
	for s := range j.subs {
		select {
		case s.ch <- c:
		default:
			s.lost = true
			close(s.ch)
			delete(j.subs, s)
		}
	}
}

func (j *Job) finish(ok bool) {
	j.mu.Lock()
	defer j.mu.Unlock()
	if len(j.carry) > 0 {
		c := j.carry
		j.carry = nil
		j.emit(bytes.ToValidUTF8(c, []byte("�")))
	}
	j.done, j.ok, j.endedAt = true, ok, time.Now()
	for s := range j.subs {
		close(s.ch)
	}
	j.subs = map[*jobSub]struct{}{}
}

func (j *Job) subscribe() (snap []byte, s *jobSub, done, ok bool) {
	j.mu.Lock()
	defer j.mu.Unlock()
	snap = append([]byte(nil), j.buf...)
	if j.done {
		return snap, nil, true, j.ok
	}
	s = &jobSub{ch: make(chan []byte, 256)}
	j.subs[s] = struct{}{}
	return snap, s, false, false
}

func (j *Job) unsubscribe(s *jobSub) {
	j.mu.Lock()
	defer j.mu.Unlock()
	if _, ok := j.subs[s]; ok {
		delete(j.subs, s)
		close(s.ch)
	}
}

func (a *App) purgeJobs() {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	for id, j := range rt.jobs {
		j.mu.Lock()
		old := j.done && time.Since(j.endedAt) > 30*time.Minute
		j.mu.Unlock()
		if old {
			delete(rt.jobs, id)
		}
	}
}
