package main

import (
	"net/http"
	"os"
	"strconv"
	"syscall"
)

func registerProcs(mux *http.ServeMux, a *App) {
	mux.HandleFunc("GET /_/api/procs", func(w http.ResponseWriter, r *http.Request) {
		l := ScanProcs()
		if l == nil {
			l = []ProcInfo{}
		}
		writeJSON(w, 200, l)
	})
	mux.HandleFunc("POST /_/api/procs/{pid}/kill", func(w http.ResponseWriter, r *http.Request) {
		pid, err := strconv.Atoi(r.PathValue("pid"))
		if err != nil || pid <= 0 {
			httpError(w, 400, "bad pid")
			return
		}
		var body struct {
			Signal string `json:"signal"`
		}
		_ = readJSON(r, &body) // corps optionnel
		sig := syscall.SIGTERM
		switch body.Signal {
		case "", "TERM", "SIGTERM":
		case "KILL", "SIGKILL":
			sig = syscall.SIGKILL
		default:
			httpError(w, 400, "bad signal")
			return
		}
		if pid == 1 || pid == os.Getpid() {
			httpError(w, 403, "protected process")
			return
		}
		var target *ProcInfo
		for _, p := range ScanProcs() {
			if p.Pid == pid {
				pp := p
				target = &pp
				break
			}
		}
		if target == nil {
			httpError(w, 404, "no such process")
			return
		}
		if target.Lang != "" && (target.Ppid == 0 || target.Cmdline == "sleep infinity") {
			httpError(w, 403, "sidecar root process: use the language stop action")
			return
		}
		if err := syscall.Kill(pid, sig); err != nil {
			httpError(w, 500, err.Error())
			return
		}
		w.WriteHeader(204)
	})
}
