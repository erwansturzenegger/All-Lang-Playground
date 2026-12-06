**English** | [Français](ROADMAP.fr.md)

# 🗺️ Roadmap

Possible improvements for allLang Playground, prioritized. Effort: **S** (days) · **M** (1–3 weeks) · **L** (a month or more).

**Priority legend:** 🔴 Now · 🟠 Next · 🟡 Later · 🟢 Nice to have

## Where we are today

Shipped up to **v1.0.0**: CodeMirror 6 editor with tabs; xterm.js terminals (one per run, free terminals in any language container, **Terminal here** per language, reattach after reload, search, rename, copy/paste, `file:line` links); run detection, dependency caches, port proxy; **language version manager** (release lines, latest minor tracked automatically, `.alllang.json`, detected version files, run-bar picker, per-version sub-rows); **plugin system** (core only by default, first-run wizard, Extensions panel, static registry on GitHub Pages with sha256 and optional ed25519 signature, custom or offline registry, `make plugin-new`); **27 language plugins** from the TIOBE top 30 plus Prolog, pre-built multi-arch images on GHCR pulled by digest (with local build fallback); a release pipeline with signed, attested and scanned images; Processes / Ports panels, quick open, command palette, global search (ripgrep), upload/download, live RAM status bar, per-version memory limits, idle-stop after 10 min, 1 MB session replay buffer. Bash is built into the core.

## Summary

| # | Theme | Top items |
|---|---|---|
| 1 | Language version manager ✅ v1.0.0 | Release lines, per-project detection; still open: mise fallback, matrix run, prune view |
| 2 | Container shell access ✅ v1.0.0 | Terminal per language, reattach, search, rename; still open: tmux-like persistence, split, root toggle |
| 3 | Plugin system (GitHub Pages) ✅ v1.0.0 | Static registry, manifest, 1-click install, sha256 + optional signature; still open: UI plugins runtime, themes |
| 4 | Language plugins ✅ v1.0.0 (27) | TIOBE top 30 + Prolog; still open: further waves (Haskell, Elixir, Zig, ...) |
| 5 | Misc. plugins | Git, LSP, formatters, notebooks, godbolt-like explorer |
| 6 | Other axes | Security, performance, UX, observability, distribution, QA, i18n |

---

## 1. 🧬 Language version manager

**Goal:** several versions per language (JDK 8/11/17/21/25, Node 20/22/24, Python 3.9→3.14, Go 1.22–1.25, Rust stable/beta/nightly, PHP 8.1–8.4, Ruby 3.2–3.4, .NET 8/9/10...), chosen per project.

### 1.1 Technical strategy (decision to take first)

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. One image tag per version** (`alllang-java:21`, `alllang-java:17`) | Catalog entry gets a `versions[]` list; Dockerfile takes a `ARG VERSION`; sidecar name becomes `alllang-sc-java-21` | Simple, isolated, strict RAM limit per version, fits the current model | Disk grows per version (shared base layers help); several sidecars if mixed |
| **B. mise/asdf inside one image** | Install `mise` in the image, install toolchains on demand into the shared `/cache` volume | One image, any version, tools like Node/Python/Java/Go/Rust/Ruby all covered; reads `.tool-versions`, `.nvmrc`, `.python-version`, `.sdkmanrc` natively | First use of a version needs a download (seconds to a minute); less reproducible; bigger base |
| **C. Shared toolchain volumes** | Toolchains unpacked into named volumes (`alllang-tc-java-21`) and mounted read-only into a slim runtime image | Dedup across languages, instant switch, no image rebuild | More moving parts (mounts, PATH, ABI of libc) |

**Recommendation:** A for the **default and "pinned" versions** (pre-built on GHCR, see §6.5), B (mise) as a **fallback for long-tail versions**, with toolchains cached in the `/cache` volume. C only if disk becomes an issue.

### 1.2 Items

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| ✅ | `versions[]` in the plugin manifest + `ARG VERSION` in Dockerfiles *(v1.0.0)* | Foundation for everything else. Install API gets `{id, version}`; image tag `alllang-<id>:<version>` | M |
| ✅ | Sidecar per `(lang, version)` *(v1.0.0)* | Naming `alllang-sc-java-21`; memory limit and idle-stop per sidecar; status bar shows the version | M |
| ✅ | Per-project version file `.alllang.json` *(v1.0.0)* | `{"java":"17","node":"22"}` at the project root; read by `/api/detect`; nearest parent wins | S |
| ✅ | Detect existing version files *(v1.0.0)* | `.tool-versions` (asdf/mise), `.nvmrc`, `.node-version`, `.python-version`, `rust-toolchain(.toml)`, `go.mod` (`go 1.22`), `pom.xml` (`maven.compiler.release`), `.sdkmanrc`, `global.json`, `composer.json` (`require.php`), `.ruby-version`, `Gemfile` | M |
| ✅ | Version picker in the Run bar *(v1.0.0)* | Dropdown next to the command; "Use for this project" writes `.alllang.json` | S |
| ✅ | Languages panel: versions as sub-rows *(v1.0.0)* | Install/uninstall per version, size and RAM per version, "default" radio | M |
| ✅ | Auto-install prompt *(v1.0.0)* | Opening a project that needs Node 24 offers a one-click install with live build log | S |
| 🟡 | mise fallback for non-prebuilt versions | `mise use node@23.1` inside the sidecar, cached in `/cache/mise` | M |
| ✅ | Rust channels *(v1.0.0)* | stable/beta/nightly + `rust-toolchain.toml` via rustup in `/cache/rustup`; components (clippy, rustfmt, miri) | S |
| 🟡 | Matrix run | Run the same command on N versions in parallel and show a results table (pass/fail, time, RAM) | M |
| 🟡 | Disk usage view and prune | Per-version image size, last used date, "remove unused for 30 days" | S |
| 🟢 | EOL badges | Mark end-of-life versions using endoflife.date data bundled in the plugin registry | S |
| 🟢 | Pin policy | Admin env var `PG_ALLOWED_VERSIONS` to cap disk | S |

