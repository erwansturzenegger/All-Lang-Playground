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

// httpErr: error carrying an HTTP status code.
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

// lvKey identifies a (language, version) pair: "java@21". The core pseudo-language is just "core".
func lvKey(lang, ver string) string {
	if lang == "core" || ver == "" {
		return lang
	}
	return lang + "@" + dockerSafe(ver)
}

// dockerSafe makes a version usable in image tags and container names.
func dockerSafe(v string) string { return strings.ReplaceAll(v, "+", "-") }

func scName(lang, ver string) string  { return "alllang-sc-" + lang + "-" + dockerSafe(ver) }
func imgName(lang, ver string) string { return "alllang-" + lang + ":" + dockerSafe(ver) }

// dockerOut runs the docker CLI with a timeout and returns stdout (trimmed).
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

// parseDockerSize : "420MB", "1.2GB", "512kB" -> decimal MB.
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

// refreshDocker updates the images/sidecars cache. wait=false: skipped if already running.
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
		if out, err := dockerOut(15*time.Second, "image", "ls", "--filter", "reference=alllang-*",
			"--format", "{{.Repository}}|{{.Tag}}|{{.Size}}"); err == nil {
			okI = true
			for _, l := range strings.Split(out, "\n") {
				p := strings.Split(strings.TrimSpace(l), "|")
				if len(p) != 3 || p[1] == "<none>" || p[0] == "alllang-core" || strings.Contains(p[0], "/") {
					continue
				}
				imgs[lvKey(strings.TrimPrefix(p[0], "alllang-"), p[1])] = parseDockerSize(p[2])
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

func (a *App) imageSizeMB(lang, ver string) (int, error) {
	out, err := dockerOut(10*time.Second, "image", "inspect", "-f", "{{.Size}}", imgName(lang, ver))
	if err != nil {
		return 0, err
	}
	n, _ := strconv.ParseInt(out, 10, 64)
	return int(n / 1e6), nil
}

// imageInstalled: the image of (lang, version) is present (as of the last docker refresh).
func (a *App) imageInstalled(lang, ver string) bool {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	_, ok := rt.images[lvKey(lang, ver)]
	return ok
}

// langInstalled: any version of the language has its image.
func (a *App) langInstalled(lang string) bool {
	if lang == "core" {
		return true
	}
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	for k := range rt.images {
		if strings.HasPrefix(k, lang+"@") {
			return true
		}
	}
	return false
}

func (a *App) scLock(key string) *sync.Mutex {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	m := rt.scLocks[key]
	if m == nil {
		m = &sync.Mutex{}
		rt.scLocks[key] = m
	}
	return m
}

// ensureSidecar: idempotent, one lock per (language, version).
func (a *App) ensureSidecar(lang, ver string) error {
	rt := a.runtime()
	if lang == "core" {
		return nil
	}
	ll := a.lang(lang)
	if ll == nil {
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
	key := lvKey(lang, ver)
	m := a.scLock(key)
	m.Lock()
	defer m.Unlock()

	rt.mu.Lock()
	fresh := rt.running[key] && time.Since(rt.verified[key]) < 5*time.Second
	rt.mu.Unlock()
	if fresh {
		return nil
	}
	name := scName(lang, ver)
	if out, err := dockerOut(10*time.Second, "inspect", "-f", "{{.State.Running}}", name); err == nil && out == "true" {
		a.markRunning(key, true)
		return nil
	}
	if _, err := dockerOut(10*time.Second, "image", "inspect", "-f", "{{.Id}}", imgName(lang, ver)); err != nil {
		if errors.Is(err, errNoDocker) {
			return err
		}
		return errNotInstalled
	}
	dockerOut(30*time.Second, "rm", "-f", name)
	args := []string{"run", "-d", "--name", name,
		"--network", "container:" + a.Cfg.CoreContainer,
		"--pid", "container:" + a.Cfg.CoreContainer}
	if mem := a.memLimitMB(lang, ver); mem > 0 {
		args = append(args, "--memory", fmt.Sprintf("%dm", mem), "--memory-swap", fmt.Sprintf("%dm", mem))
	}
	args = append(args, "--cap-add", "SYS_PTRACE",
		"-v", a.Cfg.WorkspaceVolume+":/workspace", "-v", a.Cfg.CacheVolume+":/cache",
		"-w", "/workspace", "-e", "PG_LANG="+lang, "-e", "PG_LANG_VERSION="+ver)
	keys := make([]string, 0, len(ll.Env))
	for k := range ll.Env {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		args = append(args, "-e", k+"="+ll.Env[k])
	}
	args = append(args, "--label", "alllang.sidecar="+key, "--restart", "no", imgName(lang, ver), "sleep", "infinity")
	if _, err := dockerOut(90*time.Second, args...); err != nil {
		return fmt.Errorf("start sidecar %s: %w", key, err)
	}
	a.markRunning(key, true)
	go a.readVersion(lang, ver)
	return nil
}

func (a *App) markRunning(key string, on bool) {
	rt := a.runtime()
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if on {
		rt.running[key] = true
		rt.verified[key] = time.Now()
		rt.lastActive[key] = time.Now()
	} else {
		delete(rt.running, key)
		delete(rt.verified, key)
		delete(rt.lastActive, key)
	}
}

func (a *App) stopSidecar(lang, ver string) error {
	key := lvKey(lang, ver)
	m := a.scLock(key)
	m.Lock()
	defer m.Unlock()
	_, err := dockerOut(30*time.Second, "rm", "-f", scName(lang, ver))
	if err != nil && !errors.Is(err, errNoDocker) && strings.Contains(err.Error(), "No such container") {
		err = nil
	}
	a.markRunning(key, false)
	return err
}

func (a *App) updateMem(lang, ver string, mb int) error {
	v := fmt.Sprintf("%dm", mb)
	_, err := dockerOut(15*time.Second, "update", "--memory", v, "--memory-swap", v, scName(lang, ver))
	return err
}

func (a *App) rmi(lang, ver string) error {
	_, err := dockerOut(60*time.Second, "rmi", "-f", imgName(lang, ver))
	if err != nil && strings.Contains(err.Error(), "No such image") {
		err = nil
	}
	rt := a.runtime()
	rt.mu.Lock()
	delete(rt.images, lvKey(lang, ver))
	delete(rt.versions, lvKey(lang, ver))
	rt.mu.Unlock()
	return err
}

func (a *App) readVersion(lang, ver string) {
	ll := a.lang(lang)
	if ll == nil || ll.VersionCmd == "" {
		return
	}
	out, err := dockerOut(25*time.Second, "exec", scName(lang, ver), "bash", "-c", ll.VersionCmd)
	if err != nil && out == "" {
		return
	}
	if i := strings.IndexByte(out, '\n'); i >= 0 {
		out = out[:i]
	}
	rt := a.runtime()
	rt.mu.Lock()
	rt.versions[lvKey(lang, ver)] = strings.TrimSpace(out)
	rt.mu.Unlock()
}

// cleanupSidecars removes orphan sidecars (their namespaces point to the old core).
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

// runStreaming runs a command, writing stdout+stderr to w.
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
