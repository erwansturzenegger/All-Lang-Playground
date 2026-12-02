package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	cookieName = "pg_session"
	cookieTTL  = 30 * 24 * time.Hour
)

var failMu sync.Mutex // sérialise les échecs : max ~2 essais/s

func (a *App) sign(exp string) string {
	m := hmac.New(sha256.New, a.Cfg.Secret)
	m.Write([]byte(exp))
	return hex.EncodeToString(m.Sum(nil))
}

func (a *App) makeToken() string {
	exp := strconv.FormatInt(time.Now().Add(cookieTTL).Unix(), 10)
	return exp + "." + a.sign(exp)
}

func (a *App) validToken(t string) bool {
	i := strings.IndexByte(t, '.')
	if i <= 0 {
		return false
	}
	exp, err := strconv.ParseInt(t[:i], 10, 64)
	if err != nil || exp < time.Now().Unix() {
		return false
	}
	return hmac.Equal([]byte(t[i+1:]), []byte(a.sign(t[:i])))
}

func (a *App) authed(r *http.Request) bool {
	if a.Cfg.Password == "" {
		return true
	}
	c, err := r.Cookie(cookieName)
	return err == nil && a.validToken(c.Value)
}

func isHTTPS(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func (a *App) setCookie(w http.ResponseWriter, r *http.Request, val string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: val, Path: "/", Domain: a.Cfg.Domain,
		MaxAge: maxAge, HttpOnly: true, Secure: isHTTPS(r), SameSite: http.SameSiteLaxMode,
	})
}

// requireAuth : renvoie true si OK ; sinon écrit la réponse (401 JSON ou redirect login).
func (a *App) requireAuth(w http.ResponseWriter, r *http.Request) bool {
	if a.authed(r) {
		return true
	}
	p := r.URL.Path
	isAPI := strings.HasPrefix(p, "/_/api/") || strings.HasPrefix(p, "/_/ws/")
	if isAPI || (r.Method != "GET" && r.Method != "HEAD") || r.Header.Get("Upgrade") != "" {
		httpError(w, 401, "unauthorized")
		return false
	}
	next := r.URL.RequestURI()
	login := "/_/login?next=" + url.QueryEscape(next)
	if a.Cfg.Domain != "" && strings.HasSuffix(hostOnly(r.Host), "."+a.Cfg.Domain) {
		proto := "http"
		if isHTTPS(r) {
			proto = "https"
		}
		login = proto + "://" + a.Cfg.Domain + "/_/login?next=" + url.QueryEscape(proto+"://"+r.Host+next)
	}
	http.Redirect(w, r, login, http.StatusFound)
	return false
}

func hostOnly(h string) string {
	if i := strings.LastIndexByte(h, ':'); i >= 0 && !strings.Contains(h[i:], "]") {
		return h[:i]
	}
	return h
}

func (a *App) safeNext(n string) string {
	if strings.HasPrefix(n, "/") && !strings.HasPrefix(n, "//") && !strings.HasPrefix(n, "/\\") && !strings.HasPrefix(n, "/_/login") {
		return n
	}
	if a.Cfg.Domain != "" {
		if u, err := url.Parse(n); err == nil && (u.Scheme == "http" || u.Scheme == "https") {
			h := hostOnly(u.Host)
			if h == a.Cfg.Domain || strings.HasSuffix(h, "."+a.Cfg.Domain) {
				return n
			}
		}
	}
	return "/"
}

func registerAuth(mux *http.ServeMux, a *App) {
	mux.HandleFunc("GET /_/login", func(w http.ResponseWriter, r *http.Request) {
		if a.authed(r) && a.Cfg.Password != "" {
			http.Redirect(w, r, a.safeNext(r.URL.Query().Get("next")), http.StatusFound)
			return
		}
		nb, _ := json.Marshal(a.safeNext(r.URL.Query().Get("next")))
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprint(w, strings.Replace(loginHTML, "__NEXT__", string(nb), 1))
	})
	mux.HandleFunc("POST /_/api/login", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Password string `json:"password"`
		}
		if err := readJSON(r, &body); err != nil {
			httpError(w, 400, "bad request")
			return
		}
		h1 := sha256.Sum256([]byte(body.Password))
		h2 := sha256.Sum256([]byte(a.Cfg.Password))
		if a.Cfg.Password != "" && subtle.ConstantTimeCompare(h1[:], h2[:]) != 1 {
			failMu.Lock()
			time.Sleep(500 * time.Millisecond)
			failMu.Unlock()
			httpError(w, 401, "invalid password")
			return
		}
		a.setCookie(w, r, a.makeToken(), int(cookieTTL.Seconds()))
		w.WriteHeader(204)
	})
	mux.HandleFunc("POST /_/api/logout", func(w http.ResponseWriter, r *http.Request) {
		a.setCookie(w, r, "", -1)
		w.WriteHeader(204)
	})
}

const loginHTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in</title>
<style>
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{display:flex;align-items:center;justify-content:center;background:#0d1117;color:#e6edf3;font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
form{width:min(340px,90vw);padding:28px;background:#161b22;border:1px solid #30363d;border-radius:12px;display:flex;flex-direction:column;gap:14px}
h1{margin:0 0 4px;font-size:18px;font-weight:600}
h1 span{color:#58a6ff}
input{width:100%;padding:10px 12px;background:#0d1117;color:inherit;border:1px solid #30363d;border-radius:8px;font:inherit;outline:none}
input:focus{border-color:#58a6ff;box-shadow:0 0 0 3px rgba(88,166,255,.25)}
button{padding:10px;border:0;border-radius:8px;background:#238636;color:#fff;font:inherit;font-weight:600;cursor:pointer}
button:hover{background:#2ea043}button:disabled{opacity:.6;cursor:default}
#e{min-height:18px;color:#f85149;font-size:13px}
</style></head><body>
<form id="f"><h1><span>&lt;/&gt;</span> allLang Playground</h1>
<input id="p" type="password" placeholder="Password" autocomplete="current-password" autofocus required>
<div id="e" role="alert"></div>
<button id="b">Sign in</button></form>
<script>
var next=__NEXT__;
f.onsubmit=async function(ev){ev.preventDefault();b.disabled=true;e.textContent="";
try{var r=await fetch("/_/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:p.value})});
if(r.ok){location.href=next;return}
e.textContent=r.status===401?"Wrong password":"Error "+r.status}catch(x){e.textContent="Network error"}
b.disabled=false;p.select()};
</script></body></html>`
