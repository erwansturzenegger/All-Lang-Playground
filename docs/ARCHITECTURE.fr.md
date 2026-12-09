[English](ARCHITECTURE.md) | **Français**

# Architecture & contrat d'API

## Objectif
IDE web léger (code.example.com) : éditer, compiler, exécuter, tester dans plusieurs langages.
Priorités : **RAM minimale**, démarrage rapide (< 1 s pour lancer un run quand le langage est installé), kill fiable.

## Architecture
```
navigateur ──HTTPS──> reverse proxy (Caddy, hors scope) ──> pg-core:7000
                                                               │
 pg-core (image "alllang-core", Debian slim + binaire Go ~15 Mo RAM)
   - sert l'UI (embarquée via go:embed), API REST, WebSockets
   - proxy de ports : /8080/... -> 127.0.0.1:8080
   - pilote Docker via /var/run/docker.sock (docker CLI statique dans l'image)
   - volumes : /workspace (code), /cache (caches m2/npm/uv/cargo/go...)
   │
   └── sidecars "langages" (créés à la demande, stoppés après inactivité) :
       docker run -d --name alllang-sc-<id> \
         --network container:pg-core   (=> même localhost : proxy de ports trivial)
         --pid container:pg-core       (=> le core voit/kill tous les processus via /proc)
         --memory <M>m --memory-swap <M>m  (limite RAM noyau réelle par langage)
         --cap-add SYS_PTRACE
         -v <PG_WORKSPACE_VOLUME>:/workspace -v <PG_CACHE_VOLUME>:/cache
         -e PG_LANG=<id> -e <env du catalogue>
         --label alllang.sidecar=<id>
         alllang-<id>:latest sleep infinity
```
- Une image par langage (`alllang-node`, `alllang-java`, ...), buildée **à la demande** depuis l'UI
  (`docker build -t alllang-<id>:latest /app/langs/<id>`). Désinstaller = `docker rmi`.
- Le langage pseudo "core" = shell bash dans le conteneur core (toujours disponible, rien à installer).
- Au démarrage du core : supprimer les sidecars existants (label `alllang.sidecar`) car leurs namespaces
  pointent vers l'ancien core.
- Idle-stop : un sidecar sans session vivante depuis `PG_IDLE_STOP_MIN` (défaut 10) minutes est stoppé (`docker rm -f`).

## Variables d'environnement du core
| var | défaut | rôle |
|---|---|---|
| PG_ADDR | `:7000` | écoute HTTP |
| PG_PASSWORD | "" | mot de passe ; vide => pas d'auth (log WARN) |
| PG_SECRET | aléatoire au boot | clé HMAC des cookies |
| PG_DOMAIN | "" | ex `code.example.com` ; active le mode sous-domaine `8080.code.example.com` + cookie Domain |
| PG_WORKSPACE | `/workspace` | racine fichiers |
| PG_PLUGINS_DIR | `/app/plugins` | bundled plugins |
| PG_STATE_DIR | `/cache/.alllang` | `state.json`, registry cache, downloaded plugins |
| PG_PLUGIN_REGISTRY | GitHub Pages URL | registry base URL, `file:///path/`, or `off` |
| PG_REGISTRY_PUBKEY | clé intégrée aux images de release | clé ed25519 en base64 ; `index.json.sig` obligatoire dès qu'une clé est connue ; `none` désactive |
| PG_PREFER_BUILD | `0` | `1` = always build locally |
| PG_CORE_CONTAINER | `pg-core` | nom du conteneur core (pour --network/--pid container:) |
| PG_WORKSPACE_VOLUME | `alllang-workspace` | nom du volume docker workspace |
| PG_CACHE_VOLUME | `alllang-cache` | nom du volume docker cache |
| PG_IDLE_STOP_MIN | `10` | |
| PG_STATIC_DIR | "" | si défini, sert l'UI depuis ce dossier au lieu de l'embed (dev) |

## Marquage des processus (clé du kill + compta mémoire)
- Chaque session (run ou terminal) est lancée avec `PG_SESSION=<sessionId>` dans l'env (via l'API Docker Engine (exec + hijack, pas de process client)
  ou env direct pour core). Les enfants héritent.
