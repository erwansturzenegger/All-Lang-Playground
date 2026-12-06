package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// Direct access to the Docker Engine API (unix socket): avoids a `docker exec` client process per session.

func dockerSockPath() (string, error) {
	h := os.Getenv("DOCKER_HOST")
	if h == "" {
		return "/var/run/docker.sock", nil
	}
	if strings.HasPrefix(h, "unix://") {
		return strings.TrimPrefix(h, "unix://"), nil
	}
	return "", fmt.Errorf("DOCKER_HOST %q unsupported (unix socket only)", h)
}

var apiClient = &http.Client{
	Timeout: 20 * time.Second,
	Transport: &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			p, err := dockerSockPath()
			if err != nil {
				return nil, err
			}
			return (&net.Dialer{}).DialContext(ctx, "unix", p)
		},
		MaxIdleConns:    2,
		IdleConnTimeout: 20 * time.Second,
	},
}

func apiDo(method, path string, body, out any) error {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, "http://docker"+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := apiClient.Do(req)
	if err != nil {
		return fmt.Errorf("docker api: %w", err)
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 300 {
		var e struct {
			Message string `json:"message"`
		}
		msg := strings.TrimSpace(string(data))
		if json.Unmarshal(data, &e) == nil && e.Message != "" {
			msg = e.Message
		}
		return fmt.Errorf("docker api %s %d: %s", method, resp.StatusCode, msg)
	}
	if out != nil && len(data) > 0 {
		return json.Unmarshal(data, out)
	}
	return nil
}

type hijacked struct {
	net.Conn
	r *bufio.Reader
}

func (h *hijacked) Read(p []byte) (int, error) { return h.r.Read(p) }

// engineExec creates a TTY exec in the container and returns the raw stream.
func engineExec(container string, cmd, env []string, wd string, cols, rows int) (string, io.ReadWriteCloser, error) {
	var cr struct{ Id string }
	err := apiDo("POST", "/containers/"+container+"/exec", map[string]any{
		"AttachStdin": true, "AttachStdout": true, "AttachStderr": true, "Tty": true,
		"Cmd": cmd, "Env": env, "WorkingDir": wd, "ConsoleSize": []int{rows, cols},
	}, &cr)
	if err != nil {
		return "", nil, err
	}
	p, err := dockerSockPath()
	if err != nil {
		return "", nil, err
	}
	conn, err := net.DialTimeout("unix", p, 5*time.Second)
	if err != nil {
		return "", nil, err
	}
	body := []byte(`{"Detach":false,"Tty":true}`)
	req := fmt.Sprintf("POST /exec/%s/start HTTP/1.1\r\nHost: docker\r\nContent-Type: application/json\r\nConnection: Upgrade\r\nUpgrade: tcp\r\nContent-Length: %d\r\n\r\n", cr.Id, len(body))
	conn.SetDeadline(time.Now().Add(10 * time.Second))
	if _, err := conn.Write(append([]byte(req), body...)); err != nil {
		conn.Close()
		return "", nil, err
	}
	br := bufio.NewReader(conn)
	resp, err := http.ReadResponse(br, nil)
	if err != nil {
		conn.Close()
		return "", nil, err
	}
	if resp.StatusCode != 101 && resp.StatusCode != 200 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		conn.Close()
		return "", nil, fmt.Errorf("docker exec start %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	conn.SetDeadline(time.Time{})
	return cr.Id, &hijacked{Conn: conn, r: br}, nil
}

func engineResize(execID string, cols, rows int) error {
	return apiDo("POST", fmt.Sprintf("/exec/%s/resize?h=%d&w=%d", execID, rows, cols), nil, nil)
}

func engineExitCode(execID string) (int, error) {
	var last error
	for i := 0; i < 30; i++ {
		var r struct {
			Running  bool
			ExitCode int
		}
		if err := apiDo("GET", "/exec/"+execID+"/json", nil, &r); err != nil {
			last = err
		} else if !r.Running {
			return r.ExitCode, nil
		}
		time.Sleep(100 * time.Millisecond)
	}
	return 1, last
}

// streamClient: like apiClient but without an overall timeout (image pulls); callers use a context.
var streamClient = &http.Client{Transport: apiClient.Transport}

func repoOf(ref string) string {
	if i := strings.IndexByte(ref, '@'); i >= 0 {
		ref = ref[:i]
	}
	if i := strings.LastIndexByte(ref, ':'); i > strings.LastIndexByte(ref, '/') {
		ref = ref[:i]
	}
	return ref
}

// pullAndTag pulls repoOf(ref)@digest through the Engine API (streamed progress to w) and tags it as local.
func pullAndTag(ctx context.Context, w io.Writer, ref, digest, local string) error {
	repo := repoOf(ref)
	q := url.Values{"fromImage": {repo}, "tag": {digest}, "platform": {platformKey()}}
	req, _ := http.NewRequestWithContext(ctx, "POST", "http://docker/images/create?"+q.Encode(), nil)
	resp, err := streamClient.Do(req)
	if err != nil {
		return fmt.Errorf("docker api: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("docker api pull %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	dec := json.NewDecoder(resp.Body)
	last := map[string]string{}
	for {
		var m struct {
			ID     string `json:"id"`
			Status string `json:"status"`
			Error  string `json:"error"`
		}
		if err := dec.Decode(&m); err != nil {
			if err == io.EOF {
				break
			}
			return err
		}
		if m.Error != "" {
			return errors.New(m.Error)
		}
		// skip the per-chunk progress lines, keep state changes
		if m.Status == "" || m.Status == "Downloading" || m.Status == "Extracting" || last[m.ID] == m.Status {
			continue
		}
		last[m.ID] = m.Status
		if m.ID != "" {
			fmt.Fprintf(w, "%s: %s\n", m.ID, m.Status)
		} else {
			fmt.Fprintf(w, "%s\n", m.Status)
		}
	}
	lr, lt, _ := strings.Cut(local, ":")
	return apiDo("POST", "/images/"+repo+"@"+digest+"/tag?repo="+url.QueryEscape(lr)+"&tag="+url.QueryEscape(lt), nil, nil)
}