### 1.3 Impact

- **Disk:** a JDK image is ~400 MB; four JDKs share the base OS layer (~100 MB) so expect ~1.4 GB. Mitigate with GHCR pre-built images, `--squash`-free multi-stage builds, prune view.
- **RAM:** unchanged per running sidecar (cgroup limit per `(lang, version)`); the cost is only when two versions run at once. Idle-stop keeps it bounded; surface a warning when the sum of limits exceeds host RAM.
- **UI:** version chip in the status bar and run bar; sub-rows in the Languages panel; palette command "Switch version for this project".

---

## 2. 🐚 Shell access to language containers

**Existing:** `+ Terminal` lets you pick a language and opens `bash` in its sidecar (non-login), with the session buffer replayed (1 MB) and "Terminal here" from the explorer for the core.

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| ✅ | "Terminal here" for **every** language *(v1.0.0)* | The explorer entry currently targets the core; offer a submenu (or the lang detected from the folder) and pass `cwd` | S |
| ✅ | Reattach terminals after page reload *(v1.0.0)* | Sessions already live server-side with replay; persist the open tab list (ids, titles, lang) in `localStorage` + `GET /sessions` on boot | S |
| 🟠 | Truly persistent shells (tmux-like) | Run `tmux`/`dtach` (or a tiny Go PTY multiplexer in the sidecar) so the shell survives core restarts and multiple clients can attach read/write | M |
| 🟠 | Root / user shell toggle | `docker exec -u root` vs the default unprivileged user; explicit badge in the tab; root only if `PG_ALLOW_ROOT_SHELL=1` | S |
| 🟠 | Copy / paste and selection polish ✅ *partly in v1.0.0: copy/paste: Ctrl+Shift+C/V and context menu* | Ctrl+Shift+C/V, right-click menu, bracketed paste, "copy last output", OSC 52 clipboard, OSC 8 hyperlinks | S |
| ✅ | Search in terminal *(v1.0.0)* | xterm `SearchAddon` + Ctrl+F bar, regex and case toggles | S |
| 🟠 | Split terminals | Horizontal/vertical splits in the bottom panel, drag tabs between groups, per-split lang | M |
| ✅ | Named / renamable sessions *(v1.0.0)* | Double-click tab to rename; saved in the session metadata; shown in Processes panel | S |
| 🟡 | `docker exec` into any auxiliary container | Whitelisted by label (`alllang.exec=true`) so compose services (db, redis) get a shell; goes through the socket proxy (§6.1) | M |
| 🟡 | Terminal profiles | Per-language rc files, env, prompt (`user@lang:cwd`), default shell (bash/zsh/fish/nushell) | S |
| ✅ | Link detection *(v1.0.0)* | Click `file:line:col` in compiler output to open the editor at that spot; click URLs / `localhost:PORT` to open the preview | M |
| 🟡 | Run in terminal | "Send selection / current line to terminal" (REPL friendly) | S |
| 🟡 | Session recording | Record a PTY session to asciicast and replay in the UI; useful for sharing bugs | M |
| 🟢 | Shared read-only terminal link | Spectators watch a session via a tokenized URL | M |
| 🟢 | Shell integration | OSC 133 marks: jump between prompts, show exit status, "re-run last command" | M |
| 🟢 | Terminal themes and fonts | Ligature font option, follow editor theme | S |

---

## 3. 🧩 Plugin system served from GitHub Pages

**Principle:** **only the core (Bash) is installed by default.** Every language, theme, template and tool is a plugin installed from a static registry. No backend of ours: GitHub Pages serves JSON + assets, the self-hosted core downloads, verifies and installs them.

### 3.1 Architecture

```
GitHub repo (plugins/<id>/…)  ──PR──> CI (build, lint, sign) ──> gh-pages
                                                                  │
https://erwansturzenegger.github.io/All-Lang-Playground/plugins/  │
   ├─ index.json                  registry (list + latest versions + sha256)
   ├─ <id>/<version>/manifest.json
   ├─ <id>/<version>/<id>-<version>.tar.gz   (Dockerfile, assets, ESM, templates…)
   └─ index.json.sig              (optional ed25519 signature; public key set via PG_REGISTRY_PUBKEY)
                                                                  ▼
self-hosted core: fetch index → show catalog → download → verify sha256 + signature
                  → unpack to /workspace/.alllang/plugins/<id>/<version>/ → activate
```

The core is the only component that talks to Pages (browser never needs cross-origin access; avoids CORS and mixed trust). Offline: everything already installed keeps working; the registry is cached.

### 3.2 Registry `index.json`

```json
{
  "schema": 1,
  "generatedAt": "2026-12-06T10:00:00Z",
  "signature": "index.json.minisig",
  "plugins": [
    {
      "id": "lang-prolog",
      "name": "Prolog (SWI-Prolog)",
      "type": "language",
      "latest": "1.2.0",
      "versions": ["1.2.0", "1.1.0"],
      "tags": ["logic", "swi-prolog"],
      "summary": {"en": "SWI-Prolog 9 with packs", "fr": "SWI-Prolog 9 avec packs"},
      "icon": "icons/prolog.svg",
      "size": 18432,
      "imageSizeMB": 190,
      "manifest": "lang-prolog/1.2.0/manifest.json",
      "sha256": "…"
    }
  ]
}
```

### 3.3 Plugin manifest `manifest.json`