- Les sidecars ont `PG_LANG=<id>` + `PG_LANG_VERSION=<version>` dans leur env.
- `procfs.go` lit `/proc/<pid>/environ` pour extraire PG_SESSION / PG_LANG.
- Kill d'une session : SIGTERM à tous les pids avec PG_SESSION=id (+ leurs groupes), puis SIGKILL après 2 s.

## Code Go (package unique `main`, module `alllang`, dossier `server/`)
Dépendances autorisées : `github.com/creack/pty`, `github.com/gorilla/websocket`. Rien d'autre.
Go 1.23. Fichiers et propriétaires :

### Fournis (déjà écrits) : `server/app.go`
Contient `Config`, `App`, `loadConfig()`, `writeJSON`, `readJSON`, `httpError`, `upgrader`.

### Agent BACKEND-CORE possède :
`main.go` (router, middleware auth, static embed `//go:embed all:web` dossier `server/web/`, graceful shutdown),
`auth.go`, `fs.go`, `proxy.go`, `ports.go`, `procfs.go`, `procs.go`, `stats.go`, `live.go`.
- Doit exporter (utilisé par RUNTIME) :
```go
type ProcInfo struct {
    Pid, Ppid, Pgid int
    Comm, Cmdline string
    RSS uint64        // octets
    CPUPct float64    // % d'un cœur, calculé entre deux scans (0 au premier)
    Session string    // env PG_SESSION
    Lang string       // env PG_LANG ("" => core)
    StartTime uint64  // ticks
}
func ScanProcs() []ProcInfo           // thread-safe, cache 500 ms
func KillPids(pids []int, sig syscall.Signal)
```
- `main.go` appelle `registerRuntime(mux *http.ServeMux, a *App)` et `a.startRuntime(ctx)` fournis par RUNTIME.
- `live.go` appelle `a.listSessions() []SessionInfo` et `a.listLangs() []LangInfo` fournis par RUNTIME.

### Agent BACKEND-RUNTIME possède :
`runtime.go` (registerRuntime, startRuntime), `docker.go`, `langs.go`, `sessions.go`, `detect.go`.
- Doit exporter : `type SessionInfo`, `type LangInfo`, `(a *App) listSessions()`, `(a *App) listLangs()`.

## API HTTP (tout sous `/_/`, JSON, auth requise sauf login)
Auth : cookie `pg_session` = `<expiry>.<hmac>` signé HMAC-SHA256 (PG_SECRET), 30 jours, HttpOnly, SameSite=Lax.
Non authentifié : API => 401 JSON ; GET de page => redirect `/_/login`.
- `GET /_/login` page HTML minimale embarquée (form POST json).
- `POST /_/api/login` `{password}` → 204 + cookie | 401. Comparaison constant-time + délai 500 ms sur échec.
- `POST /_/api/logout` → 204.

