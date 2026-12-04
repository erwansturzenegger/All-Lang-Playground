package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// httpErr : erreur portant un code HTTP.
type httpErr struct {
	code int
	msg  string
}

func (e *httpErr) Error() string { return e.msg }

var (
	errNoDocker     = &httpErr{503, "docker unavailable (no /var/run/docker.sock)"}
	errNotInstalled = &httpErr{409, "lang not installed"}
	errUnknownLang  = &httpErr{404, "unknown lang"}
)

func badReq(msg string) error { return &httpErr{400, msg} }

func rtErr(w http.ResponseWriter, err error) {
	code := 500
	var he *httpErr
	if errors.As(err, &he) {
		code = he.code
	}
	httpError(w, code, err.Error())
}

func dockerAvailable() bool {
	if os.Getenv("DOCKER_HOST") != "" {
		return true
	}
	_, err := os.Stat("/var/run/docker.sock")
	return err == nil
}

func scName(id string) string  { return "alllang-sc-" + id }
func imgName(id string) string { return "alllang-" + id + ":latest" }

// dockerOut exécute le CLI docker avec timeout et renvoie stdout (trim).
func dockerOut(timeout time.Duration, args ...string) (string, error) {
	if !dockerAvailable() {
		return "", errNoDocker
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "docker", args...)
	var so, se bytes.Buffer
	cmd.Stdout, cmd.Stderr = &so, &se
	err := cmd.Run()
	out := strings.TrimSpace(so.String())
	if err != nil {
		if errors.Is(err, exec.ErrNotFound) {
			return out, errNoDocker
		}
		msg := strings.TrimSpace(se.String())
		if msg == "" {
			msg = err.Error()
		}
		if ctx.Err() != nil {
			msg = "timeout"
		}
		return out, fmt.Errorf("docker %s: %s", args[0], msg)
	}
	return out, nil
}

// parseDockerSize : "420MB", "1.2GB", "512kB" -> MB décimaux.
func parseDockerSize(s string) int {
	s = strings.TrimSpace(s)
	i := 0
	for i < len(s) && (s[i] == '.' || (s[i] >= '0' && s[i] <= '9')) {
		i++
	}
	f, err := strconv.ParseFloat(s[:i], 64)
	if err != nil {
		return 0
	}
	switch strings.ToLower(strings.TrimSpace(s[i:])) {
	case "b":
		f /= 1e6
	case "kb":
		f /= 1e3
	case "gb":
		f *= 1e3
	case "tb":
		f *= 1e6
	}
	return int(f + 0.5)
}

// refreshDocker met à jour le cache images/sidecars. wait=false : ignore si déjà en cours.
func (a *App) refreshDocker(wait bool) {
	rt := a.runtime()
	if wait {
		rt.refMu.Lock()
	} else if !rt.refMu.TryLock() {
		return
	}
	defer rt.refMu.Unlock()
	imgs := map[string]int{}
	run := map[string]bool{}
	okI, okR := false, false
	if dockerAvailable() {
		if out, err := dockerOut(15*time.Second, "image", "ls", "--filter", "reference=alllang-*:latest",
			"--format", "{{.Repository}}|{{.Size}}"); err == nil {
			okI = true
			for _, l := range strings.Split(out, "\n") {
				if repo, sz, ok := strings.Cut(strings.TrimSpace(l), "|"); ok {
					imgs[strings.TrimPrefix(repo, "alllang-")] = parseDockerSize(sz)
				}
			}
		}
		if out, err := dockerOut(15*time.Second, "ps", "--filter", "label=alllang.sidecar",
			"--format", `{{.Label "alllang.sidecar"}}`); err == nil {
			okR = true
			for _, l := range strings.Fields(out) {
				run[l] = true
			}
		}
	} else {
		okI, okR = true, true
	}
	rt.mu.Lock()
	if okI {
		rt.images = imgs
	}
	if okR {
		rt.running = run
	}
	rt.refAt = time.Now()
	rt.mu.Unlock()
}

func (a *App) staleDocker() bool {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	return time.Since(rt.refAt) > 10*time.Second
}

func (a *App) imageSizeMB(id string) (int, error) {
	out, err := dockerOut(10*time.Second, "image", "inspect", "-f", "{{.Size}}", imgName(id))
	if err != nil {
		return 0, err
	}
	n, _ := strconv.ParseInt(out, 10, 64)
	return int(n / 1e6), nil
}

func (a *App) scLock(id string) *sync.Mutex {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	m := rt.scLocks[id]
	if m == nil {
		m = &sync.Mutex{}
		rt.scLocks[id] = m
	}
	return m
}