```json
{
  "schema": 1,
  "id": "lang-prolog",
  "name": "Prolog (SWI-Prolog)",
  "version": "1.2.0",
  "type": "language",
  "author": "…", "license": "MIT", "homepage": "…", "repository": "…",
  "compat": { "core": ">=0.5.0 <1.0.0", "api": "1", "arch": ["amd64", "arm64"] },
  "dependsOn": [{ "id": "theme-base", "range": "^1" }],
  "permissions": ["fs:read", "fs:write:/workspace", "net:none", "docker:image-build"],
  "i18n": { "en": {"name": "Prolog"}, "fr": {"name": "Prolog"} },
  "entry": { "catalog": "catalog.json", "dockerfile": "Dockerfile" },
  "files": [{ "path": "Dockerfile", "sha256": "…" }, { "path": "catalog.json", "sha256": "…" }],
  "images": { "ghcr": "ghcr.io/erwansturzenegger/alllang-prolog:1.2.0", "digest": "sha256:…" }
}
```

- **semver** for plugin `version`; `compat.core` is a semver range, `compat.api` the extension-API major.
- **permissions** are declared and shown at install time; the core enforces them (see 3.5).
- **files[].sha256** + a signed manifest allow partial verification and tamper detection.

### 3.4 Plugin types

| Type | Contents | How it plugs in |
|---|---|---|
| **language** | `Dockerfile` (or GHCR image ref), `catalog.json` entry (run commands, extensions, memory, env), CodeMirror grammar (Lezer/legacy mode ESM), templates, detection rules (markers, shebang, version files), icon | Core merges the entry into the live catalog; frontend lazy-loads the grammar; install = pull GHCR image or build Dockerfile |
| **ui** | ESM module(s) + `manifest.json` contributions | Loaded dynamically in a sandbox (3.5), uses the Extension API |
| **tool** | A sidecar image or static binary + UI panel (formatters, linters, LSP servers, db browsers) | Runs in a language container or a dedicated tool container; exposed to UI plugins through declared commands |
| **theme** | JSON/CSS variables for UI + editor (CodeMirror theme) + terminal palette | Applied as CSS variables; no JS |
| **template** | Project skeleton (files tree, variables, post-create command) | "New project from template" wizard |

### 3.5 UI plugins: Extension API and sandbox

**Contribution points** declared in the manifest, resolved lazily:

| Point | Examples |
|---|---|
| `commands` | Palette entries with optional keybinding |
| `menus` | Explorer context menu, editor context menu, tab menu, toolbar |
| `panels` | Sidebar view, bottom tab, preview pane, modal |
| `statusBar` | Items on left/right with click handler |
| `runActions` | Extra run buttons/profiles (e.g. "Run with coverage", "Benchmark") |
| `editor` | Decorations (gutter marks, inline hints, squiggles), code actions, completions, hover, keymaps |
| `fileViewers` | Custom editors by extension (`.puml`, `.http`, `.ipynb`, `.pdf`) |
| `settings` | JSON-schema settings rendered in the Settings UI |

**API shape (v1):** `ctx.commands.register`, `ctx.fs.read/write/list/watch`, `ctx.editor.active()/onChange/decorate`, `ctx.sessions.run/term`, `ctx.docker.exec(lang, cmd)` (permissioned), `ctx.ui.panel/notify/prompt`, `ctx.storage` (per-plugin KV), `ctx.http.fetch` (only declared origins).

**Sandbox options (decision in an ADR):**

| Option | Isolation | Notes |
|---|---|---|
| **Sandboxed iframe + `postMessage` RPC** (`sandbox="allow-scripts"`, opaque origin, strict CSP) | Strong; no DOM/cookies access | **Default.** Panels render inside the iframe; commands/decorations go through RPC |
| Web Worker for headless plugins | Good; no DOM | For formatters, parsers, linters running pure compute |
| ShadowRealm (TC39) | Promising, not widely shipped | Re-evaluate when available; keep the RPC contract engine-agnostic |
| Trusted in-page ESM | None | Only for first-party plugins signed by the registry key |

Permissions are enforced at the RPC bridge (capability checks), never trusted from the plugin. Rate-limit and size-limit calls; kill a misbehaving plugin without reloading the IDE.

### 3.6 Lifecycle

| Step | Behaviour |
|---|---|
| **Browse** | "Extensions" panel: search, tags, type filter, installed/updates tabs, permissions list, size and RAM estimate |
| **Install (1 click)** | Core downloads manifest + archive → checks sha256 and ed25519 index signature (when a public key is set) → checks `compat` → shows permissions → installs; language plugins pull the image (progress via the existing job WebSocket) |
| **Update** | Background check (daily, configurable); "Update" button; changelog; auto-update policy (off / patch / minor); rollback keeps previous version |
| **Uninstall** | Removes files, stops and removes the sidecar and image (optional keep data); dependents warned |
| **Integrity** | sha256 for every file, signed manifest, signed `index.json`; key rotation via a signed `keys/` document; refuse on mismatch; optional **sigstore** keyless verification for CI-built artifacts |
| **Offline mode** | Cached registry and archives; `PG_PLUGIN_REGISTRY=file:///…` or a custom URL for air-gapped mirrors; `alllang plugin pack/import` to carry plugins on a USB stick |
| **Telemetry** | None by default; the registry fetch is a plain GET |

### 3.7 Contribution and CI

- Contributors open a **PR adding `plugins/<id>/`** (manifest, sources, README, icon, tests).
- CI: schema validation, Dockerfile lint (hadolint), image build and smoke test (`run hello world`), size/RAM budget check, license check, ESM bundle size + static analysis for UI plugins, semver bump check.
- On merge to `main`: CI builds archives, computes sha256, pushes images to GHCR, **signs** (cosign keyless on images, optional ed25519 key for `index.json`), regenerates `index.json`, publishes to the `gh-pages` branch.
- A `CODEOWNERS` file and a "verified" flag in the registry distinguish first-party from community plugins.
- Community plugins from third-party registries: allow adding extra registry URLs with an explicit "untrusted source" warning.