### Fichiers (chemins relatifs au workspace, toujours nettoyés, refus de sortir de la racine, symlinks résolus)
- `GET /_/api/fs/list?path=` → `[{name,path,dir,size,mtime}]` (1 niveau, dossiers d'abord, tri alpha)
- `GET /_/api/fs/file?path=` → contenu brut (`application/octet-stream`), 413 si > 5 Mo
- `PUT /_/api/fs/file?path=` body brut → 204 (crée les dossiers parents)
- `POST /_/api/fs/mkdir` `{path}` · `POST /_/api/fs/rename` `{from,to}` · `DELETE /_/api/fs?path=`
- `POST /_/api/fs/upload?dir=` multipart (champ `files`, multiples)
- `GET /_/api/fs/download?path=` (fichier brut ou dossier en .tar.gz)
- `GET /_/api/fs/search?q=&limit=200` → `[path...]` recherche floue sur les noms (ignore `.git node_modules target build dist .venv __pycache__ .gradle bin obj`), max 20000 fichiers parcourus
- `GET /_/api/fs/grep?q=&limit=500` → `[{path,line,text}]` (rg si présent, sinon walk Go)

### Langages
- `GET /_/api/langs` → `[LangInfo]`
```json
{"id":"java","name":"Java 21","icon":"☕","description":"JDK 21, JBang, Maven",
 "installed":true,"building":false,"running":true,"imageSizeMB":420,
 "memLimitMB":1024,"memUsedBytes":123,"extensions":[".java"],"version":"21.0.5"}
```
  (`core` est toujours présent, installed=true, running=true)
- `POST /_/api/langs/{id}/install` → `{"jobId":"..."}` ; logs du build via WS `/_/ws/jobs/{jobId}` (texte brut, puis frame texte JSON `{"type":"done","ok":true}`)
- `POST /_/api/langs/{id}/uninstall` → 204 (stop sidecar + rmi)
- `POST /_/api/langs/{id}/start` · `POST /_/api/langs/{id}/stop` → 204
- `PUT /_/api/langs/{id}/config` `{memLimitMB}` → 204 (persisté dans `/workspace/.alllang/config.json`, `docker update` si running)
- `GET /_/api/detect?path=rel/file.java` → `{"lang":"java","cwd":"rel","command":"jbang Main.java","project":false}`

### Sessions (runs et terminaux)
- `POST /_/api/sessions` `{"kind":"run"|"term","lang":"java","cwd":"rel/dir","command":"...","memLimitMB":0,"cols":120,"rows":30,"title":"","env":{"KEY":"value"}}`
  → `SessionInfo`. Si le langage n'est pas installé → 409 `{error:"lang not installed"}`. Démarre le sidecar si besoin.
  term sans command → shell `bash` (non-login : un login shell Debian écraserait le PATH des images).
  `env` (optionnel, accepté aussi par `POST /_/api/debug`) : variables d'environnement supplémentaires, ajoutées (triées par nom) après celles du serveur et conservées par `restart`.
  64 entrées au plus ; noms conformes à `[A-Za-z_][A-Za-z0-9_]*` (≤ 128 octets) ; valeurs ≤ 4096 octets sans NUL ; `TERM`, `PG_SESSION`, `COLUMNS` et `LINES` sont réservés. Sinon → 400 avec la raison. `title` (≤ 100 caractères via PATCH) remplace le titre dérivé.
- `GET /_/api/sessions` → `[SessionInfo]`
```json
{"id":"s7","kind":"run","lang":"java","cwd":"demo","command":"jbang Main.java","title":"Main.java",
 "state":"running|exited|killed|oom|error","exitCode":0,"startedAt":1733500000000,"endedAt":0,
 "rssBytes":0,"peakRssBytes":0,"cpuPct":0,"memLimitMB":0,"pids":[123]}
```
- `POST /_/api/sessions/{id}/kill` → 204 · `DELETE /_/api/sessions/{id}` → kill si vivant + oubli
- `POST /_/api/sessions/{id}/restart` → nouvelle SessionInfo (mêmes params)
- WS `/_/ws/sessions/{id}` :
  - serveur → client : frames **binaires** = sortie PTY ; à la connexion, rejoue le buffer circulaire (1 Mo max).
    Frame texte JSON `{"type":"exit","state":"exited","exitCode":0}` quand fini.
  - client → serveur : frames binaires = stdin ; frame texte JSON `{"type":"resize","cols":120,"rows":30}`.
- Garde-fous : `memLimitMB>0` => watchdog (scan 1 s) tue la session si RSS cumulée > limite (state "oom").
  Sessions terminées gardées 30 min (max 50), puis purgées.

### Processus / système
- `GET /_/api/procs` → `[ProcInfo]` (JSON : pid, ppid, pgid, comm, cmdline, rss, cpuPct, session, lang)
- `POST /_/api/procs/{pid}/kill` `{"signal":"TERM"|"KILL"}` → 204 (refus pid 1, soi-même, process `sleep infinity` racine d'un sidecar => utiliser stop du lang)
- `GET /_/api/stats` →
```json
{"memUsedBytes":1,"memLimitBytes":1,"hostMemTotalBytes":1,"cpuCount":8,"load1":0.3,
 "coreRssBytes":1,"langs":[{"id":"java","running":true,"memUsedBytes":1,"memLimitMB":1024}],
 "diskWorkspaceBytes":0}
```
  memUsed/Limit : cgroup v2 du core (`/sys/fs/cgroup/memory.current|memory.max`) ; langs = somme RSS par PG_LANG.
- `GET /_/api/ports` → `[{"port":8080,"pid":123,"comm":"node","session":"s7","url":"/8080/"}]`
  depuis `/proc/net/tcp{,6}` état LISTEN (0A), exclut le port du core. Lien inode socket → pid via `/proc/*/fd`.
- WS `/_/ws/live` : le serveur pousse toutes les 1,5 s `{"type":"live","stats":{...},"sessions":[...],"ports":[...],"langs":[...]}`
  (langs = version légère sans imageSize recalculée). Le scan ne tourne **que** si au moins un client est connecté.

### Proxy de ports
- `/{port}/...` avec port numérique 1–65535 ≠ port core → reverse proxy vers `http://127.0.0.1:{port}/...` (préfixe retiré),
  WebSocket supporté, headers `X-Forwarded-Prefix: /{port}`, `X-Forwarded-Host/Proto`. `/{port}` sans slash → redirect `/{port}/`.
- Fallback Referer : requête sur un chemin inconnu (hors `/_/` et hors `/`) dont le Referer contient `/{port}/` → proxifiée vers ce port
  (pour les apps qui utilisent des chemins absolus `/static/...`).
- Si `PG_DOMAIN` : Host `{port}.{PG_DOMAIN}` → proxy complet sans réécriture de chemin.
- Erreur de connexion → page 502 lisible "Rien n'écoute sur le port X".
- Auth requise aussi pour le proxy.

## Plugins, versions et état (spec : `PLUGINS.md`)
- Les langages viennent des manifestes de plugins (`manifest.json`, schéma 1) : embarqués dans `PG_PLUGINS_DIR` et/ou listés par le
  registre (`PG_PLUGIN_REGISTRY`, http(s) ou `file://`, cache dans `PG_STATE_DIR/registry/`, timeout 8 s, récupéré en arrière-plan
  au démarrage puis toutes les 30 min à la demande ; hors ligne = cache + embarqués). sha256 par manifeste/archive, signature ed25519
  optionnelle (`PG_REGISTRY_PUBKEY` : la signature devient obligatoire). `langs/catalog.json` n'existe plus ; `core` (bash) reste intégré.
  La version du core est injectée par `-ldflags "-X main.version=..."` (`dev` = compatible avec tout) ; `compat.core` est une contrainte semver
  (`>=1.0.0`, `^1.2`, `~1.2.3`, `<2`) ; le suffixe `-rc` du core est ignoré.
- Installation (job sur `/_/ws/jobs/{id}`, 2 en parallèle max) : pull de l'image GHCR par le digest de la plateforme (API Engine
  `POST /images/create` puis tag) sauf `PG_PREFER_BUILD=1` ; en cas d'échec ou d'image absente, `docker build` du dossier du plugin
  (embarqué ou archive vérifiée) avec les `buildArgs` du manifeste et les labels `alllang.plugin`, `alllang.plugin.version`, `alllang.lang`,
  `alllang.version`. Tag local : `alllang-<lang>:<version>`. Les images tirées portent leurs labels depuis le build de release.
- Un sidecar par (langage, version) : conteneur `alllang-sc-<lang>-<version>`, label `alllang.sidecar=<lang>@<version>`, env `PG_LANG` et
  `PG_LANG_VERSION`, limite mémoire et idle-stop propres. `/procs` et `stats.langs` exposent `version` ; une entrée de stats par (langage, version) installé.
- Résolution de version : requête, `.alllang.json` le plus proche (`{"versions":{"java":"17"}}`), `versionFiles` puis `.tool-versions`, défaut installé.
  Normalisation vers une release line (`17.0.2`->`17`, `^8.3`->`8.3`, `go 1.27.3`->`1.27`, `3` -> la plus récente `3.x`). Une version issue d'un fichier
  de projet non installée retombe sur le défaut installé ; une demande explicite ou un `.alllang.json` non installé donne 409.
- Extensions comparées sans tenir compte de la casse. Si plusieurs langages la revendiquent : `.m` = Objective-C si `#import`/`@interface`/`@implementation`
  en début de ligne (sinon Octave) ; `.pl` = Prolog si une ligne commence par `:-` ou `tête :-` (sinon Perl).
- État : `PG_STATE_DIR/state.json` (écriture atomique), `{firstRunDone, plugins:{id:{version,source,defaultVersion,versions:{v:{memLimitMB}}}}}` ;
  manifestes/archives téléchargés dans `plugins/<id>/<version>/`. Une installation neuve n'a aucun langage ; `firstRun` reste vrai jusqu'à `POST /_/api/firstrun`.

### Ajouts d'API plugins / versions
- `GET /_/api/plugins`, `POST /_/api/plugins/refresh` -> `{registry:{url,ok,error,release,fetchedAt,signed,verified}, firstRun, coreVersion, plugins:[Plugin]}`
- `POST /_/api/plugins/{id}/install` `{versions?}` | `/update` -> `{jobId}` ; `/uninstall` `{removeImages}` -> `{ok:true}` ; `POST /_/api/firstrun` `{plugins:[]}` -> `{jobIds:[]}`
- `GET /_/api/langs` -> une entrée par langage installé : `pluginId`, `defaultVersion`, `versions:[{version,label,lts,installed,building,running,imageSizeMB,memLimitMB,memUsedBytes,toolVersion,isDefault}]`
- `POST /_/api/langs/{id}/install|uninstall|start|stop` `{version}` (start/stop : défaut / toutes les versions si absent) -> `{ok}` ou `{jobId}` ;
  `PUT /_/api/langs/{id}/config` `{version, memLimitMB?, default?}` -> `{ok}`. Retirer la dernière version retire le plugin.
- `GET /_/api/detect?path=&lang=&version=` ajoute `version, versionSource (request|alllang.json|<fichier>|default), versionInstalled, versions`.
- `POST /_/api/project/version` `{path, lang, version}` fusionne `versions.<lang>` dans le `.alllang.json` de la racine du projet (dossier du marqueur de projet le plus proche, sinon dossier du fichier).
- Sessions : `POST /_/api/sessions` accepte `version` et `kind` `run|term` (`terminal` en alias) ; `SessionInfo` contient `version`, `title`, `cwd`, `kind`, `state`
  (de quoi rattacher les terminaux après un rechargement ; les sessions vivent en mémoire du core). `PATCH /_/api/sessions/{id}` `{title}` -> `SessionInfo` (vide = titre dérivé).
- Configurations de run : `GET /_/api/runconfigs` → `{"configs":[RunConfig]}` (liste vide si le fichier n'existe pas ; 409 si `.alllang/run.json` est abîmé, le message invite à le corriger ou le supprimer).
  `PUT /_/api/runconfigs` `{"configs":[...]}` valide, écrit `<workspace>/.alllang/run.json` de façon atomique (fichier temporaire + renommage ; dossier 0755, fichier 0644, JSON indenté de 2 espaces avec saut de ligne final pour des diffs git lisibles) et renvoie la liste enregistrée.
  Corps ≤ 256 Kio (413) ; erreurs de validation → 400. Règles : ≤ 200 configs ; `id` de 1 à 64 caractères `[A-Za-z0-9_-]`, unique ; `name` de 1 à 120 caractères, unique (insensible à la casse) ; `kind` `file` ou `command` ;
  `path` et `cwd` relatifs au workspace et à l'intérieur (ni chemin absolu, ni `..`, ni lien symbolique sortant) ; `lang`, `version` ≤ 64 ; `command`, `args` ≤ 4096 ; `env` comme pour les sessions ; `memLimitMB` 0..65536. Les champs inconnus sont ignorés.
```json
{"id":"api","name":"API (debug env)","kind":"file","path":"src/Main.java","lang":"java","version":"21","cwd":"src","args":"--port 8080","env":{"LOG":"debug"},"memLimitMB":512}
```

## Frontend (`frontend/`, Agent FRONTEND)
TypeScript vanilla + esbuild (splitting ESM), CodeMirror 6, xterm.js (+ addon-fit, addon-web-links). Pas de framework.
Build → `server/web/` (index.html, assets). Langages CodeMirror chargés en lazy (import dynamique).
