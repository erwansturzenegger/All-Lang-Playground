[English](THIRD_PARTY.md) | **Français**

# Composants tiers et licences

Inventaire de tout ce qu'utilise allLang Playground, vérifié le **2026-12-06** depuis les manifestes (`package-lock.json`, `go.mod`), les fichiers `LICENSE` des paquets installés et les versions réellement présentes dans les images construites (sur arm64).

Le code d'allLang Playground lui-même est sous licence **MIT** (voir [`LICENSE`](LICENSE)).

**Toutes les dépendances embarquées dans le logiciel sont sous licences permissives (MIT, BSD-2-Clause, BSD-3-Clause).** Aucune n'est copyleft. Les composants GPL/LGPL listés plus bas se trouvent uniquement dans les images Docker de base, en tant que programmes séparés et non modifiés (voir [Obligations de redistribution](#obligations-de-redistribution)).

Les textes complets des licences embarquées sont générés à chaque build dans `server/web/assets/THIRD_PARTY_LICENSES.txt`. Dans l'UI, ils s'ouvrent depuis le bouton ⓘ ou la palette de commandes (« Licences tierces »).

---

## 1. Embarqué dans le binaire `alllang` (backend Go)

| Composant | Version | Licence | Source |
|---|---|---|---|
| Bibliothèque standard Go (runtime liée statiquement) | 1.27 | BSD-3-Clause | https://go.dev/LICENSE |
| github.com/creack/pty | 1.1.24 | MIT — © 2011 Keith Rarick | https://github.com/creack/pty |
| github.com/gorilla/websocket | 1.5.4-0.20240701034025-d67f41855da4 (corrige GO-2026-6278) | BSD-2-Clause — © 2013 The Gorilla WebSocket Authors | https://github.com/gorilla/websocket |

## 2. Embarqué dans l'UI (bundle JavaScript)

Arbre complet de production (`npm ls --omit=dev --all`) : **48 paquets, tous sous licence MIT.**

| Famille | Paquets (version) | Licence | Auteur / source |
|---|---|---|---|
| CodeMirror 6 | `@codemirror/` autocomplete 6.20.4, commands 6.11.2, language 6.13.1, legacy-modes 6.5.5, lint 6.9.8, search 6.7.3, state 6.7.6, view 6.44.2 | MIT | Marijn Haverbeke & contributeurs — https://codemirror.net |
| Langages CodeMirror | `@codemirror/lang-` cpp 6.0.3, css 6.3.1, go 6.0.1, html 6.4.12, java 6.0.2, javascript 6.2.5, json 6.0.2, markdown 6.5.3, php 6.0.2, python 6.2.1, rust 6.0.2, sql 6.10.0, xml 6.1.0, yaml 6.1.3 ; `@codemirror/streamparser` 6.0.0 | MIT | idem |
| Lezer (parseurs) | `@lezer/` common 1.5.7, highlight 1.2.5, lr 1.4.13, cpp 1.1.6, css 1.3.9, go 1.0.2, html 1.3.13, java 1.2.2, javascript 1.5.7, json 1.0.3, markdown 1.8.3, php 1.0.6, python 1.1.21, rust 1.0.3, xml 1.0.6, yaml 1.0.4 | MIT | Marijn Haverbeke — https://lezer.codemirror.net |
| Utilitaires CodeMirror | `@marijn/find-cluster-break` 1.0.4, `crelt` 1.0.7, `style-mod` 4.1.5, `w3c-keyname` 2.2.8 | MIT | Marijn Haverbeke |
| xterm.js | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0, `@xterm/addon-search` 0.16.0, `@xterm/addon-web-links` 0.12.0, `@xterm/addon-webgl` 0.19.0 | MIT | The xterm.js authors — https://xtermjs.org |

Icônes : SVG dessinés pour ce projet, avec des emojis Unicode pour les langages. Aucune police, aucun pack d'icônes et aucun CDN externe.

## 3. Outils de build et de développement (non distribués)

