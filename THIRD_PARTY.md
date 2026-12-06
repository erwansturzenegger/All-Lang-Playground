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
| Go standard library (statically linked runtime) | 1.27 | BSD-3-Clause | https://go.dev/LICENSE |
| github.com/creack/pty | 1.1.24 | MIT — © 2011 Keith Rarick | https://github.com/creack/pty |
| github.com/gorilla/websocket | 1.5.4-0.20240701034025-d67f41855da4 (fixes GO-2026-6278) | BSD-2-Clause — © 2013 The Gorilla WebSocket Authors | https://github.com/gorilla/websocket |

## 2. Bundled in the UI (JavaScript bundle)

Full production tree (`npm ls --omit=dev --all`): **48 packages, all MIT-licensed.**

| Family | Packages (version) | License | Author / source |
|---|---|---|---|
| CodeMirror 6 | `@codemirror/` autocomplete 6.20.4, commands 6.11.2, language 6.13.1, legacy-modes 6.5.5, lint 6.9.8, search 6.7.3, state 6.7.6, view 6.44.2 | MIT | Marijn Haverbeke & contributors — https://codemirror.net |
| CodeMirror languages | `@codemirror/lang-` cpp 6.0.3, css 6.3.1, go 6.0.1, html 6.4.12, java 6.0.2, javascript 6.2.5, json 6.0.2, markdown 6.5.3, php 6.0.2, python 6.2.1, rust 6.0.2, sql 6.10.0, xml 6.1.0, yaml 6.1.3 ; `@codemirror/streamparser` 6.0.0 | MIT | same |
| Lezer (parsers) | `@lezer/` common 1.5.7, highlight 1.2.5, lr 1.4.13, cpp 1.1.6, css 1.3.9, go 1.0.2, html 1.3.13, java 1.2.2, javascript 1.5.7, json 1.0.3, markdown 1.8.3, php 1.0.6, python 1.1.21, rust 1.0.3, xml 1.0.6, yaml 1.0.4 | MIT | Marijn Haverbeke — https://lezer.codemirror.net |
| CodeMirror utilities | `@marijn/find-cluster-break` 1.0.4, `crelt` 1.0.7, `style-mod` 4.1.5, `w3c-keyname` 2.2.8 | MIT | Marijn Haverbeke |
| xterm.js | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0, `@xterm/addon-search` 0.16.0, `@xterm/addon-web-links` 0.12.0, `@xterm/addon-webgl` 0.19.0 | MIT | The xterm.js authors — https://xtermjs.org |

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
| Trivy (image vulnerability scan, CI) | — | Apache-2.0 |
| cosign (keyless image signing, CI) | — | Apache-2.0 |
| syft (SPDX SBOM generation, CI) | — | Apache-2.0 |

## 4. `alllang-core` image (Debian 13 "trixie" base)

| Component | Version | License | Role |
|---|---|---|---|
| `debian:trixie-slim` image | 13.8 | Free software packages (DFSG), various licenses | base |
| bash | 5.2.37 | GPL-3.0-or-later | terminal shell |
| git | 2.47.3 | GPL-2.0-only | VCS |
| curl | 8.14.1 | curl (MIT-style) | |
| ca-certificates | — | MPL-2.0 (data) / GPL-2.0+ (scripts) | |
| procps | — | GPL-2.0-or-later / LGPL-2.0-or-later | `ps` |
| less | — | GPL-3.0-or-later or Less license | |
| nano | — | GPL-3.0-or-later | |
| ripgrep | 14.1.1 | MIT OR Unlicense | global search |
| tini | 0.19.0 | MIT | init (PID 1) |
| Docker CLI (copied from `docker:29-cli`) | 29 | Apache-2.0 | builds/runs the sidecar containers |
| docker-buildx (plugin) | 0.29.1 | Apache-2.0 | `docker build` |

## 5. Language images (published on GHCR by the release)

One plugin per language, `plugins/lang-<id>/`. Since v1.0.0 the **release workflow publishes these images** (multi-arch, `ghcr.io/erwansturzenegger/alllang-<id>`), each with an SPDX SBOM attached to the GitHub Release; they can also be built locally from the plugin's `Dockerfile`. Tool versions are not pinned here: each image is built from the floating tag of its release line, so the exact versions are in the per-image SBOM and in `registry index.json` (`toolVersion`). Each image also contains Debian's `bash`, `git`, `curl`, `ca-certificates` and `procps` (licenses in section 4). Source of the table: `plugins/*/manifest.json` (`toolLicenses`) and the `FROM` lines of each Dockerfile.

