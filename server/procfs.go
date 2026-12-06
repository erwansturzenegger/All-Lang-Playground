package main

import (
	"bytes"
	"os"
	"sort"
	"strconv"
	"sync"
	"syscall"
	"time"
)

// ProcInfo describes a Linux process read from /proc.
type ProcInfo struct {
	Pid       int     `json:"pid"`
	Ppid      int     `json:"ppid"`
	Pgid      int     `json:"pgid"`
	Comm      string  `json:"comm"`
	Cmdline   string  `json:"cmdline"`
	RSS       uint64  `json:"rss"`
	CPUPct    float64 `json:"cpuPct"`
	Session   string  `json:"session"`
	Lang      string  `json:"lang"`
	Version   string  `json:"version"`
	StartTime uint64  `json:"startTime"`
}

const (
	clkTck       = 100.0
	scanCacheTTL = 500 * time.Millisecond
	metaRetries  = 4 // re-reads of environ/cmdline (late exec of docker exec)
)

var pageSize = uint64(os.Getpagesize())

type procMeta struct {
	start   uint64
	comm    string
	cmdline string
	session string
	lang    string
	version string
	tries   int
	gen     uint32
}

type scanner struct {
	mu   sync.Mutex
	at   time.Time
	list []ProcInfo
	prev map[int]uint64
	cur  map[int]uint64
	meta map[int]*procMeta
	buf  []byte
	gen  uint32
}

var scanState scanner

// ScanProcs returns the process list (500 ms cache). The returned slice
// is shared: do not modify it.
func ScanProcs() []ProcInfo {
	s := &scanState
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	if s.list != nil && now.Sub(s.at) < scanCacheTTL {
		return s.list
	}
	d, err := os.Open("/proc")
	if err != nil {
		return s.list
	}
	names, _ := d.Readdirnames(-1)
	d.Close()

	if s.prev == nil {
		s.prev = map[int]uint64{}
		s.cur = map[int]uint64{}
		s.meta = map[int]*procMeta{}
		s.buf = make([]byte, 0, 8192)
	}
	dt := 0.0
	if !s.at.IsZero() {
		dt = now.Sub(s.at).Seconds()
	}
	s.gen++
	clear(s.cur)
	list := make([]ProcInfo, 0, len(names)/2+4)
	var pb [32]byte

	for _, n := range names {
		if n == "" || n[0] < '1' || n[0] > '9' {
			continue
		}
		pid, err := strconv.Atoi(n)
		if err != nil {
			continue
		}
		base := append(append(pb[:0], "/proc/"...), n...)
		base = append(base, '/')
		var ok bool
		s.buf, ok = readFile(s.buf, string(base)+"stat", 2048)
		if !ok {
			continue
		}
		st := s.buf
		lp := bytes.IndexByte(st, '(')
		rp := bytes.LastIndexByte(st, ')')
		if lp < 0 || rp < lp || rp+2 >= len(st) {
			continue
		}
		var ppid, pgid, ut, stt, start uint64
		f := 0
		rest := st[rp+2:]
		for i := 0; i < len(rest) && f <= 19; {
			j := i
			for j < len(rest) && rest[j] != ' ' && rest[j] != '\n' {
				j++
			}
			switch f {
			case 1:
				ppid = atoU(rest[i:j])
			case 2:
				pgid = atoU(rest[i:j])
			case 11:
				ut = atoU(rest[i:j])
			case 12:
				stt = atoU(rest[i:j])
			case 19:
				start = atoU(rest[i:j])
			}
			f++
			i = j + 1
		}
		ticks := ut + stt
		s.cur[pid] = ticks

		m := s.meta[pid]
		if m == nil || m.start != start || (m.session == "" && m.tries < metaRetries) {
			if m == nil || m.start != start {
				m = &procMeta{start: start}
				s.meta[pid] = m
			}
			m.tries++
			m.comm = string(st[lp+1 : rp])
			s.loadMeta(m, string(base))
		}
		m.gen = s.gen

		var rss uint64
		s.buf, ok = readFile(s.buf, string(base)+"statm", 128)
		if ok {
			sp := bytes.IndexByte(s.buf, ' ')
			if sp > 0 {
				e := sp + 1
				for e < len(s.buf) && s.buf[e] >= '0' && s.buf[e] <= '9' {
					e++
				}
				rss = atoU(s.buf[sp+1:e]) * pageSize
			}
		}
		cpu := 0.0
		if p, ok := s.prev[pid]; ok && dt > 0 && ticks >= p {
			cpu = float64(ticks-p) / clkTck / dt * 100
		}
		list = append(list, ProcInfo{
			Pid: pid, Ppid: int(ppid), Pgid: int(pgid), Comm: m.comm, Cmdline: m.cmdline,
			RSS: rss, CPUPct: cpu, Session: m.session, Lang: m.lang, Version: m.version, StartTime: start,
		})
	}
	for pid, m := range s.meta {
		if m.gen != s.gen {
			delete(s.meta, pid)
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Pid < list[j].Pid })
	s.prev, s.cur = s.cur, s.prev
	s.list = list
	s.at = now
	return list
}

func (s *scanner) loadMeta(m *procMeta, base string) {
	var ok bool
	s.buf, ok = readFile(s.buf, base+"cmdline", 4096)
	if ok {
		b := bytes.TrimRight(s.buf, "\x00 ")
		for i, c := range b {
			if c == 0 {
				b[i] = ' '
			}
		}
		m.cmdline = string(b)
	}
	if m.cmdline == "" {
		m.cmdline = "[" + m.comm + "]"
	}
	m.session, m.lang, m.version = "", "", ""
	s.buf, ok = readFile(s.buf, base+"environ", 128<<10)
	if !ok {
		return
	}
	for _, e := range bytes.Split(s.buf, []byte{0}) {
		if bytes.HasPrefix(e, []byte("PG_SESSION=")) {
			m.session = string(e[11:])
		} else if bytes.HasPrefix(e, []byte("PG_LANG=")) {
			m.lang = string(e[8:])
		} else if bytes.HasPrefix(e, []byte("PG_LANG_VERSION=")) {
			m.version = string(e[16:])
		}
	}
}

// readFile reads at most max bytes into buf (reused).
func readFile(buf []byte, path string, max int) ([]byte, bool) {
	f, err := os.Open(path)
	if err != nil {
		return buf[:0], false
	}
	defer f.Close()
	buf = buf[:0]
	for len(buf) < max {
		if len(buf) == cap(buf) {
			nb := make([]byte, len(buf), cap(buf)*2+512)
			copy(nb, buf)
			buf = nb
		}
		end := cap(buf)
		if end > max {
			end = max
		}
		n, err := f.Read(buf[len(buf):end])
		buf = buf[:len(buf)+n]
		if err != nil {
			break
		}
	}
	return buf, true
}

func atoU(b []byte) uint64 {
	var v uint64
	for _, c := range b {
		if c < '0' || c > '9' {
			break
		}
		v = v*10 + uint64(c-'0')
	}
	return v
}

// KillPids sends sig to each pid.
func KillPids(pids []int, sig syscall.Signal) {
	for _, p := range pids {
		if p > 1 {
			_ = syscall.Kill(p, sig)
		}
	}
}