### 3.8 Items

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| ✅ | ADR: plugin architecture, manifest v1, trust model *(v1.0.0)* | Lock the contracts before code | S |
| ✅ | Extract the 12 current languages to `plugins/lang-*` *(v1.0.0)* | Dogfooding; prove the manifest. Core keeps only Bash | M |
| ✅ | Core installer (download, verify, unpack, activate, uninstall) *(v1.0.0)* | `server/plugins.go`, `/_/api/plugins/*` endpoints, job WebSocket reuse | L |
| ✅ | Static registry generator + Pages publish workflow *(v1.0.0)* | A Go or Node script run by GitHub Actions | M |
| ✅ | Extensions panel in the UI *(v1.0.0)* | Browse, install, update, remove, permissions dialog | M |
| ✅ | First-run wizard *(v1.0.0)* | "Core only" on first launch, suggested bundles (Web, Systems, Data science, Logic) | S |
| ✅ | sha256 + optional ed25519 signature of `index.json` (instead of minisign) *(v1.0.0)* | Public key via `PG_REGISTRY_PUBKEY`; key rotation doc still to write | M |
| ✅ | Language plugin scaffolder `make plugin-new` *(v1.0.0)* | Generates manifest, Dockerfile, catalog entry, test | S |
| 🟠 | Theme and template plugins | No JS, lowest risk, good first community contributions | M |
| 🟠 | UI plugin runtime: iframe sandbox + RPC bridge + contribution points | Core of the extension story | L |
| ✅ | Offline mode and custom registry URL *(v1.0.0)* | Air-gapped installs | S |
| 🟡 | Auto-update policies and rollback | Keep N previous versions | M |
| ✅ | Sigstore keyless verification *(v1.0.0)* | Provenance attestations for CI builds | M |
| 🟡 | Bundles / meta-plugins ✅ *partly in v1.0.0: first-run bundles* | One click installs a set (`bundle-web` = Node + Deno + PHP) | S |
| 🟡 | Plugin dev mode | `PG_PLUGIN_DEV=/path` hot-reloads a local plugin, console in the panel | M |
| ✅ | Registry web page on Pages *(v1.0.0)* | Human-friendly catalog with screenshots, search | M |
| 🟢 | Ratings / usage stats (opt-in) | Only anonymous counts from the registry, never from the core | M |
| 🟢 | Third-party registries | Add URL with a trust prompt | S |

---

## 4. 🧪 Language plugin catalog (target 30+)

RAM = estimated default memory limit of the sidecar (cgroup). 🪶 = light (image under ~200 MB and RAM ≤ 256 MB).