| Outil | Version | Licence |
|---|---|---|
| esbuild | 0.28.2 | MIT |
| TypeScript (`typescript`, `@typescript/typescript-darwin-arm64`) | 7.0.2 | Apache-2.0 |
| ws (serveur mock de dev) | 8.23.1 | MIT |
| @types/node 26.6.11, @types/ws 8.18.2, undici-types 8.9.0 | — | MIT |
| Toolchain Go (image `golang:1.27-bookworm`) | 1.27 | BSD-3-Clause |
| Node.js (image `node:26-bookworm-slim`, build du frontend) | 26 | MIT |
| Trivy (scan de vulnérabilités des images, CI) | — | Apache-2.0 |
| cosign (signature keyless des images, CI) | — | Apache-2.0 |
| syft (génération des SBOM SPDX, CI) | — | Apache-2.0 |

## 4. Image `alllang-core` (base Debian 13 « trixie »)

| Composant | Version | Licence | Rôle |
|---|---|---|---|
| Image `debian:trixie-slim` | 13.8 | Paquets libres (DFSG), licences variées | base |
| bash | 5.2.37 | GPL-3.0-or-later | shell des terminaux |
| git | 2.47.3 | GPL-2.0-only | VCS |
| curl | 8.14.1 | curl (type MIT) | |
| ca-certificates | — | MPL-2.0 (données) / GPL-2.0+ (scripts) | |
| procps | — | GPL-2.0-or-later / LGPL-2.0-or-later | `ps` |
| less | — | GPL-3.0-or-later ou licence Less | |
| nano | — | GPL-3.0-or-later | |
| ripgrep | 14.1.1 | MIT OR Unlicense | recherche globale |
| tini | 0.19.0 | MIT | init (PID 1) |
| Docker CLI (copié depuis `docker:29-cli`) | 29 | Apache-2.0 | build/run des conteneurs annexes |
| docker-buildx (plugin) | 0.29.1 | Apache-2.0 | `docker build` |

## 5. Images de langage (publiées sur GHCR par la release)

Un plugin par langage, `plugins/lang-<id>/`. Depuis la v1.0.0, le **workflow de release publie ces images** (multi-arch, `ghcr.io/erwansturzenegger/alllang-<id>`), chacune avec un SBOM SPDX joint à la GitHub Release ; elles peuvent aussi être construites localement depuis le `Dockerfile` du plugin. Les versions des outils ne sont pas figées ici : chaque image est construite depuis le tag flottant de sa release line, les versions exactes figurent donc dans le SBOM de chaque image et dans l'`index.json` du registre (`toolVersion`). Chaque image contient aussi `bash`, `git`, `curl`, `ca-certificates` et `procps` de Debian (licences en section 4). Source du tableau : `plugins/*/manifest.json` (`toolLicenses`) et les lignes `FROM` de chaque Dockerfile.

