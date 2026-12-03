package main

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"sync"
	"time"
)

type LangStat struct {
	ID           string `json:"id"`
	Running      bool   `json:"running"`
	MemUsedBytes uint64 `json:"memUsedBytes"`
	MemLimitMB   int    `json:"memLimitMB"`
}

type Stats struct {
	MemUsedBytes       uint64     `json:"memUsedBytes"`
	MemLimitBytes      uint64     `json:"memLimitBytes"`
	HostMemTotalBytes  uint64     `json:"hostMemTotalBytes"`
	CPUCount           int        `json:"cpuCount"`
	Load1              float64    `json:"load1"`
	CoreRssBytes       uint64     `json:"coreRssBytes"`
	Langs              []LangStat `json:"langs"`
	DiskWorkspaceBytes int64      `json:"diskWorkspaceBytes"`
}

func readSmall(path string) []byte {
	b, ok := readFile(make([]byte, 0, 256), path, 64<<10)
	if !ok {
		return nil
	}
	return b
}

func readUintFile(path string) (uint64, bool) {
	b := bytes.TrimSpace(readSmall(path))
	if len(b) == 0 {
		return 0, false
	}
	v, err := strconv.ParseUint(string(b), 10, 64)
	return v, err == nil
}

func memInfo() (total, avail uint64) {
	for _, l := range bytes.Split(readSmall("/proc/meminfo"), []byte{'\n'}) {
		var dst *uint64
		switch {
		case bytes.HasPrefix(l, []byte("MemTotal:")):
			dst = &total
		case bytes.HasPrefix(l, []byte("MemAvailable:")):
			dst = &avail
		default:
			continue
		}
		f := bytes.Fields(l)
		if len(f) >= 2 {
			*dst = atoU(f[1]) * 1024
		}
	}
	return
}

var disk struct {
	mu   sync.Mutex
	val  int64
	at   time.Time
	busy bool
}

// diskBytes retourne la dernière valeur connue ; recalcule en arrière-plan au plus toutes les 60 s.
func (a *App) diskBytes() int64 {
	disk.mu.Lock()
	defer disk.mu.Unlock()
	if !disk.busy && time.Since(disk.at) > 60*time.Second {
		disk.busy = true
		root := a.Cfg.Workspace
		go func() {
			var n int64
			filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
				if err != nil {
					return nil
				}
				if d.Type().IsRegular() {
					if i, err := d.Info(); err == nil {
						n += i.Size()
					}
				}
				return nil
			})
			disk.mu.Lock()
			disk.val, disk.at, disk.busy = n, time.Now(), false
			disk.mu.Unlock()
		}()
	}
	return disk.val
}

func (a *App) collectStats() Stats {
	total, avail := memInfo()
	s := Stats{HostMemTotalBytes: total, CPUCount: runtime.NumCPU(), MemLimitBytes: total}
	if cur, ok := readUintFile("/sys/fs/cgroup/memory.current"); ok {
		s.MemUsedBytes = cur
	} else if total > avail {
		s.MemUsedBytes = total - avail
	}
	if m, ok := readUintFile("/sys/fs/cgroup/memory.max"); ok && m > 0 && (total == 0 || m < total) {
		s.MemLimitBytes = m
	}
	if f := bytes.Fields(readSmall("/proc/loadavg")); len(f) > 0 {
		s.Load1, _ = strconv.ParseFloat(string(f[0]), 64)
	}
	rssByLang := map[string]uint64{}
	self := os.Getpid()
	for _, p := range ScanProcs() {
		rssByLang[p.Lang] += p.RSS
		if p.Pid == self {
			s.CoreRssBytes = p.RSS
		}
	}
	var lite []struct {
		ID         string `json:"id"`
		Running    bool   `json:"running"`
		MemLimitMB int    `json:"memLimitMB"`
	}
	if b, err := json.Marshal(a.listLangs()); err == nil {
		_ = json.Unmarshal(b, &lite)
	}
	s.Langs = make([]LangStat, 0, len(lite))
	for _, l := range lite {
		key := l.ID
		if key == "core" {
			key = ""
		}
		s.Langs = append(s.Langs, LangStat{ID: l.ID, Running: l.Running, MemUsedBytes: rssByLang[key], MemLimitMB: l.MemLimitMB})
	}
	s.DiskWorkspaceBytes = a.diskBytes()
	return s
}

func registerStats(mux *http.ServeMux, a *App) {
	mux.HandleFunc("GET /_/api/stats", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, a.collectStats())
	})
}