| Language | Base image | Tools | Dependencies | RAM | Light |
|---|---|---|---|---|---|
| **Prolog (SWI-Prolog)** ⭐ | `swipl:stable` (Debian slim) | `swipl`, REPL, `plunit`, `swipl -g main`, `pldoc` | `pack_install`, local packs in `/cache/swipl` | 256 MB | 🪶 |
| Prolog (Scryer, Trealla) | Rust build / Alpine | `scryer-prolog`, `tpl` for fast ISO Prolog | libraries bundled | 128 MB | 🪶 |
| Node.js | `node:22-slim` | npm, pnpm, tsx, TypeScript | npm/pnpm | 512 MB | |
| Bun | `oven/bun` | runtime, bundler | bun install | 512 MB | |
| Deno (TypeScript) | `denoland/deno` | `deno run/test/fmt/lint` | `npm:` / `jsr:` imports | 512 MB | |
| Python | `python:3.13-slim` | uv, pip | PEP 723, uv | 512 MB | |
| Java (+ Kotlin script) | `eclipse-temurin:21` | JBang, Maven | JBang `//DEPS`, Maven | 1024 MB | |
| Go | `golang:1.23` | go, gopls optional | go mod | 512 MB | |
| Rust | `rust:slim` | rustc, cargo, clippy, rustfmt | cargo | 1024 MB | |
| C / C++ | `gcc` / Debian | gcc, g++, clang-format, CMake, make, gdb | Conan / vcpkg optional | 512 MB | |
| PHP | `php:8.3-cli` | Composer | Composer | 256 MB | 🪶 |
| Ruby | `ruby:3.3-slim` | Bundler | Bundler | 256 MB | 🪶 |
| .NET | `mcr.microsoft.com/dotnet/sdk:8.0` | `csrun`, dotnet CLI | NuGet | 1024 MB | |
| Lua / LuaJIT | `alpine` + lua | lua 5.4, luajit, luarocks | LuaRocks | 64 MB | 🪶 |
| **Haskell** | `haskell:9` | GHC, cabal, stack, ghci | Hackage via cabal/stack | 1536 MB | |
| **OCaml** | `ocaml/opam` | opam, dune, utop | opam | 768 MB | |
| **Elixir** | `elixir:1.17-slim` | mix, iex | Hex | 512 MB | |
| **Erlang** | `erlang:27-slim` | erl, rebar3 | rebar3 / Hex | 384 MB | |
| **Clojure** | `clojure:temurin` + babashka | clj, deps.edn, babashka (`bb`) | deps.edn, Clojars | 1024 MB (bb alone: 128 MB 🪶) | |
| **Scala** | Temurin + scala-cli | scala-cli, sbt optional | `//> using dep` | 1280 MB | |
| **Kotlin (native kotlinc)** | Temurin + kotlinc | kotlinc, kotlin REPL, kscript | Maven / Gradle | 1024 MB | |
| **Swift** | `swift:slim` | swift, SwiftPM | SwiftPM | 1024 MB | |
| **Zig** | `alpine` + zig tarball | zig build/run/test | `build.zig.zon` | 256 MB | 🪶 |
| **Nim** | `nimlang/nim:alpine` | nim, nimble | nimble | 256 MB | 🪶 |
| **Crystal** | `crystallang/crystal:alpine` | crystal, shards | shards | 512 MB | |
| **Dart** | `dart:stable` | dart run/test/format | pub | 512 MB | |
| **R** | `r-base` / `rocker/r-ver` | Rscript, R console, renv | CRAN / renv | 768 MB | |
| **Julia** | `julia:1.11` | julia REPL, Pkg | Pkg | 1024 MB | |
| **Perl** | `perl:slim` | perl, cpanm | cpanm / carton | 128 MB | 🪶 |
| **Racket / Scheme** | `racket/racket` (+ Chibi/Guile option) | racket, raco | raco pkg | 384 MB | |
| **Common Lisp** | `clfoundation/sbcl` | SBCL, Quicklisp, ASDF | Quicklisp | 512 MB | |
| **Fortran** | Debian + `gfortran` | gfortran, fpm | fpm | 256 MB | 🪶 |
| **COBOL** | Debian + `gnucobol` | `cobc -x`, GnuCOBOL | copybooks | 256 MB | 🪶 |
| **Ada** | Debian + `gnat` | gnatmake, gprbuild, alire | Alire | 512 MB | |
| **Assembly** | Debian + `nasm` | nasm, ld, gdb, objdump (x86-64; qemu-user for ARM/RISC-V) | none | 128 MB | 🪶 |
| **Elm** | Node slim + elm | elm make/repl | elm packages | 384 MB | |
| **Gleam** | `ghcr.io/gleam-lang/gleam` | gleam run/test (BEAM + JS targets) | Hex | 384 MB | |
| **V** | Debian + v | v run/test | vpm | 256 MB | 🪶 |
| **D** | `dlang2/dmd` / ldc | dmd, ldc2, dub | dub | 384 MB | |
| **Haxe** | `haxe` | haxe, hashlink, neko | haxelib | 384 MB | |
| **SQL (SQLite)** | Alpine + sqlite3 | sqlite3 shell, `.read` | none | 64 MB | 🪶 |
| **SQL (DuckDB)** | static `duckdb` binary | duckdb CLI, parquet/csv | extensions | 512 MB | |
| **SQL (PostgreSQL)** | `postgres:17-alpine` + psql | ephemeral PG instance per project | extensions | 512 MB | |
| **WebAssembly** | Alpine + wasmtime, wabt | wasmtime, wat2wasm, wasm-tools | cargo `wasm32-wasip1` target | 256 MB | 🪶 |
| **Brainfuck** (fun) | Alpine + `bf` (C, 20 lines) | interpreter + step debugger | none | 16 MB | 🪶 |
| Esoteric pack (fun) | Alpine | Befunge, Whitespace, Piet, LOLCODE | none | 32 MB | 🪶 |

### Plugin items

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| ✅ | **Prolog plugin (SWI-Prolog)** *(v1.0.0)* | Showcase language: file run via `swipl -q -g main -t halt {file}`, `.pl`/`.pro`/`.plt`, pack install, plunit, `?-` REPL terminal, CodeMirror legacy mode | M |
| 🔴 | Prolog query console (see §5.5) | Interactive `?-` with solution paging, no terminal needed | M |
| 🟠 | Prolog extras: Scryer/Trealla alternative runtime (`.alllang.json` choice `"prolog": "scryer"`), `tabling`, CLP(FD) examples, tau-prolog in the browser for zero-RAM runs | Lightweight, ISO-oriented options | M |
| 🟠 | Wave 1 (light and popular): Zig, Perl, Elixir, Haskell, Dart, Kotlin, Swift, SQLite ✅ *partly in v1.0.0: Perl, Dart, Swift, SQL; Kotlin via the Java plugin* | High demand, simple Dockerfiles | M each |
| 🟡 | Wave 2: OCaml, Clojure, Scala, Julia, R, Racket, Common Lisp, Erlang, Crystal, Nim ✅ *partly in v1.0.0: Julia, R* | Needs dep cache layout per tool | M each |
| 🟡 | Wave 3 (retro and niche): Fortran, COBOL, Ada, Assembly, D, V, Haxe, Elm, Gleam ✅ *partly in v1.0.0: Fortran, COBOL, Ada, Assembly* | Mostly apt-based images | S–M each |
| 🟡 | SQL playgrounds (SQLite, DuckDB, PostgreSQL) ✅ *partly in v1.0.0: SQLite, DuckDB; no table viewer yet* | Table viewer UI plugin (§5.4) | M |
| 🟢 | WebAssembly + Brainfuck + esoteric pack | Demo value, very small | S |
| ✅ | Multi-arch images (amd64 + arm64) for all of the above *(v1.0.0)* | Apple Silicon, Raspberry Pi | M |
| ✅ | Per-language "hello world" and "project" templates *(v1.0.0)* | Included in each plugin; enables the CI smoke test | S |

---

## 5. 🎁 Miscellaneous plugins

Everything below ships as a plugin (types: `ui`, `tool`, `theme`, `template`). 🔌 = needs language container access.

### 5.1 Source control

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🔴 | **Git panel** | Status, stage/unstage, commit, diff (side by side and inline), branches, log graph, blame gutter, stash; runs `git` in the core | L |
| 🟠 | Git credentials helper | Per-host PAT stored encrypted in the workspace config; SSH agent forwarding optional | M |
| 🟡 | Merge conflict resolver | 3-way view with accept ours/theirs/both | M |
| 🟢 | GitHub/GitLab integration | List PRs/issues, open in browser, create Gist (see 5.8) | M |