| Plugin | Image | Base image(s) (`FROM`) | Tools · licenses |
|---|---|---|---|
| `lang-python` (Python) | `alllang-python` | `python:${VERSION}-slim-trixie` | CPython : PSF-2.0 · pip : MIT · uv : MIT OR Apache-2.0 |
| `lang-cpp` (C / C++) | `alllang-cpp` | `gcc:${VERSION}` + `debian:trixie-slim` | GCC : GPL-3.0-or-later WITH GCC-exception-3.1 · GNU make : GPL-3.0-or-later · GDB : GPL-3.0-or-later · CMake : BSD-3-Clause · clang-format : Apache-2.0 WITH LLVM-exception |
| `lang-java` (Java) | `alllang-java` | `debian:trixie-slim` | OpenJDK (Eclipse Temurin) : GPL-2.0-only WITH Classpath-exception-2.0 · Apache Maven : Apache-2.0 · JBang : MIT |
| `lang-dotnet` (.NET (C#)) | `alllang-dotnet` | `mcr.microsoft.com/dotnet/sdk:${VERSION}.0` | .NET SDK : MIT |
| `lang-bun` (Bun) | `alllang-bun` | `oven/bun:${VERSION}-debian` | Bun : MIT · JavaScriptCore/WebKit (statically linked) : LGPL-2.0 |
| `lang-deno` (Deno) | `alllang-deno` | `denoland/deno:debian` | Deno : MIT |
| `lang-node` (Node.js) | `alllang-node` | `node:${VERSION}-trixie-slim` | Node.js : MIT · npm : Artistic-2.0 · pnpm : MIT · tsx : MIT · TypeScript : Apache-2.0 |
| `lang-r` (R) | `alllang-r` | `rocker/r-ver:${VERSION}` | R : GPL-2.0-or-later · rocker/r-ver scripts : GPL-2.0-or-later · renv : MIT · pak : GPL-3.0-only |
| `lang-sql` (SQL) | `alllang-sql` | `debian:trixie-slim` | SQLite : blessing (public domain) · DuckDB : MIT |
| `lang-rust` (Rust) | `alllang-rust` | `rust:1-slim-trixie` | Rust (rustc, cargo, rustup) : MIT OR Apache-2.0 |
| `lang-php` (PHP) | `alllang-php` | `php:${VERSION}-cli-trixie` | PHP : PHP-3.01 · Composer : MIT |
| `lang-vbnet` (Visual Basic .NET) | `alllang-vbnet` | `mcr.microsoft.com/dotnet/sdk:${VERSION}.0` | .NET SDK / Visual Basic compiler : MIT · Debian base image : various (DFSG-free) |
| `lang-go` (Go) | `alllang-go` | `golang:${VERSION}-trixie` | Go : BSD-3-Clause |
| `lang-octave` (MATLAB (GNU Octave)) | `alllang-octave` | `debian:${SUITE}-slim` | GNU Octave : GPL-3.0-or-later |
| `lang-perl` (Perl) | `alllang-perl` | `perl:${VERSION}-slim` | Perl : Artistic-1.0-Perl OR GPL-1.0-or-later · App::cpanminus : Artistic-1.0-Perl OR GPL-1.0-or-later · local::lib : Artistic-1.0-Perl OR GPL-1.0-or-later |
| `lang-swift` (Swift) | `alllang-swift` | `swift:${VERSION}` | Swift : Apache-2.0 WITH LLVM-exception |
| `lang-fortran` (Fortran) | `alllang-fortran` | `debian:${SUITE}-slim` | GNU Fortran (GCC) : GPL-3.0-or-later WITH GCC-exception-3.1 · GNU Make : GPL-3.0-or-later |
| `lang-dart` (Dart) | `alllang-dart` | `dart:${VERSION}` | Dart SDK : BSD-3-Clause |
| `lang-asm` (Assembly) | `alllang-asm` | `debian:trixie-slim` | GNU binutils (as, ld) : GPL-3.0-or-later · GCC : GPL-3.0-or-later WITH GCC-exception-3.1 · NASM : BSD-2-Clause |
| `lang-pascal` (Object Pascal (Free Pascal)) | `alllang-pascal` | `debian:trixie-slim` | Free Pascal compiler : GPL-2.0-or-later · Free Pascal RTL and packages : LGPL-2.0-or-later WITH FPC-modified-LGPL-exception |
| `lang-lua` (Lua) | `alllang-lua` | `debian:trixie-slim` | Lua : MIT · LuaJIT : MIT |
| `lang-ada` (Ada) | `alllang-ada` | `debian:${SUITE}-slim` | GNAT (GCC) : GPL-3.0-or-later WITH GCC-exception-3.1 · GPRbuild : GPL-3.0-or-later WITH GCC-exception-3.1 |
| `lang-julia` (Julia) | `alllang-julia` | `julia:${VERSION}` | Julia : MIT |
| `lang-objc` (Objective-C) | `alllang-objc` | `debian:${SUITE}-slim` | GCC Objective-C (gobjc) : GPL-3.0-or-later WITH GCC-exception-3.1 · GNUstep Base : LGPL-2.1-or-later · GNUstep Make : GPL-3.0-or-later |
| `lang-cobol` (COBOL) | `alllang-cobol` | `debian:trixie-slim` | GnuCOBOL compiler (cobc) : GPL-3.0-or-later · GnuCOBOL runtime (libcob) : LGPL-3.0-or-later |
| `lang-prolog` (Prolog) | `alllang-prolog` | `swipl:${TAG}` | SWI-Prolog : BSD-2-Clause |
| `lang-ruby` (Ruby) | `alllang-ruby` | `ruby:${VERSION}-slim-trixie` | Ruby : Ruby OR BSD-2-Clause · Bundler : MIT · gcc/make (native gems) : GPL-3.0-or-later |

Les Dockerfiles des images de base officielles (`node`, `python`, `golang`, `rust`, `php`, `ruby`, `perl`, `swift`, `dart`, `julia`, `swipl`, `gcc`, `rocker/r-ver`, `oven/bun`, `denoland/deno`, `docker`, `debian`, `mcr.microsoft.com/dotnet/sdk`) sont maintenus par leurs projets respectifs, chacun sous sa propre licence.

Les **dépendances que l'utilisateur installe lui-même** (Maven Central via JBang/Maven, PyPI via uv/pip, npm, crates.io, proxy Go, Packagist, RubyGems, NuGet, CRAN, CPAN, pub.dev...) sont téléchargées à l'exécution dans le volume `/cache`. Leurs licences relèvent de la responsabilité de l'utilisateur.

## Obligations de redistribution

| Ce qui est publié | Contenu tiers | Obligations |
|---|---|---|
| **Dépôt Git** (code source) | aucun binaire tiers ; `package-lock.json` et `go.sum` ne sont que des références | aucune, en dehors de ce fichier |
| **Binaire `alllang`** et bundle UI | sections 1 et 2 (MIT, BSD) | conserver les mentions de copyright et de licence : c'est fait dans `THIRD_PARTY_LICENSES.txt`, servi par l'application |
| **Image `alllang-core`**, publiée sur GHCR par le workflow `Release` | section 4 : paquets Debian, dont certains en GPL (bash, git, nano, less, procps) | paquets Debian non modifiés : leurs sources et les fichiers `/usr/share/doc/*/copyright` (présents dans l'image) satisfont la GPL ; les sources correspondantes restent disponibles sur https://snapshot.debian.org. Docker CLI et buildx (Apache-2.0) : mention de licence. |
| **Images de langage**, publiées sur GHCR par le workflow `Release` | section 5 : composants amont et Debian non modifiés, dont certains en GPL/LGPL (GCC, GDB, GNU make, GNU Octave, R, GnuCOBOL, Free Pascal, GNUstep, OpenJDK avec exception Classpath...) | aucun composant n'est modifié ni relié autrement. Les sources correspondantes restent disponibles auprès de Debian (https://snapshot.debian.org) ou du projet amont ; les fichiers de licence et de copyright sont conservés dans les images (`/usr/share/doc/*/copyright`) ; un SBOM SPDX par image est joint à chaque GitHub Release, le contenu exact des images est donc traçable depuis la release. **.NET, Swift, Dart, Julia** : leurs fichiers de licence et de notices (ex. `THIRD-PARTY-NOTICES` du SDK) sont conservés dans l'image, et les conditions du Microsoft Container Registry s'appliquent aux images de base .NET. Bun lie statiquement JavaScriptCore/WebKit (LGPL-2.0) : Oven en publie les sources. |

## Marques

Java, Oracle, Node.js, Python, Go, Rust, PHP, Ruby, .NET, Lua, Docker, Bun, Deno et les autres noms cités sont des marques de leurs propriétaires respectifs. Ils sont mentionnés à titre descriptif uniquement. allLang Playground n'est affilié à aucun de ces projets ni à aucune de ces entreprises, et n'en est pas approuvé.