// ensureSidecar : idempotent, un verrou par langage.
func (a *App) ensureSidecar(id string) error {
	rt := a.runtime()
	if id == "core" {
		return nil
	}
	if ll := a.lang(id); ll == nil {
		return errUnknownLang
	}
	if !dockerAvailable() {
		return errNoDocker
	}
	select {
	case <-rt.ready:
	case <-time.After(60 * time.Second):
		return errors.New("runtime not ready (orphan cleanup pending)")
	}
	m := a.scLock(id)
	m.Lock()
	defer m.Unlock()

	rt.mu.Lock()
	fresh := rt.running[id] && time.Since(rt.verified[id]) < 5*time.Second
	rt.mu.Unlock()
	if fresh {
		return nil
	}
	if out, err := dockerOut(10*time.Second, "inspect", "-f", "{{.State.Running}}", scName(id)); err == nil && out == "true" {
		a.markRunning(id, true)
		return nil
	}
	if _, err := dockerOut(10*time.Second, "image", "inspect", "-f", "{{.Id}}", imgName(id)); err != nil {
		if errors.Is(err, errNoDocker) {
			return err
		}
		return errNotInstalled
	}
	dockerOut(30*time.Second, "rm", "-f", scName(id))
	ll := a.lang(id)
	args := []string{"run", "-d", "--name", scName(id),
		"--network", "container:" + a.Cfg.CoreContainer,
		"--pid", "container:" + a.Cfg.CoreContainer}
	if mem := a.memLimitMB(id); mem > 0 {
		args = append(args, "--memory", fmt.Sprintf("%dm", mem), "--memory-swap", fmt.Sprintf("%dm", mem))
	}
	args = append(args, "--cap-add", "SYS_PTRACE",
		"-v", a.Cfg.WorkspaceVolume+":/workspace", "-v", a.Cfg.CacheVolume+":/cache",
		"-w", "/workspace", "-e", "PG_LANG="+id)
	keys := make([]string, 0, len(ll.Env))
	for k := range ll.Env {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		args = append(args, "-e", k+"="+ll.Env[k])
	}
	args = append(args, "--label", "alllang.sidecar="+id, "--restart", "no", imgName(id), "sleep", "infinity")
	if _, err := dockerOut(90*time.Second, args...); err != nil {
		return fmt.Errorf("start sidecar %s: %w", id, err)
	}
	a.markRunning(id, true)
	go a.readVersion(id)
	return nil
}

func (a *App) markRunning(id string, on bool) {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if on {
		rt.running[id] = true
		rt.verified[id] = time.Now()
		rt.lastActive[id] = time.Now()
	} else {
		delete(rt.running, id)
		delete(rt.verified, id)
		delete(rt.lastActive, id)
	}
}

func (a *App) stopSidecar(id string) error {
	m := a.scLock(id)
	m.Lock()
	defer m.Unlock()
	_, err := dockerOut(30*time.Second, "rm", "-f", scName(id))
	if err != nil && !errors.Is(err, errNoDocker) && strings.Contains(err.Error(), "No such container") {
		err = nil
	}
	a.markRunning(id, false)
	return err
}

func (a *App) updateMem(id string, mb int) error {
	v := fmt.Sprintf("%dm", mb)
	_, err := dockerOut(15*time.Second, "update", "--memory", v, "--memory-swap", v, scName(id))
	return err
}

func (a *App) rmi(id string) error {
	_, err := dockerOut(60*time.Second, "rmi", "-f", imgName(id))
	if err != nil && strings.Contains(err.Error(), "No such image") {
		err = nil
	}
	rt := a.runtime()
	rt.mu.Lock()
	delete(rt.images, id)
	delete(rt.versions, id)
	rt.mu.Unlock()
	return err
}

func (a *App) readVersion(id string) {
	ll := a.lang(id)
	if ll == nil || ll.VersionCmd == "" {
		return
	}
	out, err := dockerOut(25*time.Second, "exec", scName(id), "bash", "-c", ll.VersionCmd)
	if err != nil && out == "" {
		return
	}
	if i := strings.IndexByte(out, '\n'); i >= 0 {
		out = out[:i]
	}
	rt := a.runtime()
	rt.mu.Lock()
	rt.versions[id] = strings.TrimSpace(out)
	rt.mu.Unlock()
}

// cleanupSidecars supprime les sidecars orphelins (leurs namespaces pointent vers l'ancien core).
func (a *App) cleanupSidecars() {
	if !dockerAvailable() {
		return
	}
	out, err := dockerOut(20*time.Second, "ps", "-aq", "--filter", "label=alllang.sidecar")
	if err != nil || out == "" {
		return
	}
	dockerOut(60*time.Second, append([]string{"rm", "-f"}, strings.Fields(out)...)...)
}

// runStreaming lance une commande en écrivant stdout+stderr dans w.
func runStreaming(timeout time.Duration, w io.Writer, name string, args ...string) error {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Stdout, cmd.Stderr = w, w
	cmd.WaitDelay = 5 * time.Second
	return cmd.Run()
}

func dockerOutLocal(name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	b, err := exec.CommandContext(ctx, name, args...).Output()
	return strings.TrimSpace(string(b)), err
}