### 5.2 Language intelligence 🔌

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟠 | **LSP bridge** | Language server runs in the language container, WebSocket/stdio proxy through the core, CodeMirror LSP client for completion, hover, go-to-definition, rename, diagnostics. **RAM control:** off by default, per-language toggle, memory limit and idle shutdown of the server, status bar item showing its RSS | L |
| 🟠 | Formatters | prettier, black/ruff format, gofmt, rustfmt, clang-format, google-java-format, php-cs-fixer, rubocop, mix format; "format on save" setting | M |
| 🟠 | Linters | eslint, ruff, clippy, golangci-lint, shellcheck, hadolint; problems panel + gutter marks | M |
| 🟡 | **Debugger (DAP)** | Breakpoints, step, variables, call stack via debugpy, delve, JDWP, lldb, node inspector; UI panel | L |
| 🟡 | Test runner with results view | Detect JUnit, pytest, go test, cargo test, jest/vitest, PHPUnit, RSpec, dotnet test; tree of results, re-run failed, click to jump to failure | L |
| 🟡 | Code coverage overlay | Gutter coloring from lcov/coverage.py/jacoco | M |
| 🟢 | Outline / symbols view | Via LSP or ctags | S |

### 5.3 Run and analysis

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟠 | **Per-run memory/CPU graph** | Sparkline of RSS and CPU per run from the existing watchdog samples; peak, duration, exit state, history of last N runs | M |
| 🟠 | **Multi-language benchmark comparer** | Same algorithm (fib, sieve, nbody...) in N languages; runs each N times, reports time, peak RAM, bar charts; ships a curated benchmark set | L |
| 🟡 | Profiler / flamegraph | `perf`, py-spy, async-profiler, pprof, cargo-flamegraph; SVG viewer | L |
| 🟡 | **Assembler explorer (godbolt-like)** | Split view: source left, assembly right with line mapping and color highlight; compilers gcc/clang/rustc/go/zig/javap/ghc; optimization flags; diff two compilers | L |
| 🟡 | WASM preview | Compile Rust/C/Zig/AssemblyScript to wasm and run in an iframe; wat viewer | M |
| 🟢 | Complexity estimator | Run with growing inputs and fit O(n) curve | M |

### 5.4 Documents and diagrams

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟠 | Markdown preview | Live split preview, math (KaTeX), task lists, GitHub flavour | S |
| 🟠 | Mermaid / PlantUML / Graphviz / D2 viewer | Render in the sandbox or in a tool container; export SVG/PNG | M |
| 🟡 | Image / SVG viewer | Zoom, pan, checkerboard, dimensions; SVG source toggle | S |
| 🟡 | PDF viewer | pdf.js in sandbox | S |
| 🟡 | CSV/TSV/Parquet table viewer | Sort, filter, plot quick charts | M |
| 🟢 | Hex viewer | For binaries and assembly output | S |

### 5.5 Notebooks and consoles 🔌

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟠 | **Prolog query console** | `?-` prompt over a persistent `swipl` toplevel; `;` for next solution, pretty-printed bindings, trace/spy toggle, load current file with one click | M |
| 🟡 | **Multi-language notebooks** | `.alllang.nb` (and `.ipynb` import/export); cells in any installed language with a persistent kernel (REPL protocol per language); rich output (tables, images, HTML) | L |
| 🟡 | REPL panel for any language | Python, node, irb, ghci, utop, iex, clj, julia... using the language's own REPL | S |
| 🟢 | Scratchpad | Throw-away buffer that runs instantly without creating a file | S |

### 5.6 Web and data

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟠 | **REST client** | `.http` / `.rest` files (VS Code REST Client syntax), variables, environments, response viewer with JSON tree; runs requests from the core | M |
| 🟡 | **Database browser** | SQLite file explorer, Postgres/MySQL connections, query editor with result grid, schema tree, export CSV | L |
| 🟡 | Docker Compose viewer | Parse `docker-compose.yml`, show services, ports, status; start/stop through the socket proxy | M |
| 🟡 | WebSocket / GraphQL / gRPC client | Same panel family as the REST client | M |
| 🟢 | HTTP mock server | Spin up a stub from an OpenAPI file | M |

### 5.7 Productivity tools

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟠 | Snippets manager | Per-language snippets with tab stops, import VS Code snippet JSON | S |
| 🟠 | Vim / Emacs keybindings | `@replit/codemirror-vim` and emacs keymap, toggle in status bar | S |
| 🟡 | **Regex tester** | Live matches and groups; flavours JS, PCRE, Python, Go RE2, Java, Rust (run in the real runtime) | M |
| 🟡 | JSON / YAML / TOML / XML tools | Format, validate, convert, JSONPath/jq/yq query, diff; base64, URL, JWT decode, hashes | S |
| 🟡 | Diff tool | Compare two files, two tabs, or file vs git HEAD | S |
| 🟡 | TODO / FIXME collector | Aggregate in a panel from ripgrep | S |
| 🟢 | Pomodoro timer | Status bar timer with notifications | S |
| 🟢 | Calculator and unit converter | In the palette | S |
| 🟢 | Color picker / contrast checker | Inline swatches in CSS/SVG | S |

### 5.8 Collaboration and sharing

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟡 | **Real-time collaboration** | Yjs CRDT over a WebSocket relay in the core; shared cursors, presence, follow mode; per-file rooms with invite tokens | L |
| 🟡 | **Public read-only snippet link** | Share a file or selection as a signed immutable link with expiry; optional "run" disabled by default | M |
| 🟡 | Export to GitHub Gist | Needs a user token, one-way push | S |
| 🟢 | Embed widget | `<iframe>` of a read-only snippet for blog posts | M |

