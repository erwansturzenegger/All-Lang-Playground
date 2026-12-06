**English** | [Français](THIRD_PARTY.fr.md)

# Third-party components and licenses

Inventory of everything allLang Playground uses, verified on **2026-12-06** from the manifests (`package-lock.json`, `go.mod`), the `LICENSE` files of the installed packages and the versions actually present in the built images (on arm64).

allLang Playground's own code is licensed under **MIT** (see [`LICENSE`](LICENSE)).

**All dependencies bundled in the software use permissive licenses (MIT, BSD-2-Clause, BSD-3-Clause).** None is copyleft. The GPL/LGPL components listed below are only found in the base Docker images, as separate, unmodified programs (see [Redistribution obligations](#redistribution-obligations)).

The full texts of the bundled licenses are generated on every build into `server/web/assets/THIRD_PARTY_LICENSES.txt`. In the UI, they open from the ⓘ button or the command palette ("Third-party licenses").

---

## 1. Bundled in the `alllang` binary (Go backend)

| Component | Version | License | Source |
|---|---|---|---|
| Go standard library (statically linked runtime) | 1.23 | BSD-3-Clause | https://go.dev/LICENSE |
| github.com/creack/pty | 1.1.24 | MIT — © 2011 Keith Rarick | https://github.com/creack/pty |
| github.com/gorilla/websocket | 1.5.3 | BSD-2-Clause — © 2013 The Gorilla WebSocket Authors | https://github.com/gorilla/websocket |

## 2. Bundled in the UI (JavaScript bundle)

Full production tree (`npm ls --omit=dev --all`): **47 packages, all MIT-licensed.**

| Family | Packages (version) | License | Author / source |
|---|---|---|---|
| CodeMirror 6 | `@codemirror/` autocomplete 6.20.4, commands 6.11.2, language 6.13.1, legacy-modes 6.5.5, lint 6.9.8, search 6.7.3, state 6.7.6, view 6.44.2 | MIT | Marijn Haverbeke & contributors — https://codemirror.net |
| CodeMirror languages | `@codemirror/lang-` cpp 6.0.3, css 6.3.1, go 6.0.1, html 6.4.12, java 6.0.2, javascript 6.2.5, json 6.0.2, markdown 6.5.3, php 6.0.2, python 6.2.1, rust 6.0.2, sql 6.10.0, xml 6.1.0, yaml 6.1.3 ; `@codemirror/streamparser` 6.0.0 | MIT | same |
| Lezer (parsers) | `@lezer/` common 1.5.7, highlight 1.2.5, lr 1.4.13, cpp 1.1.6, css 1.3.9, go 1.0.2, html 1.3.13, java 1.2.2, javascript 1.5.7, json 1.0.3, markdown 1.8.3, php 1.0.6, python 1.1.21, rust 1.0.3, xml 1.0.6, yaml 1.0.4 | MIT | Marijn Haverbeke — https://lezer.codemirror.net |
| CodeMirror utilities | `@marijn/find-cluster-break` 1.0.4, `crelt` 1.0.7, `style-mod` 4.1.5, `w3c-keyname` 2.2.8 | MIT | Marijn Haverbeke |
| xterm.js | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0, `@xterm/addon-web-links` 0.12.0, `@xterm/addon-webgl` 0.19.0 | MIT | The xterm.js authors — https://xtermjs.org |

Icons: SVGs drawn for this project, with Unicode emoji for languages. No font, no icon pack and no external CDN.

## 3. Build and development tools (not distributed)

| Tool | Version | License |
|---|---|---|
| esbuild | 0.28.2 | MIT |
| TypeScript (`typescript`, `@typescript/typescript-darwin-arm64`) | 7.0.2 | Apache-2.0 |
| ws (dev mock server) | 8.23.1 | MIT |
| @types/node 26.6.11, @types/ws 8.18.2, undici-types 8.9.0 | — | MIT |
| Go toolchain (`golang:1.27-bookworm` image) | 1.27 | BSD-3-Clause |
| Node.js (`node:26-bookworm-slim` image, frontend build) | 26 | MIT |

## 4. `alllang-core` image (Debian 12 "bookworm" base)

| Component | Version | License | Role |
|---|---|---|---|
| `debian:bookworm-slim` image | 12.15 | Free software packages (DFSG), various licenses | base |
| bash | 5.2 | GPL-3.0-or-later | terminal shell |
| git | 2.39.5 | GPL-2.0-only | VCS |
| curl | — | curl (MIT-style) | |
| ca-certificates | — | MPL-2.0 (data) / GPL-2.0+ (scripts) | |
| procps | — | GPL-2.0-or-later / LGPL-2.0-or-later | `ps` |
| less | — | GPL-3.0-or-later or Less license | |
| nano | — | GPL-3.0-or-later | |
| ripgrep | 13.0.0 | MIT OR Unlicense | global search |
| tini | 0.19.0 | MIT | init (PID 1) |
| Docker CLI (copied from `docker:29-cli`) | 29 | Apache-2.0 | builds/runs the sidecar containers |
| docker-buildx (plugin) | 0.29.1 | Apache-2.0 | `docker build` |

## 5. Language images (built locally by the user, not distributed)

These images are **built on the user's machine** from the Dockerfiles in `langs/` ("Install" button or `make langs`). The repository does not redistribute any of their binaries. Each image also contains Debian's `bash`, `git`, `curl`, `ca-certificates` and `procps` (licenses in section 4).

| Image | Base | Components (tested version) | Licenses |
|---|---|---|---|
| `alllang-node` | `node:22-bookworm-slim` | Node.js 22.23.5, npm 10.9.9, pnpm 12.26.0, tsx 4.23.15, TypeScript 7.0.2 | Node.js: MIT (+ licenses of its internal dependencies, see its LICENSE file) · npm: Artistic-2.0 · pnpm: MIT · tsx: MIT · TypeScript: Apache-2.0 |
| `alllang-bun` | `oven/bun:1-debian` | Bun 1.4.5 | MIT; includes JavaScriptCore/WebKit (LGPL-2.0), statically linked by Oven, which publishes the sources |
| `alllang-deno` | `denoland/deno:debian` | Deno 2.9.8 | MIT |
| `alllang-python` | `python:3.13-slim-bookworm` | CPython 3.13.18, pip 26.2.2, uv 0.13.13 | CPython: PSF-2.0 · pip: MIT · uv: MIT OR Apache-2.0 |
| `alllang-java` | `debian:bookworm-slim` | Eclipse Temurin JDK 21.0.13.1+2 (Adoptium API), Apache Maven 3.9.9, JBang 0.144.0 | OpenJDK: GPL-2.0 WITH Classpath-exception-2.0 · Maven: Apache-2.0 · JBang: MIT |
| `alllang-go` | `golang:1.23-bookworm` | Go 1.23.12 | BSD-3-Clause |
| `alllang-rust` | `rust:1-slim-bookworm` | rustc / cargo 1.100.1 | MIT OR Apache-2.0 |
| `alllang-cpp` | `debian:bookworm-slim` | GCC/G++ 12.2.0 (build-essential), GNU make, CMake 3.25.1, GDB 13.1, clang-format 14.0.6 | GCC: GPL-3.0-or-later WITH GCC-exception-3.1 (compiled programs are not affected) · make, GDB: GPL-3.0-or-later · CMake: BSD-3-Clause · clang-format: Apache-2.0 WITH LLVM-exception |
| `alllang-php` | `php:8.3-cli-bookworm` + `composer:2` | PHP 8.3.37, Composer 2.11.3 | PHP: PHP-3.01 · Composer: MIT |
| `alllang-ruby` | `ruby:3.3-slim-bookworm` | Ruby 3.3.14, Bundler 2.5.22 (+ gcc/make for native gems) | Ruby: Ruby OR BSD-2-Clause · Bundler: MIT · gcc/make: see `alllang-cpp` |
| `alllang-dotnet` | `mcr.microsoft.com/dotnet/sdk:8.0-bookworm-slim` | .NET SDK 8.0.428 | .NET: MIT (third-party components are listed in the SDK's `THIRD-PARTY-NOTICES`); images subject to the Microsoft Container Registry terms |
| `alllang-lua` | `debian:bookworm-slim` | Lua 5.4.4 | MIT |

The Dockerfiles of the official images (`node`, `python`, `golang`, `rust`, `php`, `ruby`, `composer`, `docker`, `debian`) are maintained by Docker "Official Images" and their maintainers, each under its own license (MIT, BSD or Apache-2.0 depending on the repository).

The **dependencies users install themselves** (Maven Central via JBang/Maven, PyPI via uv/pip, npm, crates.io, Go proxy, Packagist, RubyGems, NuGet) are downloaded at runtime into the `/cache` volume. Their licenses are the user's responsibility.

## Redistribution obligations

| What is published | Third-party content | Obligations |
|---|---|---|
| **Git repository** (source code) | no third-party binaries; `package-lock.json` and `go.sum` are only references | none, apart from this file |
| **`alllang` binary** and UI bundle | sections 1 and 2 (MIT, BSD) | keep the copyright and license notices: done in `THIRD_PARTY_LICENSES.txt`, served by the application |
| **`alllang-core` image** if published (e.g. GHCR via `release.yml`) | section 4: Debian packages, some of them GPL (bash, git, nano, less, procps) | unmodified Debian packages: their sources and the `/usr/share/doc/*/copyright` files (present in the image) satisfy the GPL; the corresponding sources remain available at https://snapshot.debian.org. Docker CLI and buildx (Apache-2.0): license notice. |
| **Language images** | section 5 | not published: built locally by each user |

## Trademarks

Java, Oracle, Node.js, Python, Go, Rust, PHP, Ruby, .NET, Lua, Docker, Bun, Deno and the other names mentioned are trademarks of their respective owners. They are mentioned for descriptive purposes only. allLang Playground is not affiliated with or endorsed by any of these projects or companies.
