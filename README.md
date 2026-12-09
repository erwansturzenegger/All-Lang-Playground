**English** | [Français](README.fr.md)

<p align="center"><img src="docs/assets/banner.svg" alt="allLang Playground" width="880"></p>

<p align="center">

[![Release](https://img.shields.io/github/v/release/erwansturzenegger/All-Lang-Playground?style=flat-square&color=2e9e6a)](https://github.com/erwansturzenegger/All-Lang-Playground/releases/latest) [![CI](https://img.shields.io/github/actions/workflow/status/erwansturzenegger/All-Lang-Playground/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/erwansturzenegger/All-Lang-Playground/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-2e9e6a?style=flat-square)](LICENSE) ![Languages](https://img.shields.io/badge/languages-25-2e9e6a?style=flat-square) ![Platforms](https://img.shields.io/badge/platform-amd64%20%7C%20arm64-6b7c80?style=flat-square)

</p>

> A lightweight, fast, self-hosted web IDE to **write, build, run and test code in 25 languages**: each language lives in its own on-demand container, with a real memory limit and a kill button that actually works.

[Website](https://erwansturzenegger.github.io/All-Lang-Playground/) · [Releases](https://github.com/erwansturzenegger/All-Lang-Playground/releases) · [Roadmap](ROADMAP.md) · [Plugin spec](docs/PLUGINS.md)

![Running a Java file](docs/screenshot-run.png)

## Why

Online IDEs are either heavy (server-side VS Code, ~300 MB+ of RAM before you type a line) or limited to a single language. allLang Playground aims for the opposite:

- **The core uses ~10 MB of RAM** (a static Go binary) and serves the UI, the API, the terminals and the port proxy.
- **Core only by default.** A fresh install contains just the core (Bash). Every language is a plugin, installed in one click (or from the first-run wizard) as a pre-built image, and its container stops by itself after 10 minutes of inactivity.
- **Fast**: a run starts in ~170–330 ms once the language is installed (Java included).
- **Controlled memory**: kernel (cgroup) limit per language, optional per-run limit, explicit `OOM` state, reliable kill of the whole process tree.

## Features

- **A desktop-class workbench in a browser tab**: a menu bar (File, Edit, Selection, View, Go, Run, Terminal, Window, Help) where every command shows its shortcut, context menus everywhere, a command center, native dialogs and a Settings window (appearance, accent color, editor, run defaults and **rebindable keyboard shortcuts**). Shortcuts and dialog button order follow the operating system (`⌘` on macOS, `Ctrl` elsewhere); in full screen the browser hands over `Ctrl/⌘+W`, `N` and `T` too.
- **Run configurations**: run the current file with zero setup, or save named configurations (file or command, language and version, working directory, arguments, environment variables, memory limit) for this browser or for the workspace in `.alllang/run.json`. The run control in the title bar shows the running time and the exit status.
- **CodeMirror 6** editor: tabs, lazy-loaded syntax highlighting, search, multi-cursor, autosave.
- **Explorer**: natural sort (`#2` before `#10`), multi-selection (`Ctrl/Cmd+click`, `Shift+click`, `Ctrl+A`), cut/copy/paste/duplicate, drag and drop (hold `Ctrl` to copy), download a selection as `.tar.gz`, **Format** (`Shift+Alt+F`) with the formatter of each language, automatic refresh when files change on disk (open files reload too).
- **Run with one shortcut** (`Ctrl/Cmd+Enter`): the command is detected (single file or project with `pom.xml`, `package.json`, `Cargo.toml`, `go.mod`, `*.csproj`...) and stays editable.
- **Debugger** (`F5`, Python, Node.js and TypeScript): breakpoints in the gutter (`F9`) with conditions, hit counts and logpoints, step over/into/out (`F10`, `F11`, `Shift+F11`), variables you can change while paused, watch expressions, call stack, exception breakpoints, a debug console and values on hover. Built on the Debug Adapter Protocol, so more languages can follow.
- **Language version manager**: pick a version from the status bar or the Run menu, per file or per project. See [Language versions](#language-versions).
- **Terminals** (xterm.js): one per run plus free terminals in any language container, **Terminal here** per language from the explorer, reattach after a page reload, search (`Ctrl/Cmd+F`, regex and case toggles), rename a tab (double-click), copy/paste (`Ctrl+Shift+C/V`, context menu), clickable `file:line:col` and URL links.
- **Extensions panel** and **first-run wizard**: install, update and remove languages from a static registry. See [Plugins](#plugins).
- **Zero-config dependency management**: JBang `//DEPS` for Java, PEP 723 + `uv` for Python, npm/pnpm, go mod, cargo, composer, bundler, NuGet and more, with shared, persistent caches.
- **Port proxy**: an app listening on `8080` is reachable at `https://your-domain/8080/` (or `https://8080.your-domain/`), with a built-in preview.
- **Languages**, **Processes** (RSS, CPU, kill) and **Ports** panels.
- **Quick open** (`Ctrl+P`, `>` for commands, `:` for a line), **command palette** (`F1` or `Ctrl+Shift+P`), **global search** (`Ctrl+Shift+F`, ripgrep).
- Editor: language-aware completion (keywords, built-ins and snippets for about 30 languages), a full context menu (line, selection, transform and folding submenus), word wrap (`Alt+Z`) and zoom (`Ctrl+=`/`Ctrl+-`). Switch tabs with `Alt+PageDown`/`Alt+PageUp` (browsers keep `Ctrl+Tab` for themselves).
- **Upload of files and whole folders** (drag and drop or button, tree preserved), download of files or folders as `.tar.gz`.
- Status bar with live RAM usage (core + each language), cursor position, indentation, language and version, and a notification history.
- No framework, no external font or CDN; the initial bundle stays under 500 KiB (checked in CI).

### Languages

25 language plugins: the TIOBE top 30 (December 2026) that can run as free Linux containers, plus Prolog. Bash is built into the core. The table is generated from [`plugins/*/manifest.json`](plugins/); versions are **release lines** (each image tracks the latest minor/patch of its line), the default is the one used when nothing else is chosen.

| Language | Available versions | Default | TIOBE rank |
|---|---|---|---|
| Python | 3.15, 3.14, 3.13, 3.12 | 3.14 | 1 |
| C / C++ | 15, 14, 13 | 15 | 2 |
| Java | 25, 21, 17, 11 | 25 | 3 |
| .NET (C#) | 11, 10 | 10 | 5 |
| Bun | 1 | 1 | 6 |
| Deno | 2 | 2 | 6 |
| Node.js | 26, 24, 22 | 24 | 6 |
| SQL | latest | latest | 8 |
| Rust | stable, beta, nightly | stable | 9 |
| PHP | 8.5, 8.4, 8.3 | 8.5 | 10 |
| Visual Basic .NET | 10, 8 | 10 | 11 |
| Go | 1.27, 1.26 | 1.27 | 13 |
| MATLAB (GNU Octave) | 9, 7 | 9 | 14 |
| Perl | 5.42, 5.40 | 5.42 | 15 |
| Swift | 6.2, 6.1 | 6.2 | 16 |
| Fortran | 14, 12 | 14 | 17 |
| Dart | 3 | 3 | 18 |
| Assembly | latest | latest | 19 |
| Object Pascal (Free Pascal) | 3.2 | 3.2 | 20 |
| Lua | 5.4, 5.1, luajit | 5.4 | 23 |
| Ada | 14, 12 | 14 | 24 |
| Objective-C | 14 | 14 | 29 |
| COBOL | 3.2 | 3.2 | 30 |
| Prolog | 11, 10 | 11 | — |
| Ruby | 4.0, 3.4, 3.3 | 4.0 | — |

Six top-30 languages are not offered because no free, self-hostable Linux runtime exists (Scratch, SAS, VB6, ABAP, VBScript, PL/SQL): see [`plugins/EXCLUDED.md`](plugins/EXCLUDED.md).

## Quick start

Requirements: Docker (Engine 24+, cgroup v2) and Docker Compose.

```bash
git clone https://github.com/erwansturzenegger/All-Lang-Playground.git && cd All-Lang-Playground
cp .env.example .env
# edit .env: PG_PASSWORD (≥ 8 characters) and PG_SECRET (openssl rand -hex 32)
PG_VERSION=1.0.0 docker compose up -d   # pre-built multi-arch core image from GHCR
```

Or build the core locally instead: `make up` (build + start).

The core listens on http://127.0.0.1:7000. Open it, sign in, and the **first-run wizard** offers "Core only" (default) or a set of bundles (web, systems, JVM, .NET, data, logic, scripting, mobile, legacy). You can change your mind at any time in the **Extensions** panel. Language images are pre-built and pulled by digest from GHCR (a few seconds to a minute); if no image exists for your architecture, or the registry is unreachable, they are built locally from the plugin's `Dockerfile` (`make plugins` pre-builds all of them, `make plugin P=java V=21` a single one).

Other commands: `make down`, `make logs`, `make build`, `make dev` (frontend in watch mode + `go run`, see the `Makefile`).

### Configuration

Set in `.env` (see `.env.example`) or the environment of the core:

| Variable | Default | Meaning |
|---|---|---|
| `PG_PASSWORD` | required | login password (≥ 8 characters) |
| `PG_SECRET` | random at each start | HMAC key of the session cookie (set it to stay signed in across restarts) |
| `PG_DOMAIN` | empty | enables the port subdomain mode |
| `PG_IDLE_STOP_MIN` | `10` | stop a language container after N idle minutes |
| `PG_VERSION` | `latest` | tag of the core image pulled by `docker-compose.yml` |
| `PG_PLUGIN_REGISTRY` | official registry on GitHub Pages | registry base URL; `file:///path/` for an offline mirror; `off` disables it (bundled plugins are then built locally) |
| `PG_REGISTRY_PUBKEY` | built-in key (release images) | base64 ed25519 public key of the registry; `index.json.sig` is mandatory whenever a key is known. Release images embed the official key; set another key for a custom registry, or `none` to disable the check |
| `PG_PREFER_BUILD` | `0` | `1` = always build language images locally instead of pulling them |

### Production deployment

Put the core behind an HTTPS reverse proxy. Ready-to-use examples are provided: [`deploy/Caddyfile`](deploy/Caddyfile) and [`deploy/nginx.conf`](deploy/nginx.conf) (WebSockets and streaming included). For the port subdomain mode (`8080.code.example.com`), set `PG_DOMAIN` and use a wildcard DNS record + certificate.

## Plugins

Every language is a plugin (`plugins/lang-<id>/`: manifest, Dockerfile, smoke test). The core downloads a **static registry** (`index.json`, published on GitHub Pages by each release, with a browsable [catalog page](https://erwansturzenegger.github.io/All-Lang-Playground/plugins.html)) and installs from it. Integrity: sha256 for every archive, images pulled **by digest**, keyless cosign signatures and build provenance on the images, and an optional ed25519 signature of the index checked against `PG_REGISTRY_PUBKEY`. Air-gapped? Mirror the registry and point `PG_PLUGIN_REGISTRY` to a `file:///` path. Full specification: [`docs/PLUGINS.md`](docs/PLUGINS.md).

## Language versions

- Several versions per language, each its own image (`alllang-<lang>:<version>`) and its own sidecar with its own memory limit. Only **release lines** are offered (Java `21`, Node `24`, Python `3.13`...); an image always contains the latest minor/patch of its line at build time. Rust offers `stable`, `beta` and `nightly`.
- A project can pin versions in a `.alllang.json` file: `{"versions": {"java": "17", "node": "22"}}` (nearest parent wins). **Run > Language Version for Project…** writes it.
- Existing files are detected too (`.tool-versions`, `.nvmrc`, `.python-version`, `pom.xml`, `go.mod`... depending on the language; see `versionFiles` in each manifest). `17.0.2` maps to the `17` line.
- Resolution order: the version of the run configuration (or the one chosen with **Run > Language for This File…**), `.alllang.json`, detected version file, then the language default. If the needed version is not installed, the IDE offers to install it.
- The **Languages** panel lists each version as a sub-row: install, uninstall, start, stop, RAM limit and default per version.

## Releases and verification

Releases are cut only by the **Release** workflow (manual). It publishes the core and language images on GHCR (multi-arch, reused when their content fingerprint is unchanged), signs and attests them, scans them with Trivy, attaches an SPDX SBOM per image and a `SHA256SUMS`, then creates the tag, the GitHub Release and deploys the registry and the website. Verify an image:

```bash
cosign verify ghcr.io/erwansturzenegger/alllang-core:1.0.0 \
  --certificate-identity-regexp 'https://github.com/erwansturzenegger/All-Lang-Playground/.github/workflows/release.yml@.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Details (provenance, checksums, optional index signing key): [`docs/RELEASING.md`](docs/RELEASING.md). The history is in [`CHANGELOG.md`](CHANGELOG.md).

## Architecture

```
browser ──HTTPS──> reverse proxy ──> pg-core :7000  (Go binary, ~10 MB RAM)
                                       │ embedded UI + API + WebSockets + port proxy
                                       │ drives Docker via /var/run/docker.sock
                                       │ volumes: /workspace (code), /cache (m2, npm, uv, cargo...)
                                       ▼
              sidecar containers, one per language, created on demand
              alllang-sc-java-21   alllang-sc-python-3.13   alllang-sc-node-24 ...
                --network container:pg-core   same localhost → /8080/ works out of the box
                --pid container:pg-core       the core sees and kills every process
                --memory N                    real kernel RAM limit per language
```

- Runs go through the Docker Engine API (exec + hijack): **no client process** stays in the core during a run.
- Each session is tagged with `PG_SESSION=<id>` in its environment: the core finds all of its processes via `/proc` for memory, CPU and kill (SIGTERM, then SIGKILL after 2 s).
- Details and REST/WebSocket API: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Plugin, version and registry contract: [`docs/PLUGINS.md`](docs/PLUGINS.md).

## Security — read before exposing

- **The Docker socket is mounted into the core, which is equivalent to root access on the host.** Anyone who can sign in to the IDE can run code and control the machine. This is a **personal / single-user** tool, not a multi-tenant sandbox.
- The core refuses to start without a password of at least 8 characters (unless `PG_INSECURE=1`, for local development only).
- Always put it behind HTTPS. By default the port is bound to `127.0.0.1` only.
- The port proxy is protected by the same authentication.
- To report a vulnerability, see [`SECURITY.md`](SECURITY.md).

## Memory management

| Mechanism | Effect |
|---|---|
| `mem_limit: 256m` on the core | the core itself uses ~10 MB |
| `--memory` per language (adjustable in the UI) | kernel limit; a run that exceeds it is killed → `OOM` state, the container survives |
| Per-run limit (the memory limit of a run configuration, or the default in Settings > Run) | 1 s watchdog on the session's cumulative RSS |
| Stop after inactivity (`PG_IDLE_STOP_MIN`, 10 min) | the language container is removed, the caches stay |
| JVM | `jrun` starts with `-XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxRAMPercentage=75` (overridable via `PG_JVM_OPTS`) |
| .NET / Node | `DOTNET_gcServer=0`, capped heap; `--max-old-space-size` |

## Dependencies per language

Rule: if a marker file (`pom.xml`, `package.json`, `Cargo.toml`...) exists when walking up the directories, the project command runs in the marker's folder; otherwise the file is run on its own. A `.alllang.json` file in a folder can force the command (`{"lang":"java","command":"..."}`, plus `"debug"` for the command started by **Debug**, which must contain `{port}`) and pin versions (`{"versions":{"java":"17"}}`).

**Run configurations** (the pop-up next to Run) are stored in the workspace in `.alllang/run.json`, so they can be committed with the project. `kind` is `file` (a file run with its detected command) or `command`; `path` and `cwd` are relative to the workspace; `env` sets environment variables for the run (up to 64; `TERM`, `COLUMNS`, `LINES` and `PG_SESSION` are reserved); `memLimitMB` is the per-run limit (0 = none).

```json
{
  "configs": [
    {
      "id": "api",
      "name": "API",
      "kind": "file",
      "path": "src/Main.java",
      "lang": "java",
      "version": "21",
      "cwd": "src",
      "args": "--port 8080",
      "env": { "LOG": "debug" },
      "memLimitMB": 512
    },
    { "id": "tests", "name": "Tests", "kind": "command", "command": "mvn test" }
  ]
}
```

| Language | Single file | Project (marker → command) | Caches |
|---|---|---|---|
| Java/Kotlin | `jrun F.java` (JBang): `//DEPS group:artifact:version` at the top of the file; jars in a neighboring `lib/` folder are added to the classpath | `pom.xml` → Maven, `build.gradle` → Gradle wrapper | `/cache/jbang`, `/cache/m2` |
| Python | `uv run f.py`; inline PEP 723 dependencies (`# /// script`) | `pyproject.toml` → `uv run {file}` | `/cache/uv` |
| Node | `node` / `tsx` | `package.json` → `npm start` | `/cache/npm`, `/cache/pnpm` |
| Bun / Deno | `bun f` / `deno run -A f` (`npm:` `jsr:` imports) | `package.json` → `bun run start`; `deno.json` → `deno task start` | `/cache/bun`, `/cache/deno` |
| Go | `go run f.go` | `go.mod` → `go run .` | `/cache/go` |
| Rust | `rustc -O` then run | `Cargo.toml` → `cargo run` | `/cache/cargo`, `/cache/cargo-target` |
| C/C++ | `gcc` / `g++ -std=c++20` | `CMakeLists.txt`, `Makefile` | — |
| PHP | `php f.php` | `composer.json` → `composer install && php {file}` | `/cache/composer` |
| Ruby | `ruby f.rb` | `Gemfile` → `bundle exec ruby {file}` | `/cache/gem` |
| .NET | `csrun f.cs` | `*.csproj` → `dotnet run` | `/cache/nuget` |
| Lua | `lua f.lua` | — | — |

Other languages: run commands, tools and caches are in each plugin's `manifest.json` and `README.md` under [`plugins/`](plugins/).

## Port proxy

- **By path**: `https://code.example.com/8080/` (prefix stripped, `X-Forwarded-Prefix` header). Apps that generate absolute paths (`/static/app.js`) may break; a `Referer`-based fallback catches some of them.
- **By subdomain** (if `PG_DOMAIN` is set): `https://8080.code.example.com/`, with no rewriting at all, compatible with every app.

## Adding a language

1. `make plugin-new P=<id>` scaffolds `plugins/lang-<id>/`: `manifest.json`, `Dockerfile` (`ARG VERSION`, official Debian trixie-based image, `bash git curl ca-certificates procps`, caches under `/cache/<tool>`, `WORKDIR /workspace`, no blocking `ENTRYPOINT`/`CMD`), `README.md` and a `test/hello.<ext>` smoke test with its `test/expected.txt`.
2. Fill in the manifest (name, icon, versions, extensions, run commands, tool licenses; schema in [`docs/PLUGINS.md`](docs/PLUGINS.md)).
3. `make plugin-test P=<id>` builds the image and runs the smoke test. CI validates the manifest and runs the same test.
4. Test from the UI, then see [`CONTRIBUTING.md`](CONTRIBUTING.md).

![Languages panel](docs/screenshot-langs.png)

## Roadmap

See [`ROADMAP.md`](ROADMAP.md) for what is planned next. A demo and overview are available on the [project website](https://erwansturzenegger.github.io/All-Lang-Playground/).

## License

[MIT](LICENSE). Third-party components (bundled libraries, base images, toolchains) keep their own licenses: the full inventory is in [`THIRD_PARTY.md`](THIRD_PARTY.md). The UI also offers a "Third-party licenses" link that shows the full texts of the bundled licenses.

This project is not affiliated with any of the vendors of the languages and tools mentioned. Names and logos belong to their respective owners.