| Plugin | Image | Base image(s) (`FROM`) | Tools · licenses |
|---|---|---|---|
| `lang-python` (Python) | `alllang-python` | `python:${VERSION}-slim-trixie` | CPython: PSF-2.0 · pip: MIT · uv: MIT OR Apache-2.0 |
| `lang-cpp` (C / C++) | `alllang-cpp` | `gcc:${VERSION}` + `debian:trixie-slim` | GCC: GPL-3.0-or-later WITH GCC-exception-3.1 · GNU make: GPL-3.0-or-later · GDB: GPL-3.0-or-later · CMake: BSD-3-Clause · clang-format: Apache-2.0 WITH LLVM-exception |
| `lang-java` (Java) | `alllang-java` | `debian:trixie-slim` | OpenJDK (Eclipse Temurin): GPL-2.0-only WITH Classpath-exception-2.0 · Apache Maven: Apache-2.0 · JBang: MIT |
| `lang-dotnet` (.NET (C#)) | `alllang-dotnet` | `mcr.microsoft.com/dotnet/sdk:${VERSION}.0` | .NET SDK: MIT |
| `lang-bun` (Bun) | `alllang-bun` | `oven/bun:${VERSION}-debian` | Bun: MIT · JavaScriptCore/WebKit (statically linked): LGPL-2.0 |
| `lang-deno` (Deno) | `alllang-deno` | `denoland/deno:debian` | Deno: MIT |
| `lang-node` (Node.js) | `alllang-node` | `node:${VERSION}-trixie-slim` | Node.js: MIT · npm: Artistic-2.0 · pnpm: MIT · tsx: MIT · TypeScript: Apache-2.0 |
| `lang-r` (R) | `alllang-r` | `rocker/r-ver:${VERSION}` | R: GPL-2.0-or-later · rocker/r-ver scripts: GPL-2.0-or-later · renv: MIT · pak: GPL-3.0-only |
| `lang-sql` (SQL) | `alllang-sql` | `debian:trixie-slim` | SQLite: blessing (public domain) · DuckDB: MIT |
| `lang-rust` (Rust) | `alllang-rust` | `rust:1-slim-trixie` | Rust (rustc, cargo, rustup): MIT OR Apache-2.0 |
| `lang-php` (PHP) | `alllang-php` | `php:${VERSION}-cli-trixie` | PHP: PHP-3.01 · Composer: MIT |
| `lang-vbnet` (Visual Basic .NET) | `alllang-vbnet` | `mcr.microsoft.com/dotnet/sdk:${VERSION}.0` | .NET SDK / Visual Basic compiler: MIT · Debian base image: various (DFSG-free) |
| `lang-go` (Go) | `alllang-go` | `golang:${VERSION}-trixie` | Go: BSD-3-Clause |
| `lang-octave` (MATLAB (GNU Octave)) | `alllang-octave` | `debian:${SUITE}-slim` | GNU Octave: GPL-3.0-or-later |
| `lang-perl` (Perl) | `alllang-perl` | `perl:${VERSION}-slim` | Perl: Artistic-1.0-Perl OR GPL-1.0-or-later · App::cpanminus: Artistic-1.0-Perl OR GPL-1.0-or-later · local::lib: Artistic-1.0-Perl OR GPL-1.0-or-later |
| `lang-swift` (Swift) | `alllang-swift` | `swift:${VERSION}` | Swift: Apache-2.0 WITH LLVM-exception |
| `lang-fortran` (Fortran) | `alllang-fortran` | `debian:${SUITE}-slim` | GNU Fortran (GCC): GPL-3.0-or-later WITH GCC-exception-3.1 · GNU Make: GPL-3.0-or-later |
| `lang-dart` (Dart) | `alllang-dart` | `dart:${VERSION}` | Dart SDK: BSD-3-Clause |
| `lang-asm` (Assembly) | `alllang-asm` | `debian:trixie-slim` | GNU binutils (as, ld): GPL-3.0-or-later · GCC: GPL-3.0-or-later WITH GCC-exception-3.1 · NASM: BSD-2-Clause |
| `lang-pascal` (Object Pascal (Free Pascal)) | `alllang-pascal` | `debian:trixie-slim` | Free Pascal compiler: GPL-2.0-or-later · Free Pascal RTL and packages: LGPL-2.0-or-later WITH FPC-modified-LGPL-exception |
| `lang-lua` (Lua) | `alllang-lua` | `debian:trixie-slim` | Lua: MIT · LuaJIT: MIT |
| `lang-ada` (Ada) | `alllang-ada` | `debian:${SUITE}-slim` | GNAT (GCC): GPL-3.0-or-later WITH GCC-exception-3.1 · GPRbuild: GPL-3.0-or-later WITH GCC-exception-3.1 |
| `lang-julia` (Julia) | `alllang-julia` | `julia:${VERSION}` | Julia: MIT |
| `lang-objc` (Objective-C) | `alllang-objc` | `debian:${SUITE}-slim` | GCC Objective-C (gobjc): GPL-3.0-or-later WITH GCC-exception-3.1 · GNUstep Base: LGPL-2.1-or-later · GNUstep Make: GPL-3.0-or-later |
| `lang-cobol` (COBOL) | `alllang-cobol` | `debian:trixie-slim` | GnuCOBOL compiler (cobc): GPL-3.0-or-later · GnuCOBOL runtime (libcob): LGPL-3.0-or-later |
| `lang-prolog` (Prolog) | `alllang-prolog` | `swipl:${TAG}` | SWI-Prolog: BSD-2-Clause |
| `lang-ruby` (Ruby) | `alllang-ruby` | `ruby:${VERSION}-slim-trixie` | Ruby: Ruby OR BSD-2-Clause · Bundler: MIT · gcc/make (native gems): GPL-3.0-or-later |

The Dockerfiles of the official base images (`node`, `python`, `golang`, `rust`, `php`, `ruby`, `perl`, `swift`, `dart`, `julia`, `swipl`, `gcc`, `rocker/r-ver`, `oven/bun`, `denoland/deno`, `docker`, `debian`, `mcr.microsoft.com/dotnet/sdk`) are maintained by their respective projects, each under its own license.

The **dependencies users install themselves** (Maven Central via JBang/Maven, PyPI via uv/pip, npm, crates.io, Go proxy, Packagist, RubyGems, NuGet, CRAN, CPAN, pub.dev...) are downloaded at runtime into the `/cache` volume. Their licenses are the user's responsibility.

## Redistribution obligations

| What is published | Third-party content | Obligations |
|---|---|---|
| **Git repository** (source code) | no third-party binaries; `package-lock.json` and `go.sum` are only references | none, apart from this file |
| **`alllang` binary** and UI bundle | sections 1 and 2 (MIT, BSD) | keep the copyright and license notices: done in `THIRD_PARTY_LICENSES.txt`, served by the application |
| **`alllang-core` image**, published on GHCR by the `Release` workflow | section 4: Debian packages, some of them GPL (bash, git, nano, less, procps) | unmodified Debian packages: their sources and the `/usr/share/doc/*/copyright` files (present in the image) satisfy the GPL; the corresponding sources remain available at https://snapshot.debian.org. Docker CLI and buildx (Apache-2.0): license notice. |
| **Language images**, published on GHCR by the `Release` workflow | section 5: unmodified upstream and Debian components, some of them GPL/LGPL (GCC, GDB, GNU make, GNU Octave, R, GnuCOBOL, Free Pascal, GNUstep, OpenJDK with Classpath exception...) | no component is modified or relinked. Corresponding sources stay available from Debian (https://snapshot.debian.org) or from the upstream project; license and copyright files are kept in the images (`/usr/share/doc/*/copyright`); an SPDX SBOM per image is attached to every GitHub Release, and the exact image content is therefore reproducible from the release. **.NET, Swift, Dart, Julia**: their license and notice files (e.g. the SDK's `THIRD-PARTY-NOTICES`) are kept in the image, and the Microsoft Container Registry terms apply to the .NET base images. Bun statically links JavaScriptCore/WebKit (LGPL-2.0): Oven publishes its sources. |

## Trademarks

Java, Oracle, Node.js, Python, Go, Rust, PHP, Ruby, .NET, Lua, Docker, Bun, Deno and the other names mentioned are trademarks of their respective owners. They are mentioned for descriptive purposes only. allLang Playground is not affiliated with or endorsed by any of these projects or companies.
