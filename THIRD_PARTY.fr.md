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
| Bibliothèque standard Go (runtime liée statiquement) | 1.23 | BSD-3-Clause | https://go.dev/LICENSE |
| github.com/creack/pty | 1.1.24 | MIT — © 2011 Keith Rarick | https://github.com/creack/pty |
| github.com/gorilla/websocket | 1.5.3 | BSD-2-Clause — © 2013 The Gorilla WebSocket Authors | https://github.com/gorilla/websocket |

## 2. Embarqué dans l'UI (bundle JavaScript)

Arbre complet de production (`npm ls --omit=dev --all`) : **47 paquets, tous sous licence MIT.**

| Famille | Paquets (version) | Licence | Auteur / source |
|---|---|---|---|
| CodeMirror 6 | `@codemirror/` autocomplete 6.20.4, commands 6.11.2, language 6.13.1, legacy-modes 6.5.5, lint 6.9.8, search 6.7.3, state 6.7.6, view 6.44.2 | MIT | Marijn Haverbeke & contributeurs — https://codemirror.net |
| Langages CodeMirror | `@codemirror/lang-` cpp 6.0.3, css 6.3.1, go 6.0.1, html 6.4.12, java 6.0.2, javascript 6.2.5, json 6.0.2, markdown 6.5.3, php 6.0.2, python 6.2.1, rust 6.0.2, sql 6.10.0, xml 6.1.0, yaml 6.1.3 ; `@codemirror/streamparser` 6.0.0 | MIT | idem |
| Lezer (parseurs) | `@lezer/` common 1.5.7, highlight 1.2.5, lr 1.4.13, cpp 1.1.6, css 1.3.9, go 1.0.2, html 1.3.13, java 1.2.2, javascript 1.5.7, json 1.0.3, markdown 1.8.3, php 1.0.6, python 1.1.21, rust 1.0.3, xml 1.0.6, yaml 1.0.4 | MIT | Marijn Haverbeke — https://lezer.codemirror.net |
| Utilitaires CodeMirror | `@marijn/find-cluster-break` 1.0.4, `crelt` 1.0.7, `style-mod` 4.1.5, `w3c-keyname` 2.2.8 | MIT | Marijn Haverbeke |
| xterm.js | `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0, `@xterm/addon-web-links` 0.12.0, `@xterm/addon-webgl` 0.19.0 | MIT | The xterm.js authors — https://xtermjs.org |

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

## 4. Image `alllang-core` (base Debian 12 « bookworm »)

| Composant | Version | Licence | Rôle |
|---|---|---|---|
| Image `debian:bookworm-slim` | 12.15 | Paquets libres (DFSG), licences variées | base |
| bash | 5.2 | GPL-3.0-or-later | shell des terminaux |
| git | 2.39.5 | GPL-2.0-only | VCS |
| curl | — | curl (type MIT) | |
| ca-certificates | — | MPL-2.0 (données) / GPL-2.0+ (scripts) | |
| procps | — | GPL-2.0-or-later / LGPL-2.0-or-later | `ps` |
| less | — | GPL-3.0-or-later ou licence Less | |
| nano | — | GPL-3.0-or-later | |
| ripgrep | 13.0.0 | MIT OR Unlicense | recherche globale |
| tini | 0.19.0 | MIT | init (PID 1) |
| Docker CLI (copié depuis `docker:29-cli`) | 29 | Apache-2.0 | build/run des conteneurs annexes |
| docker-buildx (plugin) | 0.29.1 | Apache-2.0 | `docker build` |

## 5. Images de langage (construites localement par l'utilisateur, non distribuées)

Ces images sont **construites sur la machine de l'utilisateur** à partir des Dockerfiles de `langs/` (bouton « Installer » ou `make langs`). Le dépôt ne redistribue aucun de leurs binaires. Chaque image contient aussi `bash`, `git`, `curl`, `ca-certificates` et `procps` de Debian (licences de la section 4).

| Image | Base | Composants (version testée) | Licences |
|---|---|---|---|
| `alllang-node` | `node:22-bookworm-slim` | Node.js 22.23.5, npm 10.9.9, pnpm 12.26.0, tsx 4.23.15, TypeScript 7.0.2 | Node.js : MIT (+ licences des dépendances internes, voir son fichier LICENSE) · npm : Artistic-2.0 · pnpm : MIT · tsx : MIT · TypeScript : Apache-2.0 |
| `alllang-bun` | `oven/bun:1-debian` | Bun 1.4.5 | MIT ; inclut JavaScriptCore/WebKit (LGPL-2.0), lié statiquement par Oven, qui en publie les sources |
| `alllang-deno` | `denoland/deno:debian` | Deno 2.9.8 | MIT |
| `alllang-python` | `python:3.13-slim-bookworm` | CPython 3.13.18, pip 26.2.2, uv 0.13.13 | CPython : PSF-2.0 · pip : MIT · uv : MIT OR Apache-2.0 |
| `alllang-java` | `debian:bookworm-slim` | Eclipse Temurin JDK 21.0.13.1+2 (API Adoptium), Apache Maven 3.9.9, JBang 0.144.0 | OpenJDK : GPL-2.0 WITH Classpath-exception-2.0 · Maven : Apache-2.0 · JBang : MIT |
| `alllang-go` | `golang:1.23-bookworm` | Go 1.23.12 | BSD-3-Clause |
| `alllang-rust` | `rust:1-slim-bookworm` | rustc / cargo 1.100.1 | MIT OR Apache-2.0 |
| `alllang-cpp` | `debian:bookworm-slim` | GCC/G++ 12.2.0 (build-essential), GNU make, CMake 3.25.1, GDB 13.1, clang-format 14.0.6 | GCC : GPL-3.0-or-later WITH GCC-exception-3.1 (les programmes compilés ne sont pas concernés) · make, GDB : GPL-3.0-or-later · CMake : BSD-3-Clause · clang-format : Apache-2.0 WITH LLVM-exception |
| `alllang-php` | `php:8.3-cli-bookworm` + `composer:2` | PHP 8.3.37, Composer 2.11.3 | PHP : PHP-3.01 · Composer : MIT |
| `alllang-ruby` | `ruby:3.3-slim-bookworm` | Ruby 3.3.14, Bundler 2.5.22 (+ gcc/make pour les gems natives) | Ruby : Ruby OR BSD-2-Clause · Bundler : MIT · gcc/make : voir `alllang-cpp` |
| `alllang-dotnet` | `mcr.microsoft.com/dotnet/sdk:8.0-bookworm-slim` | .NET SDK 8.0.428 | .NET : MIT (les composants tiers sont listés dans le `THIRD-PARTY-NOTICES` du SDK) ; images soumises aux conditions de Microsoft Container Registry |
| `alllang-lua` | `debian:bookworm-slim` | Lua 5.4.4 | MIT |

Les Dockerfiles des images officielles (`node`, `python`, `golang`, `rust`, `php`, `ruby`, `composer`, `docker`, `debian`) sont maintenus par Docker « Official Images » et leurs mainteneurs, chacun sous sa propre licence (MIT, BSD ou Apache-2.0 selon le dépôt).

Les **dépendances que l'utilisateur installe lui-même** (Maven Central via JBang/Maven, PyPI via uv/pip, npm, crates.io, proxy Go, Packagist, RubyGems, NuGet) sont téléchargées à l'exécution dans le volume `/cache`. Leurs licences sont de la responsabilité de l'utilisateur.

## Obligations de redistribution

| Ce qui est publié | Contenu tiers | Obligations |
|---|---|---|
| **Dépôt Git** (code source) | aucun binaire tiers ; `package-lock.json` et `go.sum` ne sont que des références | aucune, en dehors de ce fichier |
| **Binaire `alllang`** et bundle UI | sections 1 et 2 (MIT, BSD) | conserver les mentions de copyright et de licence : c'est fait dans `THIRD_PARTY_LICENSES.txt`, servi par l'application |
| **Image `alllang-core`** si elle est publiée (ex. GHCR via `release.yml`) | section 4 : paquets Debian, dont certains en GPL (bash, git, nano, less, procps) | paquets Debian non modifiés : leurs sources et les fichiers `/usr/share/doc/*/copyright` (présents dans l'image) satisfont la GPL ; les sources correspondantes restent disponibles sur https://snapshot.debian.org. Docker CLI et buildx (Apache-2.0) : mention de licence. |
| **Images de langage** | section 5 | non publiées : construites localement par chaque utilisateur |

## Marques

Java, Oracle, Node.js, Python, Go, Rust, PHP, Ruby, .NET, Lua, Docker, Bun, Deno et les autres noms cités sont des marques de leurs propriétaires respectifs. Ils sont mentionnés à titre descriptif uniquement. allLang Playground n'est affilié à aucun de ces projets ni à aucune de ces entreprises, et n'en est pas approuvé.
