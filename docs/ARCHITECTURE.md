**English** | [Français](ARCHITECTURE.fr.md)

# Architecture & API contract

## Goal
Lightweight web IDE (code.example.com): edit, build, run and test in several languages.
Priorities: **minimal RAM**, fast startup (< 1 s to start a run once the language is installed), reliable kill.

## Architecture
```
browser ──HTTPS──> reverse proxy (Caddy, out of scope) ──> pg-core:7000
                                                               │
 pg-core (image "alllang-core", Debian slim + Go binary ~15 MB RAM)
   - serves the UI (embedded via go:embed), REST API, WebSockets
   - port proxy: /8080/... -> 127.0.0.1:8080
   - drives Docker via /var/run/docker.sock (static docker CLI in the image)
   - volumes: /workspace (code), /cache (m2/npm/uv/cargo/go... caches)
   │
   └── language "sidecars" (created on demand, stopped after inactivity):
       docker run -d --name alllang-sc-<id> \
         --network container:pg-core   (=> same localhost: trivial port proxy)
         --pid container:pg-core       (=> the core sees/kills every process via /proc)
         --memory <M>m --memory-swap <M>m  (real kernel RAM limit per language)
         --cap-add SYS_PTRACE
         -v <PG_WORKSPACE_VOLUME>:/workspace -v <PG_CACHE_VOLUME>:/cache
         -e PG_LANG=<id> -e <catalog env>
         --label alllang.sidecar=<id>
         alllang-<id>:latest sleep infinity
```
- One image per language (`alllang-node`, `alllang-java`, ...), built **on demand** from the UI
  (`docker build -t alllang-<id>:latest /app/langs/<id>`). Uninstalling = `docker rmi`.
- The pseudo-language "core" = a bash shell in the core container (always available, nothing to install).
- When the core starts: remove existing sidecars (label `alllang.sidecar`), because their namespaces
  point to the previous core.
- Idle-stop: a sidecar with no live session for `PG_IDLE_STOP_MIN` (default 10) minutes is stopped (`docker rm -f`).

## Core environment variables
| var | default | purpose |
|---|---|---|
| PG_ADDR | `:7000` | HTTP listen address |
| PG_PASSWORD | "" | password; empty => no auth (WARN log) |
| PG_SECRET | random at boot | HMAC key for cookies |
| PG_DOMAIN | "" | e.g. `code.example.com`; enables subdomain mode `8080.code.example.com` + cookie Domain |
| PG_WORKSPACE | `/workspace` | files root |
| PG_PLUGINS_DIR | `/app/plugins` | bundled plugins |
| PG_STATE_DIR | `/cache/.alllang` | `state.json`, registry cache, downloaded plugins |
| PG_PLUGIN_REGISTRY | GitHub Pages URL | registry base URL, `file:///path/`, or `off` |
| PG_REGISTRY_PUBKEY | key built into release images | base64 ed25519 key; `index.json.sig` mandatory when a key is known; `none` disables |
| PG_PREFER_BUILD | `0` | `1` = always build locally |
| PG_CORE_CONTAINER | `pg-core` | core container name (for --network/--pid container:) |
| PG_WORKSPACE_VOLUME | `alllang-workspace` | name of the workspace docker volume |
| PG_CACHE_VOLUME | `alllang-cache` | name of the cache docker volume |
| PG_IDLE_STOP_MIN | `10` | |
| PG_STATIC_DIR | "" | if set, serves the UI from this folder instead of the embed (dev) |

## Process tagging (key to kill + memory accounting)
- Each session (run or terminal) is started with `PG_SESSION=<sessionId>` in its env (via the Docker Engine API (exec + hijack, no client process)
  or direct env for core). Children inherit it.
- Sidecars have `PG_LANG=<id>` + `PG_LANG_VERSION=<version>` in their env.
- `procfs.go` reads `/proc/<pid>/environ` to extract PG_SESSION / PG_LANG.
- Killing a session: SIGTERM to every pid with PG_SESSION=id (+ their groups), then SIGKILL after 2 s.

## Go code (single `main` package, module `alllang`, `server/` folder)
Allowed dependencies: `github.com/creack/pty`, `github.com/gorilla/websocket`. Nothing else.
Go 1.23. Files and owners:

### Provided (already written): `server/app.go`
Contains `Config`, `App`, `loadConfig()`, `writeJSON`, `readJSON`, `httpError`, `upgrader`.

