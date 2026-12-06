package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"
	"unicode/utf8"
)

type projectRun struct {
	Marker  string `json:"marker"`
	Command string `json:"command"`
}

type catalogLang struct {
	ID            string            `json:"id"`
	Name          string            `json:"name"`
	Icon          string            `json:"icon"`
	Description   string            `json:"description"`
	DescriptionFr string            `json:"description_fr"`
	DefaultMemMB  int               `json:"defaultMemMB"`
	Extensions    []string          `json:"extensions"`
	VersionCmd    string            `json:"versionCmd"`
	Env           map[string]string `json:"env"`
	FileRun       map[string]string `json:"fileRun"`
	ProjectRun    []projectRun      `json:"projectRun"`
	Shell         string            `json:"shell"`
}

type LangInfo struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Icon          string   `json:"icon"`
	Description   string   `json:"description"`
	DescriptionFr string   `json:"descriptionFr"`
	Installed     bool     `json:"installed"`
	Building      bool     `json:"building"`
	Running       bool     `json:"running"`
	ImageSizeMB   int      `json:"imageSizeMB"`
	MemLimitMB    int      `json:"memLimitMB"`
	MemUsedB      uint64   `json:"memUsedBytes"`
	Extensions    []string `json:"extensions"`
	Version       string   `json:"version"`
}

var langIDRe = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)

var coreLang = &catalogLang{
	ID: "core", Name: "Core (bash)", Icon: "🐚", Description: "Bash shell in the core container", DescriptionFr: "Shell bash dans le conteneur core",
	Extensions: []string{".sh"}, FileRun: map[string]string{".sh": "bash {file}"}, Shell: "bash",
}

// catalog returns the languages (core first), reloaded when catalog.json changes.
func (a *App) catalog() []*catalogLang {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	fi, err := os.Stat(filepath.Join(a.Cfg.LangsDir, "catalog.json"))
	if err != nil {
		if rt.cat == nil {
			rt.cat = []*catalogLang{coreLang}
		}
		return rt.cat
	}
	if rt.cat != nil && fi.ModTime().Equal(rt.catMod) {
		return rt.cat
	}
	list := []*catalogLang{coreLang}
	b, err := os.ReadFile(filepath.Join(a.Cfg.LangsDir, "catalog.json"))
	if err == nil {
		var doc struct {
			Langs []*catalogLang `json:"langs"`
		}
		if json.Unmarshal(b, &doc) == nil {
			for _, l := range doc.Langs {
				if l != nil && l.ID != "core" && langIDRe.MatchString(l.ID) {
					if l.Shell == "" {
						l.Shell = "bash"
					}
					list = append(list, l)
				}
			}
		}
	}
	rt.cat, rt.catMod = list, fi.ModTime()
	return list
}

func (a *App) lang(id string) *catalogLang {
	for _, l := range a.catalog() {
		if l.ID == id {
			return l
		}
	}
	return nil
}

// ---- config utilisateur ----

func (a *App) cfgPath() string { return filepath.Join(a.Cfg.Workspace, ".alllang", "config.json") }

func (a *App) loadUserCfg() {
	rt := a.runtime()
	rt.cfgOnce.Do(func() {
		var doc struct {
			Mem map[string]int `json:"memLimitMB"`
		}
		if b, err := os.ReadFile(a.cfgPath()); err == nil && json.Unmarshal(b, &doc) == nil && doc.Mem != nil {
			rt.mu.Lock()
			rt.memCfg = doc.Mem
			rt.mu.Unlock()
		}
	})
}

func (a *App) memLimitMB(id string) int {
	if id == "core" {
		return 0
	}
	a.loadUserCfg()
	rt := a.runtime()
	rt.mu.Lock()
	v := rt.memCfg[id]
	rt.mu.Unlock()
	if v > 0 {
		return v
	}
	if ll := a.lang(id); ll != nil {
		return ll.DefaultMemMB
	}
	return 0
}

func (a *App) setMemLimit(id string, mb int) error {
	a.loadUserCfg()
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if mb <= 0 {
		delete(rt.memCfg, id)
	} else {
		rt.memCfg[id] = mb
	}
	b, _ := json.MarshalIndent(map[string]any{"memLimitMB": rt.memCfg}, "", "  ")
	if err := os.MkdirAll(filepath.Dir(a.cfgPath()), 0o755); err != nil {
		return err
	}
	tmp := a.cfgPath() + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, a.cfgPath())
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
			mem[p.Lang] += p.RSS
		} else if p.Session != "" {
			mem["core"] += p.RSS
		}
	}
	cat := a.catalog()
	out := make([]LangInfo, 0, len(cat))
	for _, l := range cat {
		li := LangInfo{ID: l.ID, Name: l.Name, Icon: l.Icon, Description: l.Description, DescriptionFr: l.DescriptionFr,
			Extensions: l.Extensions, MemUsedB: mem[l.ID]}
		if li.Extensions == nil {
			li.Extensions = []string{}
		}
		li.MemLimitMB = a.memLimitMB(l.ID)
		rt.mu.Lock()
		if l.ID == "core" {
			li.Installed, li.Running = true, true
		} else {
			sz, ok := rt.images[l.ID]
			li.Installed, li.ImageSizeMB, li.Running = ok, sz, rt.running[l.ID]
			_, li.Building = rt.building[l.ID]
		}
		li.Version = rt.versions[l.ID]
		rt.mu.Unlock()
		out = append(out, li)
	}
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

func (a *App) startBuild(id string) (*Job, error) {
	ll := a.lang(id)
	if ll == nil {
		return nil, errUnknownLang
	}
	if id == "core" {
		return nil, badReq("core needs no install")
	}
	if !dockerAvailable() {
		return nil, errNoDocker
	}
	dir := filepath.Join(a.Cfg.LangsDir, id)
	if _, err := os.Stat(filepath.Join(dir, "Dockerfile")); err != nil {
		return nil, &httpErr{404, "no Dockerfile for lang " + id}
	}
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if jid, ok := rt.building[id]; ok {
		return rt.jobs[jid], nil
	}
	rt.jobSeq++
	j := newJob(fmt.Sprintf("j%d", rt.jobSeq), id)
	rt.jobs[j.ID] = j
	rt.building[id] = j.ID
	go a.runBuild(j, dir)
	return j, nil
}

func (a *App) runBuild(j *Job, dir string) {
	ok := false
	defer func() {
		rt := a.runtime()
		rt.mu.Lock()
		delete(rt.building, j.Lang)
		rt.mu.Unlock()
		j.finish(ok)
	}()
	fmt.Fprintf(j, "$ docker build -t %s %s\n", imgName(j.Lang), dir)
	err := runStreaming(45*time.Minute, j, "docker", "build", "--progress=plain", "-t", imgName(j.Lang), dir)
	if err != nil {
		fmt.Fprintf(j, "\nERROR: %v\n", err)
		return
	}
	ok = true
	rt := a.runtime()
	if mb, err := a.imageSizeMB(j.Lang); err == nil {
		rt.mu.Lock()
		rt.images[j.Lang] = mb
		rt.mu.Unlock()
	} else {
		go a.refreshDocker(true)
	}
	fmt.Fprintf(j, "\nOK: %s built\n", imgName(j.Lang))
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
