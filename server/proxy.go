package main

import (
	"context"
	"errors"
	"fmt"
	"html"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

var proxyTransport = &http.Transport{
	DialContext:         (&net.Dialer{Timeout: 3 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
	MaxIdleConns:        32,
	MaxIdleConnsPerHost: 4,
	IdleConnTimeout:     30 * time.Second,
	DisableCompression:  true,
}

type proxyKey struct {
	port  int
	strip bool
}

var proxies sync.Map // proxyKey -> *httputil.ReverseProxy

// proxyFor: strip=true => removes the /{port} prefix; otherwise path unchanged.
func (a *App) proxyFor(port int, strip bool) http.Handler {
	k := proxyKey{port, strip}
	if p, ok := proxies.Load(k); ok {
		return p.(http.Handler)
	}
	target := &url.URL{Scheme: "http", Host: "127.0.0.1:" + strconv.Itoa(port)}
	prefix := "/" + strconv.Itoa(port)
	rp := &httputil.ReverseProxy{
		Transport:     proxyTransport,
		FlushInterval: -1,
		Rewrite: func(pr *httputil.ProxyRequest) {
			in := pr.In
			if strip {
				p := strings.TrimPrefix(in.URL.Path, prefix)
				if p == "" {
					p = "/"
				}
				pr.Out.URL.Path = p
				pr.Out.URL.RawPath = ""
				if in.URL.RawPath != "" {
					if rp := strings.TrimPrefix(in.URL.RawPath, prefix); rp != in.URL.RawPath {
						pr.Out.URL.RawPath = rp
					}
				}
			}
			pr.SetURL(target)
			h := pr.Out.Header
			if ip, _, err := net.SplitHostPort(in.RemoteAddr); err == nil {
				h.Set("X-Forwarded-For", ip)
			}
			h.Set("X-Forwarded-Host", in.Host)
			if isHTTPS(in) {
				h.Set("X-Forwarded-Proto", "https")
			} else {
				h.Set("X-Forwarded-Proto", "http")
			}
			if strip {
				h.Set("X-Forwarded-Prefix", prefix)
			}
			// do not leak the IDE auth cookie to apps
			if _, err := in.Cookie(cookieName); err == nil {
				h.Del("Cookie")
				for _, c := range in.Cookies() {
					if c.Name != cookieName {
						pr.Out.AddCookie(c)
					}
				}
			}
		},
		ModifyResponse: func(resp *http.Response) error {
			if strip {
				if l := resp.Header.Get("Location"); strings.HasPrefix(l, "/") && !strings.HasPrefix(l, "//") {
					resp.Header.Set("Location", prefix+l)
				}
			}
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			if errors.Is(err, context.Canceled) {
				return
			}
			bad502(w, port, err)
		},
	}
	act, _ := proxies.LoadOrStore(k, rp)
	return act.(http.Handler)
}

func bad502(w http.ResponseWriter, port int, err error) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusBadGateway)
	fmt.Fprintf(w, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>502</title>
<style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0d1117;color:#e6edf3;font:15px system-ui,sans-serif}
div{max-width:460px;padding:24px;text-align:center}h1{font-size:20px;margin:0 0 8px}p{color:#8b949e;margin:6px 0}hr{border:0;border-top:1px solid #30363d;margin:14px 0}code{background:#161b22;padding:2px 6px;border-radius:4px;font-size:12px}</style></head>
<body><div><h1>Nothing is listening on port %[1]d</h1><p>Start your app (it must listen on <code>0.0.0.0:%[1]d</code> or <code>127.0.0.1:%[1]d</code>) then reload.</p><p><code>%[2]s</code></p>
<hr><p lang="fr">Rien n'écoute sur le port %[1]d. Lancez votre application puis rechargez.</p></div></body></html>`,
		port, html.EscapeString(err.Error()))
}

func (a *App) validPort(p int) bool { return p >= 1 && p <= 65535 && p != a.Cfg.Port }

// subdomainPort : "{port}.{PG_DOMAIN}" => port.
func (a *App) subdomainPort(host string) int {
	if a.Cfg.Domain == "" {
		return 0
	}
	h := hostOnly(host)
	suf := "." + a.Cfg.Domain
	if !strings.HasSuffix(h, suf) {
		return 0
	}
	p, err := strconv.Atoi(h[:len(h)-len(suf)])
	if err != nil || !a.validPort(p) {
		return 0
	}
	return p
}

// pathPort: "/8080/x" => (8080, true); "/8080" => (8080, true) with rest=""
func (a *App) pathPort(p string) (port int, hasSlash, ok bool) {
	s := p[1:]
	seg := s
	if i := strings.IndexByte(s, '/'); i >= 0 {
		seg, hasSlash = s[:i], true
	}
	if seg == "" || len(seg) > 5 {
		return
	}
	for _, c := range seg {
		if c < '0' || c > '9' {
			return
		}
	}
	n, _ := strconv.Atoi(seg)
	if !a.validPort(n) {
		return
	}
	return n, hasSlash, true
}

// refererPort: port extracted from the Referer if it points to /{port}/.
func (a *App) refererPort(r *http.Request) int {
	ref := r.Referer()
	if ref == "" {
		return 0
	}
	u, err := url.Parse(ref)
	if err != nil || len(u.Path) < 2 {
		return 0
	}
	if !strings.EqualFold(u.Host, r.Host) {
		return 0
	}
	p, _, ok := a.pathPort(u.Path)
	if !ok {
		return 0
	}
	return p
}