### Agent BACKEND-CORE owns:
`main.go` (router, auth middleware, static embed `//go:embed all:web` from the `server/web/` folder, graceful shutdown),
`auth.go`, `fs.go`, `proxy.go`, `ports.go`, `procfs.go`, `procs.go`, `stats.go`, `live.go`.
- Must export (used by RUNTIME):
```go
type ProcInfo struct {
    Pid, Ppid, Pgid int
    Comm, Cmdline string
    RSS uint64        // bytes
    CPUPct float64    // % of one core, computed between two scans (0 on the first)
    Session string    // env PG_SESSION
    Lang string       // env PG_LANG ("" => core)
    StartTime uint64  // ticks
}
func ScanProcs() []ProcInfo           // thread-safe, 500 ms cache
func KillPids(pids []int, sig syscall.Signal)
```
- `main.go` calls `registerRuntime(mux *http.ServeMux, a *App)` and `a.startRuntime(ctx)` provided by RUNTIME.
- `live.go` calls `a.listSessions() []SessionInfo` and `a.listLangs() []LangInfo` provided by RUNTIME.

### Agent BACKEND-RUNTIME owns:
`runtime.go` (registerRuntime, startRuntime), `docker.go`, `langs.go`, `sessions.go`, `detect.go`.
- Must export: `type SessionInfo`, `type LangInfo`, `(a *App) listSessions()`, `(a *App) listLangs()`.

## HTTP API (everything under `/_/`, JSON, auth required except login)
Auth: cookie `pg_session` = `<expiry>.<hmac>` signed with HMAC-SHA256 (PG_SECRET), 30 days, HttpOnly, SameSite=Lax.
Unauthenticated: API => 401 JSON; page GET => redirect `/_/login`.
- `GET /_/login` minimal embedded HTML page (form POSTing JSON).
- `POST /_/api/login` `{password}` → 204 + cookie | 401. Constant-time comparison + 500 ms delay on failure.
- `POST /_/api/logout` → 204.

### Files (paths relative to the workspace, always cleaned, escaping the root is refused, symlinks resolved)
- `GET /_/api/fs/list?path=` → `[{name,path,dir,size,mtime}]` (1 level, folders first, alphabetical)
- `GET /_/api/fs/file?path=` → raw content (`application/octet-stream`), 413 if > 5 MB
- `PUT /_/api/fs/file?path=` raw body → 204 (creates parent folders)
- `POST /_/api/fs/mkdir` `{path}` · `POST /_/api/fs/rename` `{from,to}` · `DELETE /_/api/fs?path=`
- `POST /_/api/fs/upload?dir=` multipart (`files` field, multiple)
- `GET /_/api/fs/download?path=` (raw file or folder as .tar.gz)
- `GET /_/api/fs/search?q=&limit=200` → `[path...]` fuzzy search on names (ignores `.git node_modules target build dist .venv __pycache__ .gradle bin obj`), max 20000 files walked
- `GET /_/api/fs/grep?q=&limit=500` → `[{path,line,text}]` (rg if present, otherwise a Go walk)

### Languages
- `GET /_/api/langs` → `[LangInfo]`
```json
{"id":"java","name":"Java 21","icon":"☕","description":"JDK 21, JBang, Maven",
 "installed":true,"building":false,"running":true,"imageSizeMB":420,
 "memLimitMB":1024,"memUsedBytes":123,"extensions":[".java"],"version":"21.0.5"}
```
  (`core` is always present, installed=true, running=true)
- `POST /_/api/langs/{id}/install` → `{"jobId":"..."}`; build logs via WS `/_/ws/jobs/{jobId}` (plain text, then a JSON text frame `{"type":"done","ok":true}`)
- `POST /_/api/langs/{id}/uninstall` → 204 (stop sidecar + rmi)
- `POST /_/api/langs/{id}/start` · `POST /_/api/langs/{id}/stop` → 204
- `PUT /_/api/langs/{id}/config` `{memLimitMB}` → 204 (persisted in `/workspace/.alllang/config.json`, `docker update` if running)
- `GET /_/api/detect?path=rel/file.java` → `{"lang":"java","cwd":"rel","command":"jbang Main.java","project":false}`

