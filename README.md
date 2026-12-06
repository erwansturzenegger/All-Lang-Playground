**English** | [Français](README.fr.md)

# allLang Playground

> A lightweight, fast, self-hosted web IDE to **write, build, run and test code in 12 languages**: each language lives in its own on-demand container, with a real memory limit and a kill button that actually works.

[🌐 Website](https://erwansturzenegger.github.io/All-Lang-Playground/) · [🗺️ Roadmap](ROADMAP.md)

![Running a Java file](docs/screenshot-run.png)

## Why

Online IDEs are either heavy (server-side VS Code, ~300 MB+ of RAM before you type a line) or limited to a single language. allLang Playground aims for the opposite:

- **The core uses ~10 MB of RAM** (a static Go binary) and serves the UI, the API, the terminals and the port proxy.
- **One container per language, only when needed.** No need for a JVM to run JS: each toolchain is a separate image you install in one click from the UI, and its container stops by itself after 10 minutes of inactivity.
- **Fast**: a run starts in ~170–330 ms once the language is installed (Java included).
- **Controlled memory**: kernel (cgroup) limit per language, optional per-run limit, explicit `OOM` state, reliable kill of the whole process tree.

## Features

- **CodeMirror 6** editor: tabs, lazy-loaded syntax highlighting for ~25 languages, search, multi-cursor, autosave.
- **xterm.js terminals**: one per run, plus free terminals in any language, resizable.
- **Run with one shortcut** (`Ctrl/Cmd+Enter`): the command is detected (single file or project with `pom.xml`, `package.json`, `Cargo.toml`, `go.mod`, `*.csproj`...) and stays editable.
- **Zero-config dependency management**: JBang `//DEPS` for Java, PEP 723 + `uv` for Python, npm/pnpm, go mod, cargo, composer, bundler, NuGet, with shared, persistent caches.
- **Port proxy**: an app listening on `8080` is reachable at `https://your-domain/8080/` (or `https://8080.your-domain/`), with a built-in preview.
- **Languages** (install, uninstall, start, stop, RAM limit), **Processes** (RSS, CPU, kill) and **Ports** panels.
- **Quick open** (`Ctrl+P`), **command palette** (`Ctrl+Shift+P`), **global search** (`Ctrl+Shift+F`, ripgrep).
- **Upload of files and whole folders** (drag and drop or button, tree preserved), download of files or folders as `.tar.gz`.
- Status bar with live RAM usage (core + each language).
- Initial bundle ~460 KB, no framework, no external font or CDN.

| Language | Included tools |
|---|---|
| 🟩 Node.js 22 | npm, pnpm, tsx, TypeScript |
| 🥟 Bun · 🦕 Deno | native runtimes |
| 🐍 Python 3.13 | uv, pip |
| ☕ Java 21 (+ Kotlin) | Temurin JDK, JBang, Maven |
| 🐹 Go 1.23 | |
| 🦀 Rust | rustc, cargo |
| ⚙️ C / C++ | gcc/g++, make, CMake, gdb, clang-format |
| 🐘 PHP 8.3 | Composer |
| 💎 Ruby 3.3 | Bundler |
| 🟪 .NET 8 | SDK, `csrun` for standalone `.cs` files |
| 🌙 Lua 5.4 | |
| 🐚 Bash | built into the core, nothing to install |

## Quick start

Requirements: Docker (Engine 24+, cgroup v2) and Docker Compose.

```bash
git clone https://github.com/erwansturzenegger/All-Lang-Playground.git && cd All-Lang-Playground
cp .env.example .env
# edit .env: PG_PASSWORD (≥ 8 characters) and PG_SECRET (openssl rand -hex 32)
make up            # build + start the core on http://127.0.0.1:7000
```

Open http://127.0.0.1:7000, sign in, then install the languages you want from the **Languages** panel. You can also pre-build them with `make langs` (all) or `make lang L=java` (a single one).

Other commands: `make down`, `make logs`, `make build`, `make dev` (frontend in watch mode + `go run`, see the `Makefile`).

### Production deployment

Put the core behind an HTTPS reverse proxy. Ready-to-use examples are provided: [`deploy/Caddyfile`](deploy/Caddyfile) and [`deploy/nginx.conf`](deploy/nginx.conf) (WebSockets and streaming included). For the port subdomain mode (`8080.code.example.com`), set `PG_DOMAIN` and use a wildcard DNS record + certificate.

## Architecture

```
browser ──HTTPS──> reverse proxy ──> pg-core :7000  (Go binary, ~10 MB RAM)
                                       │ embedded UI + API + WebSockets + port proxy
                                       │ drives Docker via /var/run/docker.sock
                                       │ volumes: /workspace (code), /cache (m2, npm, uv, cargo...)
                                       ▼
              sidecar containers, one per language, created on demand
              alllang-sc-java   alllang-sc-python   alllang-sc-node ...
                --network container:pg-core   same localhost → /8080/ works out of the box
                --pid container:pg-core       the core sees and kills every process
                --memory N                    real kernel RAM limit per language
```

- Runs go through the Docker Engine API (exec + hijack): **no client process** stays in the core during a run.
- Each session is tagged with `PG_SESSION=<id>` in its environment: the core finds all of its processes via `/proc` for memory, CPU and kill (SIGTERM, then SIGKILL after 2 s).
- Details, REST/WebSocket API and catalog format: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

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
| Per-run limit (the "MB" field of the run bar) | 1 s watchdog on the session's cumulative RSS |
| Stop after inactivity (`PG_IDLE_STOP_MIN`, 10 min) | the language container is removed, the caches stay |
| JVM | `jrun` starts with `-XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxRAMPercentage=75` (overridable via `PG_JVM_OPTS`) |
| .NET / Node | `DOTNET_gcServer=0`, capped heap; `--max-old-space-size` |

## Dependencies per language

Rule: if a marker file (`pom.xml`, `package.json`, `Cargo.toml`...) exists when walking up the directories, the project command runs in the marker's folder; otherwise the file is run on its own. A `.alllang.json` file (`{"lang":"java","command":"..."}`) in a folder forces the command.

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

## Port proxy

- **By path**: `https://code.example.com/8080/` (prefix stripped, `X-Forwarded-Prefix` header). Apps that generate absolute paths (`/static/app.js`) may break; a `Referer`-based fallback catches some of them.
- **By subdomain** (if `PG_DOMAIN` is set): `https://8080.code.example.com/`, with no rewriting at all, compatible with every app.

## Adding a language

1. `langs/<id>/Dockerfile`: official Debian bookworm (slim) base, `bash git curl ca-certificates procps`, caches under `/cache/<tool>`, `WORKDIR /workspace`, no blocking `ENTRYPOINT`/`CMD`.
2. An entry in `langs/catalog.json` (`id, name, icon, description, defaultMemMB, extensions, versionCmd, env, fileRun, projectRun, shell`; placeholders `{file} {name} {path} {dir}`).
3. `make lang L=<id>`, then test from the UI. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

![Languages panel](docs/screenshot-langs.png)

## Roadmap

See [`ROADMAP.md`](ROADMAP.md) for what is planned next. A demo and overview are available on the [project website](https://erwansturzenegger.github.io/All-Lang-Playground/).

## License

[MIT](LICENSE). Third-party components (bundled libraries, base images, toolchains) keep their own licenses: the full inventory is in [`THIRD_PARTY.md`](THIRD_PARTY.md). The UI also offers a "Third-party licenses" link that shows the full texts of the bundled licenses.

This project is not affiliated with any of the vendors of the languages and tools mentioned. Names and logos belong to their respective owners.
