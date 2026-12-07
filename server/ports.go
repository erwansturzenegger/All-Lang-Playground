package main

import (
	"bytes"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

type PortInfo struct {
	Port    int    `json:"port"`
	Pid     int    `json:"pid"`
	Comm    string `json:"comm"`
	Session string `json:"session"`
	URL     string `json:"url"`
}

var portsCache struct {
	mu   sync.Mutex
	at   time.Time
	list []PortInfo
}

// listPorts: TCP sockets in LISTEN state (excluding the core port), 1 s cache.
func (a *App) listPorts() []PortInfo {
	c := &portsCache
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.list != nil && time.Since(c.at) < time.Second {
		return c.list
	}
	inodes := map[uint64]int{} // inode -> port
	for _, f := range []string{"/proc/net/tcp", "/proc/net/tcp6"} {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		parseListen(b, inodes)
	}
	res := make([]PortInfo, 0, len(inodes))
	idx := map[uint64]int{}
	seen := map[int]bool{}
	dbg := a.debugPorts()
	for ino, port := range inodes {
		if port == a.Cfg.Port || seen[port] || dbg[port] {
			continue
		}
		seen[port] = true
		idx[ino] = len(res)
		res = append(res, PortInfo{Port: port, URL: "/" + strconv.Itoa(port) + "/"})
	}
	// a duplicated LISTEN inode (tcp+tcp6, same port): either is enough but we look up all of them
	if len(idx) > 0 {
		remaining := len(idx)
		procs := ScanProcs()
		byPid := make(map[int]*ProcInfo, len(procs))
		for i := range procs {
			byPid[procs[i].Pid] = &procs[i]
		}
		var lb [64]byte
		for i := range procs {
			if remaining == 0 {
				break
			}
			pid := procs[i].Pid
			dir := "/proc/" + strconv.Itoa(pid) + "/fd"
			d, err := os.Open(dir)
			if err != nil {
				continue
			}
			fds, _ := d.Readdirnames(-1)
			d.Close()
			for _, fd := range fds {
				n, err := syscall.Readlink(dir+"/"+fd, lb[:])
				if err != nil || n < 10 || !bytes.HasPrefix(lb[:n], []byte("socket:[")) {
					continue
				}
				ino := atoU(lb[8:n])
				k, ok := idx[ino]
				if !ok || res[k].Pid != 0 {
					continue
				}
				res[k].Pid = pid
				res[k].Comm = procs[i].Comm
				res[k].Session = procs[i].Session
				remaining--
			}
		}
	}
	kept := res[:0]
	for _, r := range res {
		if r.Pid != 0 {
			kept = append(kept, r)
		}
	}
	res = kept
	sort.Slice(res, func(i, j int) bool { return res[i].Port < res[j].Port })
	c.list, c.at = res, time.Now()
	return res
}

func parseListen(b []byte, out map[uint64]int) {
	first := true
	for len(b) > 0 {
		nl := bytes.IndexByte(b, '\n')
		var line []byte
		if nl < 0 {
			line, b = b, nil
		} else {
			line, b = b[:nl], b[nl+1:]
		}
		if first {
			first = false
			continue
		}
		f := strings.Fields(string(line))
		if len(f) < 10 || f[3] != "0A" {
			continue
		}
		c := strings.LastIndexByte(f[1], ':')
		if c < 0 {
			continue
		}
		p, err := strconv.ParseUint(f[1][c+1:], 16, 32)
		if err != nil {
			continue
		}
		ino, err := strconv.ParseUint(f[9], 10, 64)
		if err != nil || ino == 0 {
			continue
		}
		out[ino] = int(p)
	}
}

func registerPorts(mux *http.ServeMux, a *App) {
	mux.HandleFunc("GET /_/api/ports", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, a.listPorts())
	})
}