### Sessions (runs and terminals)
- `POST /_/api/sessions` `{"kind":"run"|"term","lang":"java","cwd":"rel/dir","command":"...","memLimitMB":0,"cols":120,"rows":30,"title":"","env":{"KEY":"value"}}`
  → `SessionInfo`. If the language is not installed → 409 `{error:"lang not installed"}`. Starts the sidecar if needed.
  term without command → `bash` shell (non-login: a Debian login shell would overwrite the images' PATH).
  `env` (optional, also accepted by `POST /_/api/debug`): extra environment variables, appended (sorted by name) after the server's own and kept by `restart`.
  At most 64 entries; names match `[A-Za-z_][A-Za-z0-9_]*` (≤ 128 bytes); values ≤ 4096 bytes without NUL; `TERM`, `PG_SESSION`, `COLUMNS` and `LINES` are reserved. Anything else → 400 with the reason. `title` (≤ 100 characters via PATCH) replaces the derived title.
- `GET /_/api/sessions` → `[SessionInfo]`
```json
{"id":"s7","kind":"run","lang":"java","cwd":"demo","command":"jbang Main.java","title":"Main.java",
 "state":"running|exited|killed|oom|error","exitCode":0,"startedAt":1733500000000,"endedAt":0,
 "rssBytes":0,"peakRssBytes":0,"cpuPct":0,"memLimitMB":0,"pids":[123]}
```
- `POST /_/api/sessions/{id}/kill` → 204 · `DELETE /_/api/sessions/{id}` → kill if alive + forget
- `POST /_/api/sessions/{id}/restart` → new SessionInfo (same params)
- WS `/_/ws/sessions/{id}`:
  - server → client: **binary** frames = PTY output; on connect, replays the circular buffer (1 MB max).
    JSON text frame `{"type":"exit","state":"exited","exitCode":0}` when finished.
  - client → server: binary frames = stdin; JSON text frame `{"type":"resize","cols":120,"rows":30}`.
- Safeguards: `memLimitMB>0` => watchdog (1 s scan) kills the session if cumulative RSS > limit (state "oom").
  Finished sessions are kept for 30 min (max 50), then purged.

### Processes / system
- `GET /_/api/procs` → `[ProcInfo]` (JSON: pid, ppid, pgid, comm, cmdline, rss, cpuPct, session, lang)
- `POST /_/api/procs/{pid}/kill` `{"signal":"TERM"|"KILL"}` → 204 (refuses pid 1, itself, and the root `sleep infinity` process of a sidecar => use the language's stop)
- `GET /_/api/stats` →
```json
{"memUsedBytes":1,"memLimitBytes":1,"hostMemTotalBytes":1,"cpuCount":8,"load1":0.3,
 "coreRssBytes":1,"langs":[{"id":"java","running":true,"memUsedBytes":1,"memLimitMB":1024}],
 "diskWorkspaceBytes":0}
```
  memUsed/Limit: the core's cgroup v2 (`/sys/fs/cgroup/memory.current|memory.max`); langs = sum of RSS per PG_LANG.
- `GET /_/api/ports` → `[{"port":8080,"pid":123,"comm":"node","session":"s7","url":"/8080/"}]`
  from `/proc/net/tcp{,6}` in LISTEN state (0A), excludes the core's port. Socket inode → pid link via `/proc/*/fd`.
- WS `/_/ws/live`: the server pushes every 1.5 s `{"type":"live","stats":{...},"sessions":[...],"ports":[...],"langs":[...]}`
  (langs = light version without recomputed imageSize). The scan runs **only** while at least one client is connected.

### Port proxy
- `/{port}/...` with a numeric port 1–65535 ≠ core port → reverse proxy to `http://127.0.0.1:{port}/...` (prefix stripped),
  WebSocket supported, headers `X-Forwarded-Prefix: /{port}`, `X-Forwarded-Host/Proto`. `/{port}` without a slash → redirect to `/{port}/`.
- Referer fallback: a request for an unknown path (outside `/_/` and not `/`) whose Referer contains `/{port}/` → proxied to that port
  (for apps that use absolute paths `/static/...`).
- If `PG_DOMAIN` is set: Host `{port}.{PG_DOMAIN}` → full proxy with no path rewriting.
- Connection error → readable 502 page "Nothing is listening on port X".
- Auth is required for the proxy too.

## Plugins, versions and state (spec: `PLUGINS.md`)
- Languages come from plugin manifests (`manifest.json`, schema 1): bundled in `PG_PLUGINS_DIR`, and/or listed by the
  registry (`PG_PLUGIN_REGISTRY`, http(s) or `file://`, cached in `PG_STATE_DIR/registry/`, 8 s timeout, fetched in the
  background at startup and every 30 min on demand; offline = cache + bundled). `index.json` sha256 per manifest/archive,
  optional ed25519 signature (`PG_REGISTRY_PUBKEY`: signature then mandatory). `langs/catalog.json` no longer exists;
  `core` (bash) stays built in. The core version is injected with `-ldflags "-X main.version=..."` (`dev` = compatible with all);
  `compat.core` is a semver constraint (`>=1.0.0`, `^1.2`, `~1.2.3`, `<2`, space/comma separated); a `-rc` suffix of the core is ignored.
- Install (job over `/_/ws/jobs/{id}`, 2 concurrent at most): pull `ghcr` image by the platform digest of the index
  (Engine API `POST /images/create`, then `/images/{ref}/tag`) unless `PG_PREFER_BUILD=1`; on any failure or missing image,
  `docker build` of the plugin folder (bundled or the verified archive) with the manifest `buildArgs` and labels
  `alllang.plugin`, `alllang.plugin.version`, `alllang.lang`, `alllang.version`. Local tag: `alllang-<lang>:<version>`.
  Pulled images carry their labels from the release build.
- Sidecar per (language, version): container `alllang-sc-<lang>-<version>`, label `alllang.sidecar=<lang>@<version>`,
  env `PG_LANG=<lang>` and `PG_LANG_VERSION=<version>`, own memory limit, own idle-stop. `/procs` entries and `stats.langs`
  carry `version`; stats have one entry per installed (language, version).
- Version resolution: request, nearest `.alllang.json` (`{"versions":{"java":"17"}}`), nearest `versionFiles` then `.tool-versions`,
  installed default. Values are normalised to a release line (`17.0.2`->`17`, `^8.3`->`8.3`, `go 1.27.3`->`1.27`, a bare `3` -> newest `3.x`).
  A session whose version comes from a project file that is not installed falls back to the installed default; an explicit
  request or a `.alllang.json` pin that is not installed gives 409.
- Extensions are matched case-insensitively. When several languages claim one, `.m` is Objective-C if the file has
  `#import`/`@interface`/`@implementation` at line start (else Octave) and `.pl` is Prolog if a line starts with `:-` or `head :-` (else Perl).
- State: `PG_STATE_DIR/state.json` (atomic write), `{firstRunDone, plugins:{id:{version,source,defaultVersion,versions:{v:{memLimitMB}}}}}`;
  downloaded manifests/archives in `plugins/<id>/<version>/`. A fresh install has no language; `firstRun` is true until `POST /_/api/firstrun`.

### Plugin / version API additions
- `GET /_/api/plugins`, `POST /_/api/plugins/refresh` -> `{registry:{url,ok,error,release,fetchedAt,signed,verified}, firstRun, coreVersion, plugins:[Plugin]}`
- `POST /_/api/plugins/{id}/install` `{versions?}` | `/update` -> `{jobId}`; `/uninstall` `{removeImages}` -> `{ok:true}`; `POST /_/api/firstrun` `{plugins:[]}` -> `{jobIds:[]}`
- `GET /_/api/langs` -> one entry per installed language: `pluginId`, `defaultVersion`, `versions:[{version,label,lts,installed,building,running,imageSizeMB,memLimitMB,memUsedBytes,toolVersion,isDefault}]`
- `POST /_/api/langs/{id}/install|uninstall|start|stop` `{version}` (start/stop: default / all versions when omitted) -> `{ok}` or `{jobId}`;
  `PUT /_/api/langs/{id}/config` `{version, memLimitMB?, default?}` -> `{ok}`. Removing the last version drops the plugin.
- `GET /_/api/detect?path=&lang=&version=` adds `version, versionSource (request|alllang.json|<file>|default), versionInstalled, versions`.
- `POST /_/api/project/version` `{path, lang, version}` merges `versions.<lang>` into the `.alllang.json` of the project root (nearest project marker folder, else the file's folder).
- Sessions: `POST /_/api/sessions` accepts `version` and `kind` `run|term` (`terminal` is an alias); `SessionInfo` has `version`, `title`, `cwd`, `kind`, `state`
  (everything needed to re-attach terminals after a reload; sessions live in core memory). `PATCH /_/api/sessions/{id}` `{title}` -> `SessionInfo` (empty = derived title).
- Run configurations: `GET /_/api/runconfigs` → `{"configs":[RunConfig]}` (empty list when the file does not exist; 409 if `.alllang/run.json` is damaged, the message tells the user to fix or delete it).
  `PUT /_/api/runconfigs` `{"configs":[...]}` validates, writes `<workspace>/.alllang/run.json` atomically (temp file + rename; folder 0755, file 0644, 2-space JSON with a trailing newline so it diffs well in git) and returns the stored list.
  Body ≤ 256 KiB (413); validation errors → 400. Rules: ≤ 200 configs; `id` 1-64 characters `[A-Za-z0-9_-]`, unique; `name` 1-120 characters, unique (case-insensitive); `kind` `file` or `command`;
  `path` and `cwd` relative to the workspace and inside it (no absolute path, no `..`, no symlink escape); `lang`, `version` ≤ 64; `command`, `args` ≤ 4096; `env` as for sessions; `memLimitMB` 0..65536. Unknown fields are dropped.
```json
{"id":"api","name":"API (debug env)","kind":"file","path":"src/Main.java","lang":"java","version":"21","cwd":"src","args":"--port 8080","env":{"LOG":"debug"},"memLimitMB":512}
```

## Frontend (`frontend/`, FRONTEND agent)
Vanilla TypeScript + esbuild (ESM splitting), CodeMirror 6, xterm.js (+ addon-fit, addon-web-links). No framework.
Build → `server/web/` (index.html, assets). CodeMirror languages are lazy-loaded (dynamic import).