### 5.9 Search and navigation

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟡 | Code search without cloud services | Local index (trigram or ctags + ripgrep), symbol search across the workspace, "find references" without a language server | M |
| 🟢 | Semantic bookmarks | Mark lines, jump list, notes | S |

### 5.10 Learning and practice

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟡 | **Exercism integration** | Download exercises with the Exercism CLI in the language container, run tests, submit | M |
| 🟡 | **Advent of Code helper** | Session cookie stored locally, fetch input, template per day, timing of part 1/2, leaderboard-free | M |
| 🟡 | Katas / challenges pack | Offline set of small exercises with test cases per language (FizzBuzz to graph search) | M |
| 🟢 | Rosetta-style comparer | Show the same task in 5 languages side by side | M |
| 🟢 | Learning tracks | Guided mini-courses as template plugins ("Prolog in 20 steps") | M |

### 5.11 Themes and look

| Pri | Plugin | Idea | Effort |
|---|---|---|---|
| 🟠 | Theme pack | Solarized, Dracula, Nord, Gruvbox, One Dark, GitHub, high-contrast, colorblind-safe | S |
| 🟡 | Icon packs | File icons by extension | S |
| 🟡 | Font pack | JetBrains Mono, Fira Code ligatures, bundled locally (no CDN) | S |
| 🟢 | Custom theme editor | Live tweaks, export as theme plugin | M |

---

## 6. 🛠️ Other axes

### 6.1 🔐 Security

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| 🔴 | **Socket proxy** for the Docker API | The core mounts `docker.sock` (root-equivalent). Put a filtering proxy (allowlist of endpoints, label-scoped containers, no privileged/host mounts) between core and daemon | M |
| 🔴 | Hardening defaults review | `--cap-drop ALL`, `no-new-privileges`, read-only rootfs where possible, seccomp profile, pids/ulimit caps per sidecar | S |
| 🟠 | **Rootless Docker / Podman** support | Remove the root-equivalent socket; document the compose variant; test cgroup v2 delegation | M |
| 🟠 | Login hardening | Rate limiting and lockout, secure cookie flags check, CSRF review, audit log | S |
| 🟠 | TOTP 2FA | RFC 6238 on top of the password, recovery codes | M |
| 🟠 | Disk quotas | Per-workspace/per-user size limit, warnings, `du` panel, prune caches | M |
| 🟡 | Multi-user mode | Users, per-user workspace dirs, per-user sidecars and quotas, admin role | L |
| 🟡 | OIDC / SSO | GitHub, Google, Keycloak, Authentik; group-to-role mapping | M |
| 🟡 | Stronger isolation runtimes | gVisor (`runsc`), Kata, Firecracker as selectable runtime per language for untrusted code | L |
| 🟡 | Network policy per sidecar | `none` / `proxy-only` / `full`; egress allowlist for package registries | M |
| 🟡 | Secrets store | Encrypted env vars injected into runs, masked in output | M |
| 🟢 | Fuzz and property tests for fs paths | Traversal, symlink races, unicode normalization, long paths (see 6.6) | S |
| 🟢 | Signed releases and SBOM | Cosign signatures and SPDX for core and images | S |

### 6.2 ⚡ Performance and RAM

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| 🟠 | Finer idle-stop | Per-language timeout, "stop when no session and no listening port", per-sidecar override in UI | S |
| 🟠 | **Pre-warm** | Start the last-used language container when its project opens; optional predictive warm-up | S |
| 🟠 | **AppCDS / CDS for Java** | Pre-built class-data archive for JDK and JBang to cut JVM startup; `-XX:TieredStopAtLevel=1` option, `-Xshare:auto` | S |
| 🟡 | Shared base images | Common base layer across language plugins (Debian slim + tini + bash) to cut disk and pull time | M |
| 🟡 | Lazy image pull | eStargz / `containerd` lazy pulling or zstd:chunked to start before the full image arrives | L |
| 🟡 | **CRIU checkpoint/restore** | Freeze idle sidecars to disk instead of stopping them; resume in ms with state | L |
| 🟡 | Memory advisor | Suggest limits from observed peak RSS per language; warn on sum of limits above host RAM | S |
| 🟡 | Compile cache | ccache, sccache, Gradle/Maven daemon off by default, incremental dirs in `/cache` | S |
| 🟢 | Build-time bundle splitting | Keep initial UI bundle below ~460 KB while adding features; per-plugin lazy chunks | M |

### 6.3 ✍️ UX

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| 🔴 | Settings UI | Editor, terminal, run, memory, theme settings with JSON schema; stored in `/workspace/.alllang/settings.json`; per-project override | M |
| 🔴 | Configurable keyboard shortcuts | Keybindings editor, import presets (VS Code, JetBrains, Vim) | M |
| 🟠 | Split editor | Side-by-side and grid editors, drag a tab to split | M |
| 🟠 | Minimap and breadcrumbs | Scroll overview, path/symbol breadcrumbs | S |
| 🟠 | **PWA offline** | Service worker caches the UI shell, installable on desktop/mobile, offline banner | M |
| 🟠 | Mobile / tablet layout | Responsive panels, touch toolbar (Tab, Esc, arrows), on-screen terminal keys | M |
| 🟡 | Workspaces / multiple projects | Switcher, recent projects, per-project open tabs and layout restored | M |
| 🟡 | File tree improvements | Drag-and-drop move, multi-select, git status colors, `.gitignore` dimming | M |
| 🟡 | Find & replace across files | Preview and apply replacements with undo | M |
| 🟡 | Output panel parsing | Problem matchers turn compiler output into clickable problems | M |
| 🟢 | Zen mode, tab pinning, sticky scroll | Small polish items | S |
| 🟢 | Onboarding tour | Short interactive walkthrough with a hello-world per language | S |

### 6.4 📈 Observability

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| 🟠 | `/metrics` Prometheus endpoint | Core RSS, per-sidecar RSS/CPU/limit/OOM count, sessions by state, run durations, install jobs; behind auth or a separate token | S |
| 🟡 | RAM and CPU history | Ring buffer on disk (24 h) with a chart in the Languages panel | M |
| 🟡 | Structured logs | JSON logs with levels, request ids; log viewer panel | S |
| 🟡 | Health and readiness endpoints | `/healthz`, `/readyz`, Docker `HEALTHCHECK` | S |
| 🟢 | Grafana dashboard | JSON shipped in `deploy/` | S |
| 🟢 | Audit trail | Who ran what and when (multi-user) | M |

### 6.5 📦 Distribution

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| ✅ | **Pre-built language images on GHCR** *(v1.0.0)* | Install in seconds instead of building (tens of minutes for some). Tags per version, install by digest; images are rebuilt only when their fingerprint changes (scheduled weekly rebuild still to do) | M |
| ✅ | Release pipeline *(v1.0.0)* | Tagged releases, changelog, core image on GHCR, multi-arch (amd64/arm64) | M |
| ✅ | **ARM support** *(v1.0.0)* | arm64 builds for core and all language images; QEMU-based CI plus native runners | M |
| 🟠 | Podman support and rootless compose | See 6.1; document `podman-compose` / quadlet | M |
| 🟡 | **Helm chart** | Kubernetes deployment (sidecars as pods via a Kubernetes backend, or DinD for a first step) | L |
| 🟡 | Kubernetes runtime backend | Replace Docker API calls by an interface with Docker and K8s implementations | L |
| 🟡 | One-line installer and update command | `curl … | sh` that checks prerequisites; `make upgrade` | S |
| 🟢 | Single-binary mode | Core + embedded UI + optional bundled plugins as a release asset | M |
| 🟢 | Homebrew / Nix / Unraid / TrueNAS templates | Easier home-lab adoption | S |

### 6.6 ✅ Quality

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| ✅ | **e2e smoke test in CI** *(v1.0.0)* | Core + `lang-lua` installed by local build, hello over WebSocket (`.github/scripts/e2e.sh`) | M |
| 🔴 | **Playwright e2e in CI** | Login, open file, run Java/Python, kill, upload, port proxy; run against the compose stack | M |
| 🔴 | Go unit/integration coverage | Extend `app_test.go` and `detect_test.go`; Docker API mock; coverage gate | M |
| 🟠 | Fuzzing of fs paths | Go native fuzzing on path cleaning, symlink resolution, archive extraction (zip-slip), upload names | S |
| 🟠 | Load tests | k6/vegeta: N parallel sessions, WS fan-out, memory watchdog accuracy, kill reliability | M |
| 🟠 | Lint and static analysis | `golangci-lint`, `govulncheck`, `eslint`/`tsc --strict`, `trivy` on images | S |
| ✅ | Dependency updates *(v1.0.0)* | Renovate/Dependabot for Go, npm, Docker base images | S |
| 🟡 | Visual regression | Screenshot diffs for the main layouts and themes | M |
| 🟡 | Accessibility audit | Keyboard navigation, ARIA roles, contrast, screen-reader labels | M |
| 🟢 | Chaos tests | Kill the daemon, fill the disk, OOM a sidecar, check recovery | M |

### 6.7 📚 Docs and community

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| 🟠 | Plugin author guide | Manifest reference, extension API reference, tutorials ("your first language plugin in 15 minutes") | M |
| 🟠 | Issue / PR templates, labels, `good first issue` | Community onboarding | S |
| 🟠 | Docs site on GitHub Pages | Same Pages site as the registry: docs, plugin catalog, API reference | M |
| 🟡 | Demo mode | Public read-only demo with strict limits, or a recorded demo GIF/video | M |
| 🟡 | Architecture decision records | `docs/adr/` for key decisions (plugins, sandbox, runtime) | S |
| 🟢 | Code of conduct, governance, roadmap voting | Discussions board | S |

### 6.8 🌍 Internationalization

| Pri | Item | Why / idea | Effort |
|---|---|---|---|
| 🟠 | i18n framework in the UI | Message catalogs (ICU-lite), language switcher in Settings, key extraction script, fallback chain | M |
| 🟠 | Languages: English, French (existing), then Spanish, German, Portuguese (BR), Italian, Japanese, Chinese (Simplified), Russian, Arabic (RTL) | Community-contributed catalogs through PRs | S per language |
| 🟡 | Plugin i18n | `i18n` block in manifests and translation files in UI plugins | S |
| 🟡 | Locale-aware formatting | Dates, numbers, sizes | S |
| 🟢 | RTL layout support | Mirrored panels and terminal exceptions | M |

---

## Suggested sequencing

1. ✅ **Foundations (v1.0.0):** plugin spec and manifest, languages extracted into plugins, GHCR multi-arch images, release pipeline. Still open: socket proxy, settings UI, Playwright CI.
2. ✅ **Value (v1.0.0):** version manager with `.alllang.json` + detection, Extensions panel, first-run wizard, Prolog plugin and 27 language plugins, terminal access per language, ARM. Still open: Git panel, formatters/linters, persistent terminals (tmux-like), PWA.
3. **Depth (Later):** LSP, DAP, notebooks, godbolt-like explorer, benchmark comparer, multi-user + OIDC, collaboration, CRIU, Helm.
4. **Fun (Nice to have):** esoteric languages, Pomodoro, katas, learning tracks, theme editor.
