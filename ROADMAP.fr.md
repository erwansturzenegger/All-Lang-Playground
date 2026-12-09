[English](ROADMAP.md) | **Français**

# Feuille de route

Améliorations possibles d'allLang Playground, par priorité. Effort : **S** (quelques jours) · **M** (1 à 3 semaines) · **L** (un mois ou plus).

**Priorités :** <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> Now (maintenant) · <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> Next (ensuite) · <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> Later (plus tard) · <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> Nice to have (bonus)

## État actuel

Livré jusqu'à la **v1.0.0** : éditeur CodeMirror 6 avec onglets ; terminaux xterm.js (un par run, terminaux libres dans le conteneur de n'importe quel langage, **Terminal ici** par langage, rattachement après rechargement, recherche, renommage, copier/coller, liens `fichier:ligne`) ; détection de run, caches de dépendances, proxy de ports ; **gestionnaire de versions** (release lines, dernière mineure suivie automatiquement, `.alllang.json`, fichiers de version détectés, sélecteur de version (menu Exécution et barre d’état), sous-lignes par version) ; **système de plugins** (core seul par défaut, assistant de premier lancement, panneau Extensions, registre statique sur GitHub Pages avec sha256 et signature ed25519 optionnelle, registre personnalisé ou hors ligne, `make plugin-new`) ; **27 plugins de langage** issus du top 30 TIOBE plus Prolog, images multi-arch pré-construites sur GHCR tirées par digest (avec repli sur build local) ; pipeline de release avec images signées, attestées et scannées ; panneaux Processus / Ports, quick open, palette de commandes, recherche globale (ripgrep), upload/téléchargement, RAM en direct, limites mémoire par version, arrêt après 10 min d'inactivité, tampon de rejeu de 1 Mo. Bash est intégré au core.

## Sommaire

| # | Thème | Points clés |
|---|---|---|
| 1 | Gestionnaire de versions de langages <img src="docs/assets/done.svg" alt="Fait" width="14"> v1.0.0 | Release lines, détection par projet ; reste : repli mise, matrix run, vue de purge |
| 2 | Accès shell aux conteneurs <img src="docs/assets/done.svg" alt="Fait" width="14"> v1.0.0 | Terminal par langage, rattachement, recherche, renommage ; reste : persistance façon tmux, split, bascule root |
| 3 | Système de plugins (GitHub Pages) <img src="docs/assets/done.svg" alt="Fait" width="14"> v1.0.0 | Registre statique, manifeste, installation 1 clic, sha256 + signature optionnelle ; reste : runtime de plugins UI, thèmes |
| 4 | Plugins de langages <img src="docs/assets/done.svg" alt="Fait" width="14"> v1.0.0 (27 ; R et Julia retirés après la 1.0.0) | Top 30 TIOBE + Prolog ; reste : autres vagues (Haskell, Elixir, Zig, ...) |
| 5 | Plugins divers | Git, LSP, formateurs, notebooks, explorateur d'assembleur |
| 6 | Autres axes | Sécurité, performance, UX, observabilité, distribution, qualité, i18n |

---

## 1. Gestionnaire de versions de langages

**Objectif :** plusieurs versions par langage (JDK 8/11/17/21/25, Node 20/22/24, Python 3.9→3.14, Go 1.22–1.25, Rust stable/beta/nightly, PHP 8.1–8.4, Ruby 3.2–3.4, .NET 8/9/10...), choisies par projet.

### 1.1 Stratégie technique (décision à prendre en premier)

| Option | Principe | Avantages | Inconvénients |
|---|---|---|---|
| **A. Un tag d'image par version** (`alllang-java:21`, `alllang-java:17`) | L'entrée du catalogue gagne une liste `versions[]` ; le Dockerfile prend un `ARG VERSION` ; le sidecar devient `alllang-sc-java-21` | Simple, isolé, limite RAM stricte par version, colle au modèle actuel | Le disque grossit à chaque version (les couches de base partagées aident) ; plusieurs sidecars si on mélange |
| **B. mise/asdf dans une seule image** | `mise` installé dans l'image, toolchains téléchargées à la demande dans le volume partagé `/cache` | Une image, n'importe quelle version, couvre Node/Python/Java/Go/Rust/Ruby ; lit nativement `.tool-versions`, `.nvmrc`, `.python-version`, `.sdkmanrc` | Première utilisation = téléchargement (secondes à minute) ; moins reproductible ; base plus lourde |
| **C. Volumes de toolchains partagés** | Toolchains décompressées dans des volumes nommés (`alllang-tc-java-21`) montés en lecture seule dans une image runtime mince | Dédoublonnage, bascule instantanée, pas de rebuild | Plus de pièces mobiles (montages, PATH, ABI libc) |

**Recommandation :** A pour les **versions par défaut et « épinglées »** (pré-construites sur GHCR, voir §6.5), B (mise) en **repli pour les versions rares**, avec toolchains en cache dans `/cache`. C seulement si le disque devient un problème.

### 1.2 Éléments

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | `versions[]` dans le manifeste du plugin + `ARG VERSION` dans les Dockerfiles *(v1.0.0)* | Fondation du reste. L'API d'installation reçoit `{id, version}` ; image `alllang-<id>:<version>` | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Sidecar par `(langage, version)` *(v1.0.0)* | Nom `alllang-sc-java-21` ; limite mémoire et idle-stop par sidecar ; la barre de statut affiche la version | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Fichier de version par projet `.alllang.json` *(v1.0.0)* | `{"java":"17","node":"22"}` à la racine du projet ; lu par `/api/detect` ; le plus proche parent gagne | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Détection des fichiers de version existants *(v1.0.0)* | `.tool-versions` (asdf/mise), `.nvmrc`, `.node-version`, `.python-version`, `rust-toolchain(.toml)`, `go.mod` (`go 1.22`), `pom.xml` (`maven.compiler.release`), `.sdkmanrc`, `global.json`, `composer.json` (`require.php`), `.ruby-version`, `Gemfile` | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Sélecteur de version *(v1.0.0)* | Exécution > Langage de ce fichier… et pastille de la barre d’état ; Exécution > Version du langage pour le projet… écrit `.alllang.json` | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Panneau Langages : versions en sous-lignes *(v1.0.0)* | Installer/désinstaller par version, taille et RAM par version, radio « défaut » | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Proposition d'installation automatique *(v1.0.0)* | Ouvrir un projet qui exige Node 24 propose l'installation en un clic avec log de build en direct | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Repli mise pour les versions non pré-construites | `mise use node@23.1` dans le sidecar, cache dans `/cache/mise` | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Canaux Rust *(v1.0.0)* | stable/beta/nightly + `rust-toolchain.toml` via rustup dans `/cache/rustup` ; composants (clippy, rustfmt, miri) | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Run en matrice | Lancer la même commande sur N versions en parallèle, tableau de résultats (succès/échec, temps, RAM) | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Vue d'usage disque et nettoyage | Taille par version, date de dernier usage, « supprimer ce qui n'a pas servi depuis 30 jours » | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Badges fin de vie (EOL) | Données endoflife.date embarquées dans le registre de plugins | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Politique d'épinglage | Variable admin `PG_ALLOWED_VERSIONS` pour borner le disque | S |

### 1.3 Impact

- **Disque :** une image JDK pèse ~400 Mo ; quatre JDK partagent la couche OS de base (~100 Mo), prévoir ~1,4 Go. Atténuation : images GHCR pré-construites, builds multi-étapes, vue de nettoyage.
- **RAM :** inchangée par sidecar actif (limite cgroup par `(langage, version)`) ; le surcoût n'apparaît que si deux versions tournent en même temps. L'idle-stop le borne ; afficher un avertissement si la somme des limites dépasse la RAM de l'hôte.
- **UI :** pastille de version dans la barre de statut ; sous-lignes dans le panneau Langages ; commande de palette « Changer de version pour ce projet ».

---

## 2. Accès shell aux conteneurs de langages

**Existant :** `+ Terminal` permet de choisir un langage et ouvre `bash` dans son sidecar (non-login), avec rejeu du tampon de session (1 Mo) ; « Terminal ici » dans l'explorateur pour le core.

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | « Terminal ici » pour **tous** les langages *(v1.0.0)* | L'entrée de l'explorateur vise aujourd'hui le core ; proposer un sous-menu (ou le langage détecté du dossier) et passer le `cwd` | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Rattacher les terminaux après rechargement *(v1.0.0)* | Les sessions vivent déjà côté serveur avec rejeu ; mémoriser la liste d'onglets (ids, titres, langage) dans `localStorage` + `GET /sessions` au démarrage | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Shells vraiment persistants (type tmux) | `tmux`/`dtach` (ou un petit multiplexeur PTY en Go dans le sidecar) pour survivre aux redémarrages du core et permettre plusieurs clients | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Bascule shell root / utilisateur | `docker exec -u root` face à l'utilisateur sans privilèges par défaut ; badge explicite dans l'onglet ; root seulement si `PG_ALLOW_ROOT_SHELL=1` | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Copier/coller et sélection <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie en v1.0.0 : copier/coller : Ctrl+Shift+C/V et menu contextuel* | Ctrl+Shift+C/V, menu contextuel, bracketed paste, « copier la dernière sortie », presse-papiers OSC 52, liens OSC 8 | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Recherche dans le terminal *(v1.0.0)* | `SearchAddon` xterm + barre Ctrl+F, options regex et casse | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Terminaux scindés | Splits horizontaux/verticaux dans le panneau bas, glisser les onglets entre groupes, langage par split | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Sessions nommées / renommables *(v1.0.0)* | Double-clic sur l'onglet ; nom conservé dans les métadonnées ; visible dans le panneau Processus | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | `docker exec` dans n'importe quel conteneur annexe | Liste blanche par label (`alllang.exec=true`) pour que les services compose (base, redis) aient un shell ; passe par le socket-proxy (§6.1) | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Profils de terminal | Fichiers rc par langage, env, prompt (`user@lang:cwd`), shell par défaut (bash/zsh/fish/nushell) | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Détection de liens *(v1.0.0)* | Clic sur `fichier:ligne:col` dans la sortie du compilateur pour ouvrir l'éditeur ; clic sur URL / `localhost:PORT` pour l'aperçu | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Exécuter dans le terminal | « Envoyer la sélection / la ligne au terminal » (pratique pour les REPL) | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Enregistrement de session | Enregistrer une session PTY en asciicast et la rejouer dans l'UI ; utile pour partager un bug | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Lien de terminal partagé en lecture seule | Des spectateurs suivent une session via une URL à jeton | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Intégration shell | Marques OSC 133 : sauter entre prompts, afficher le code retour, « relancer la dernière commande » | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Thèmes et polices du terminal | Option police à ligatures, suivre le thème de l'éditeur | S |

---

## 3. Système de plugins servi par GitHub Pages

**Principe :** **seul le core (Bash) est installé par défaut.** Chaque langage, thème, modèle et outil est un plugin installé depuis un registre statique. Aucun backend à nous : GitHub Pages sert JSON + fichiers, le core auto-hébergé télécharge, vérifie et installe.

### 3.1 Architecture

```
Dépôt GitHub (plugins/<id>/…)  ──PR──> CI (build, lint, signature) ──> gh-pages
                                                                       │
https://erwansturzenegger.github.io/All-Lang-Playground/plugins/       │
   ├─ index.json                  registre (liste + dernières versions + sha256)
   ├─ <id>/<version>/manifest.json
   ├─ <id>/<version>/<id>-<version>.tar.gz   (Dockerfile, assets, ESM, templates…)
   └─ index.json.sig              (signature ed25519 optionnelle ; clé publique via PG_REGISTRY_PUBKEY)
                                                                       ▼
core auto-hébergé : récupère l'index → affiche le catalogue → télécharge → vérifie sha256 + signature
                    → décompresse dans /workspace/.alllang/plugins/<id>/<version>/ → active
```

Seul le core parle à Pages (le navigateur n'a pas besoin d'accès cross-origin : pas de CORS, une seule frontière de confiance). Hors ligne : tout ce qui est installé continue de marcher ; le registre est mis en cache.

### 3.2 Registre `index.json`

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

### 3.3 Manifeste de plugin `manifest.json`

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

- **semver** pour `version` ; `compat.core` est une plage semver, `compat.api` la version majeure de l'API d'extension.
- Les **permissions** sont déclarées et affichées à l'installation ; le core les fait respecter (voir 3.5).
- **files[].sha256** + manifeste signé permettent une vérification fine et la détection d'altération.

### 3.4 Types de plugins

| Type | Contenu | Intégration |
|---|---|---|
| **language** | `Dockerfile` (ou référence d'image GHCR), entrée `catalog.json` (commandes de run, extensions, mémoire, env), grammaire CodeMirror (Lezer / mode legacy en ESM), templates, règles de détection (marqueurs, shebang, fichiers de version), icône | Le core fusionne l'entrée dans le catalogue vivant ; le frontend charge la grammaire à la demande ; installer = tirer l'image GHCR ou builder le Dockerfile |
| **ui** | Module(s) ESM + contributions du `manifest.json` | Chargé dynamiquement dans un sandbox (3.5), utilise l'API d'extension |
| **tool** | Image sidecar ou binaire statique + panneau UI (formateurs, linters, serveurs LSP, navigateurs de base) | Tourne dans un conteneur de langage ou un conteneur d'outil dédié ; exposé aux plugins UI via des commandes déclarées |
| **theme** | Variables JSON/CSS pour l'UI + l'éditeur (thème CodeMirror) + palette du terminal | Appliqué en variables CSS ; aucun JS |
| **template** | Squelette de projet (arborescence, variables, commande post-création) | Parcours « Nouveau projet depuis un modèle » |

### 3.5 Plugins UI : API d'extension et sandbox

**Points de contribution** déclarés dans le manifeste, résolus à la demande :

| Point | Exemples |
|---|---|
| `commands` | Entrées de palette avec raccourci optionnel |
| `menus` | Menu contextuel de l'explorateur, de l'éditeur, des onglets, barre d'outils |
| `panels` | Vue latérale, onglet du bas, volet d'aperçu, modale |
| `statusBar` | Éléments à gauche/droite avec gestionnaire de clic |
| `runActions` | Boutons/profils de run supplémentaires (« Run avec couverture », « Benchmark ») |
| `editor` | Décorations (marques de gouttière, indices en ligne, soulignements), actions de code, complétions, survols, keymaps |
| `fileViewers` | Éditeurs personnalisés par extension (`.puml`, `.http`, `.ipynb`, `.pdf`) |
| `settings` | Réglages décrits en JSON-schema, rendus dans l'UI des paramètres |

**Forme de l'API (v1) :** `ctx.commands.register`, `ctx.fs.read/write/list/watch`, `ctx.editor.active()/onChange/decorate`, `ctx.sessions.run/term`, `ctx.docker.exec(lang, cmd)` (avec permission), `ctx.ui.panel/notify/prompt`, `ctx.storage` (KV par plugin), `ctx.http.fetch` (origines déclarées uniquement).

**Options de sandbox (à trancher dans un ADR) :**

| Option | Isolation | Notes |
|---|---|---|
| **iframe sandboxée + RPC `postMessage`** (`sandbox="allow-scripts"`, origine opaque, CSP stricte) | Forte ; pas d'accès au DOM ni aux cookies | **Par défaut.** Les panneaux s'affichent dans l'iframe ; commandes et décorations passent par RPC |
| Web Worker pour les plugins sans UI | Bonne ; pas de DOM | Formateurs, parseurs, linters en calcul pur |
| ShadowRealm (TC39) | Prometteur, peu déployé | À réévaluer ; garder le contrat RPC indépendant du moteur |
| ESM de confiance dans la page | Aucune | Réservé aux plugins officiels signés par la clé du registre |

Les permissions sont vérifiées au niveau du pont RPC (contrôle de capacités), jamais sur la foi du plugin. Limiter le débit et la taille des appels ; pouvoir tuer un plugin fautif sans recharger l'IDE.

### 3.6 Cycle de vie

| Étape | Comportement |
|---|---|
| **Parcourir** | Panneau « Extensions » : recherche, tags, filtre par type, onglets installés/mises à jour, liste des permissions, taille et RAM estimée |
| **Installer (1 clic)** | Le core télécharge manifeste + archive → vérifie sha256 et signature ed25519 de l'index (si une clé publique est définie) → vérifie `compat` → affiche les permissions → installe ; les plugins de langage tirent l'image (progression via le WebSocket de jobs existant) |
| **Mettre à jour** | Vérification en arrière-plan (quotidienne, configurable) ; bouton « Mettre à jour » ; changelog ; politique d'auto-mise à jour (off / patch / minor) ; retour arrière grâce à la version précédente conservée |
| **Désinstaller** | Supprime les fichiers, arrête et supprime sidecar et image (données conservées en option) ; avertit les dépendants |
| **Intégrité** | sha256 par fichier, manifeste signé, `index.json` signé ; rotation de clé via un document `keys/` signé ; refus en cas de divergence ; vérification **sigstore** sans clé en option pour les artefacts de CI |
| **Mode hors ligne** | Registre et archives en cache ; `PG_PLUGIN_REGISTRY=file:///…` ou URL personnalisée pour les miroirs isolés ; `alllang plugin pack/import` pour transporter des plugins sur une clé USB |
| **Télémétrie** | Aucune par défaut ; la récupération du registre est un simple GET |

### 3.7 Contribution et CI

- Les contributeurs ouvrent une **PR qui ajoute `plugins/<id>/`** (manifeste, sources, README, icône, tests).
- CI : validation du schéma, lint des Dockerfile (hadolint), build d'image et test de fumée (« hello world »), budget taille/RAM, vérification des licences, taille du bundle ESM + analyse statique pour les plugins UI, contrôle du bump semver.
- À la fusion sur `main` : la CI construit les archives, calcule les sha256, pousse les images sur GHCR, **signe** (cosign keyless pour les images, clé ed25519 optionnelle pour `index.json`), régénère `index.json` et publie sur la branche `gh-pages`.
- Un fichier `CODEOWNERS` et un indicateur « verified » dans le registre distinguent officiel et communautaire.
- Registres tiers : possibilité d'ajouter des URL de registre supplémentaires avec un avertissement explicite « source non fiable ».

### 3.8 Éléments

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | ADR : architecture des plugins, manifeste v1, modèle de confiance *(v1.0.0)* | Figer les contrats avant le code | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Extraire les 12 langages actuels vers `plugins/lang-*` *(v1.0.0)* | Utiliser notre propre système pour valider le manifeste. Le core ne garde que Bash | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Installeur côté core (télécharger, vérifier, décompresser, activer, désinstaller) *(v1.0.0)* | `server/plugins.go`, endpoints `/_/api/plugins/*`, réutilisation du WebSocket de jobs | L |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Générateur de registre statique + workflow de publication Pages *(v1.0.0)* | Script Go ou Node lancé par GitHub Actions | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Panneau Extensions dans l'UI *(v1.0.0)* | Parcourir, installer, mettre à jour, retirer, dialogue de permissions | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Parcours de premier lancement *(v1.0.0)* | « Core seul » au premier démarrage, lots suggérés (Web, Systèmes, Data science, Logique) | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | sha256 + signature ed25519 optionnelle de `index.json` (au lieu de minisign) *(v1.0.0)* | Clé publique via `PG_REGISTRY_PUBKEY` ; doc de rotation à écrire | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Générateur de plugin de langage `make plugin-new` *(v1.0.0)* | Produit manifeste, Dockerfile, entrée de catalogue, test | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Plugins de thèmes et de modèles | Sans JS, risque minimal, bonnes premières contributions | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Runtime des plugins UI : sandbox iframe + pont RPC + points de contribution | Cœur de l'histoire des extensions | L |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Mode hors ligne et URL de registre personnalisée *(v1.0.0)* | Installations isolées du réseau | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Politiques d'auto-mise à jour et retour arrière | Conserver N versions précédentes | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Vérification sigstore sans clé *(v1.0.0)* | Attestations de provenance pour les builds CI | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Lots / méta-plugins <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie en v1.0.0 : bundles du premier lancement* | Un clic installe un ensemble (`bundle-web` = Node + Deno + PHP) | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Mode développement de plugin | `PG_PLUGIN_DEV=/chemin` recharge à chaud un plugin local, console dans le panneau | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Page web du registre sur Pages *(v1.0.0)* | Catalogue lisible avec captures et recherche | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Notes / statistiques d'usage (opt-in) | Compteurs anonymes côté registre uniquement, jamais depuis le core | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Registres tiers | Ajout d'URL avec confirmation de confiance | S |

---

## 4. Catalogue de plugins de langages (objectif 30+)

RAM = limite mémoire par défaut estimée du sidecar (cgroup). <img src="docs/assets/light.svg" alt="Léger" width="12"> = léger (image sous ~200 Mo et RAM ≤ 256 Mo).

| Langage | Image de base | Outils | Dépendances | RAM | Léger |
|---|---|---|---|---|---|
| **Prolog (SWI-Prolog)** | `swipl:stable` (Debian slim) | `swipl`, REPL, `plunit`, `swipl -g main`, `pldoc` | `pack_install`, packs locaux dans `/cache/swipl` | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| Prolog (Scryer, Trealla) | build Rust / Alpine | `scryer-prolog`, `tpl` pour du Prolog ISO rapide | bibliothèques incluses | 128 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| Node.js | `node:22-slim` | npm, pnpm, tsx, TypeScript | npm/pnpm | 512 Mo | |
| Bun | `oven/bun` | runtime, bundler | bun install | 512 Mo | |
| Deno (TypeScript) | `denoland/deno` | `deno run/test/fmt/lint` | imports `npm:` / `jsr:` | 512 Mo | |
| Python | `python:3.13-slim` | uv, pip | PEP 723, uv | 512 Mo | |
| Java (+ script Kotlin) | `eclipse-temurin:21` | JBang, Maven | JBang `//DEPS`, Maven | 1024 Mo | |
| Go | `golang:1.23` | go, gopls en option | go mod | 512 Mo | |
| Rust | `rust:slim` | rustc, cargo, clippy, rustfmt | cargo | 1024 Mo | |
| C / C++ | `gcc` / Debian | gcc, g++, clang-format, CMake, make, gdb | Conan / vcpkg en option | 512 Mo | |
| PHP | `php:8.3-cli` | Composer | Composer | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| Ruby | `ruby:3.3-slim` | Bundler | Bundler | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| .NET | `mcr.microsoft.com/dotnet/sdk:8.0` | `csrun`, CLI dotnet | NuGet | 1024 Mo | |
| Lua / LuaJIT | `alpine` + lua | lua 5.4, luajit, luarocks | LuaRocks | 64 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **Haskell** | `haskell:9` | GHC, cabal, stack, ghci | Hackage via cabal/stack | 1536 Mo | |
| **OCaml** | `ocaml/opam` | opam, dune, utop | opam | 768 Mo | |
| **Elixir** | `elixir:1.17-slim` | mix, iex | Hex | 512 Mo | |
| **Erlang** | `erlang:27-slim` | erl, rebar3 | rebar3 / Hex | 384 Mo | |
| **Clojure** | `clojure:temurin` + babashka | clj, deps.edn, babashka (`bb`) | deps.edn, Clojars | 1024 Mo (bb seul : 128 Mo <img src="docs/assets/light.svg" alt="Léger" width="12">) | |
| **Scala** | Temurin + scala-cli | scala-cli, sbt en option | `//> using dep` | 1280 Mo | |
| **Kotlin (kotlinc natif)** | Temurin + kotlinc | kotlinc, REPL kotlin, kscript | Maven / Gradle | 1024 Mo | |
| **Swift** | `swift:slim` | swift, SwiftPM | SwiftPM | 1024 Mo | |
| **Zig** | `alpine` + archive zig | zig build/run/test | `build.zig.zon` | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **Nim** | `nimlang/nim:alpine` | nim, nimble | nimble | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **Crystal** | `crystallang/crystal:alpine` | crystal, shards | shards | 512 Mo | |
| **Dart** | `dart:stable` | dart run/test/format | pub | 512 Mo | |
| **Perl** | `perl:slim` | perl, cpanm | cpanm / carton | 128 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **Racket / Scheme** | `racket/racket` (+ option Chibi/Guile) | racket, raco | raco pkg | 384 Mo | |
| **Common Lisp** | `clfoundation/sbcl` | SBCL, Quicklisp, ASDF | Quicklisp | 512 Mo | |
| **Fortran** | Debian + `gfortran` | gfortran, fpm | fpm | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **COBOL** | Debian + `gnucobol` | `cobc -x`, GnuCOBOL | copybooks | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **Ada** | Debian + `gnat` | gnatmake, gprbuild, alire | Alire | 512 Mo | |
| **Assembleur** | Debian + `nasm` | nasm, ld, gdb, objdump (x86-64 ; qemu-user pour ARM/RISC-V) | aucune | 128 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **Elm** | Node slim + elm | elm make/repl | paquets elm | 384 Mo | |
| **Gleam** | `ghcr.io/gleam-lang/gleam` | gleam run/test (cibles BEAM + JS) | Hex | 384 Mo | |
| **V** | Debian + v | v run/test | vpm | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **D** | `dlang2/dmd` / ldc | dmd, ldc2, dub | dub | 384 Mo | |
| **Haxe** | `haxe` | haxe, hashlink, neko | haxelib | 384 Mo | |
| **SQL (SQLite)** | Alpine + sqlite3 | shell sqlite3, `.read` | aucune | 64 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **SQL (DuckDB)** | binaire statique `duckdb` | CLI duckdb, parquet/csv | extensions | 512 Mo | |
| **SQL (PostgreSQL)** | `postgres:17-alpine` + psql | instance PG éphémère par projet | extensions | 512 Mo | |
| **WebAssembly** | Alpine + wasmtime, wabt | wasmtime, wat2wasm, wasm-tools | cible cargo `wasm32-wasip1` | 256 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| **Brainfuck** (pour le fun) | Alpine + `bf` (C, 20 lignes) | interpréteur + débogueur pas à pas | aucune | 16 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |
| Pack ésotérique (fun) | Alpine | Befunge, Whitespace, Piet, LOLCODE | aucune | 32 Mo | <img src="docs/assets/light.svg" alt="Léger" width="12"> |

### Éléments

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | **Plugin Prolog (SWI-Prolog)** *(v1.0.0)* | Langage vitrine : run via `swipl -q -g main -t halt {file}`, `.pl`/`.pro`/`.plt`, installation de packs, plunit, terminal REPL `?-`, mode CodeMirror legacy | M |
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | Console de requêtes Prolog (voir §5.5) | `?-` interactif avec pagination des solutions, sans terminal | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Extras Prolog : runtime alternatif Scryer/Trealla (choix `"prolog": "scryer"` dans `.alllang.json`), `tabling`, exemples CLP(FD), tau-prolog dans le navigateur pour des runs à zéro RAM | Options légères, orientées ISO | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Vague 1 (légers et populaires) : Zig, Perl, Elixir, Haskell, Dart, Kotlin, Swift, SQLite <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie en v1.0.0 : Perl, Dart, Swift, SQL ; Kotlin via le plugin Java* | Forte demande, Dockerfiles simples | M chacun |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Vague 2 : OCaml, Clojure, Scala, Racket, Common Lisp, Erlang, Crystal, Nim <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie en v1.0.0 : Julia, R* | Nécessite une organisation de cache de dépendances par outil | M chacun |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Vague 3 (rétro et niche) : Fortran, COBOL, Ada, Assembleur, D, V, Haxe, Elm, Gleam <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie en v1.0.0 : Fortran, COBOL, Ada, Assembly* | Surtout des images basées sur apt | S–M chacun |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Terrains de jeu SQL (SQLite, DuckDB, PostgreSQL) <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie en v1.0.0 : SQLite, DuckDB ; pas encore de visionneuse de tables* | Plugin UI visionneuse de tables (§5.4) | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | WebAssembly + Brainfuck + pack ésotérique | Valeur démo, très petits | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Images multi-arch (amd64 + arm64) pour tout ce qui précède *(v1.0.0)* | Apple Silicon, Raspberry Pi | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Modèles « hello world » et « projet » par langage *(v1.0.0)* | Inclus dans chaque plugin ; alimente le test de fumée de la CI | S |

---

## 5. Plugins divers

Tout ce qui suit est livré sous forme de plugin (types : `ui`, `tool`, `theme`, `template`). <img src="docs/assets/container.svg" alt="Conteneur requis" width="12"> = nécessite l'accès à un conteneur de langage.

### 5.1 Gestion de versions

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | **Panneau Git** | État, stage/unstage, commit, diff (côte à côte et en ligne), branches, graphe de log, blame en gouttière, stash ; `git` s'exécute dans le core | L |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Gestion des identifiants Git | PAT par hôte chiffré dans la config du workspace ; transfert d'agent SSH en option | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Résolveur de conflits de fusion | Vue à 3 volets, garder le nôtre / le leur / les deux | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Intégration GitHub/GitLab | Lister PR/issues, ouvrir dans le navigateur, créer un Gist (voir 5.8) | M |

### 5.2 Intelligence du code <img src="docs/assets/container.svg" alt="Conteneur requis" width="12">

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **Pont LSP** | Le serveur de langage tourne dans le conteneur du langage, proxy WebSocket/stdio via le core, client LSP CodeMirror : complétion, survol, aller à la définition, renommage, diagnostics. **Contrôle de la RAM :** désactivé par défaut, bascule par langage, limite mémoire et arrêt du serveur au repos, élément de barre de statut montrant sa RSS | L |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Formateurs | prettier, black/ruff format, gofmt, rustfmt, clang-format, google-java-format, php-cs-fixer, rubocop, mix format ; réglage « formater à l'enregistrement » | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Linters | eslint, ruff, clippy, golangci-lint, shellcheck, hadolint ; panneau de problèmes + marques en gouttière | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Débogueur (DAP)** <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie : Python (debugpy), Node.js et TypeScript (js-debug) ; C/C++, Java et C# ensuite* | Points d'arrêt, pas à pas, variables, pile d'appels via debugpy, delve, JDWP, lldb, inspecteur node ; panneau UI | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Lanceur de tests avec vue des résultats | Détecte JUnit, pytest, go test, cargo test, jest/vitest, PHPUnit, RSpec, dotnet test ; arbre de résultats, relancer les échecs, clic pour aller à l'erreur | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Surcouche de couverture | Coloration en gouttière depuis lcov/coverage.py/jacoco | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Vue plan / symboles | Via LSP ou ctags | S |

### 5.3 Exécution et analyse

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **Graphe mémoire/CPU par run** | Courbe de RSS et CPU par run à partir des échantillons du watchdog existant ; pic, durée, état final, historique des N derniers runs | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **Comparateur de benchmarks multi-langages** | Même algorithme (fib, crible, nbody...) en N langages ; exécute chacun N fois, rapporte temps et RAM max, graphiques en barres ; jeu de benchmarks fourni | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Profileur / flamegraph | `perf`, py-spy, async-profiler, pprof, cargo-flamegraph ; visionneuse SVG | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Explorateur d'assembleur (type godbolt)** | Vue scindée : source à gauche, assembleur à droite avec correspondance de lignes et surbrillance ; gcc/clang/rustc/go/zig/javap/ghc ; options d'optimisation ; diff entre deux compilateurs | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Aperçu WASM | Compiler Rust/C/Zig/AssemblyScript en wasm et l'exécuter dans une iframe ; visionneuse wat | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Estimateur de complexité | Lancer avec des entrées croissantes et ajuster une courbe O(n) | M |

### 5.4 Documents et diagrammes

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Aperçu Markdown | Aperçu scindé en direct, maths (KaTeX), listes de tâches, saveur GitHub | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Visionneuse Mermaid / PlantUML / Graphviz / D2 | Rendu dans le sandbox ou un conteneur d'outil ; export SVG/PNG | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Visionneuse d'images / SVG | Zoom, déplacement, damier, dimensions ; bascule vers la source SVG | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Visionneuse PDF | pdf.js dans le sandbox | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Visionneuse de tables CSV/TSV/Parquet | Tri, filtre, graphiques rapides | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Visionneuse hexadécimale | Pour binaires et sorties d'assembleur | S |

### 5.5 Notebooks et consoles <img src="docs/assets/container.svg" alt="Conteneur requis" width="12">

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **Console de requêtes Prolog** | Invite `?-` sur un toplevel `swipl` persistant ; `;` pour la solution suivante, liaisons joliment affichées, bascule trace/spy, chargement du fichier courant en un clic | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Notebooks multi-langages** | `.alllang.nb` (import/export `.ipynb`) ; cellules dans n'importe quel langage installé avec un noyau persistant (protocole REPL par langage) ; sorties riches (tables, images, HTML) | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Panneau REPL pour tout langage | Python, node, irb, ghci, utop, iex, clj, julia... avec le REPL natif du langage | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Brouillon | Tampon jetable exécuté instantanément sans créer de fichier | S |

### 5.6 Web et données

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **Client REST** | Fichiers `.http` / `.rest` (syntaxe VS Code REST Client), variables, environnements, visionneuse JSON en arbre ; les requêtes partent du core | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Navigateur de base de données** | Explorateur de fichier SQLite, connexions Postgres/MySQL, éditeur de requêtes avec grille de résultats, arbre de schéma, export CSV | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Visionneuse Docker Compose | Lit `docker-compose.yml`, affiche services, ports, état ; démarrage/arrêt via le socket-proxy | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Client WebSocket / GraphQL / gRPC | Même famille de panneaux que le client REST | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Serveur HTTP factice | Lance un stub depuis un fichier OpenAPI | M |

### 5.7 Outils de productivité

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Gestionnaire de snippets | Snippets par langage avec tabulations, import du JSON de snippets VS Code | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Raccourcis Vim / Emacs | `@replit/codemirror-vim` et keymap emacs, bascule dans la barre de statut | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Testeur de regex** | Correspondances et groupes en direct ; saveurs JS, PCRE, Python, Go RE2, Java, Rust (exécution dans le vrai runtime) | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Outils JSON / YAML / TOML / XML | Formater, valider, convertir, requêtes JSONPath/jq/yq, diff ; base64, URL, décodage JWT, hachages | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Outil de diff | Comparer deux fichiers, deux onglets, ou un fichier au HEAD git | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Collecteur TODO / FIXME | Agrégation dans un panneau via ripgrep | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Minuteur Pomodoro | Minuteur en barre de statut avec notifications | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Calculatrice et convertisseur d'unités | Dans la palette | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Sélecteur de couleur / contraste | Pastilles en ligne dans CSS/SVG | S |

### 5.8 Collaboration et partage

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Collaboration en temps réel** | CRDT Yjs via un relais WebSocket dans le core ; curseurs partagés, présence, mode suivi ; salle par fichier avec jetons d'invitation | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Lien public de snippet en lecture seule** | Partager un fichier ou une sélection via un lien signé immuable avec expiration ; « exécuter » désactivé par défaut | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Export vers GitHub Gist | Nécessite un jeton utilisateur, envoi à sens unique | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Widget intégrable | `<iframe>` d'un snippet en lecture seule pour des articles de blog | M |

### 5.9 Recherche et navigation

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Recherche de code sans service cloud | Index local (trigrammes ou ctags + ripgrep), recherche de symboles dans le workspace, « trouver les références » sans serveur de langage | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Signets sémantiques | Marquer des lignes, liste de sauts, notes | S |

### 5.10 Apprentissage et entraînement

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Intégration Exercism** | Télécharger les exercices avec la CLI Exercism dans le conteneur du langage, lancer les tests, soumettre | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Aide Advent of Code** | Cookie de session conservé localement, récupération de l'entrée, modèle par jour, chrono parties 1/2 | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Pack de katas / défis | Exercices courts hors ligne avec cas de test par langage (FizzBuzz jusqu'au parcours de graphe) | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Comparateur façon Rosetta | La même tâche dans 5 langages côte à côte | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Parcours d'apprentissage | Mini-cours guidés sous forme de plugins de modèles (« Prolog en 20 étapes ») | M |

### 5.11 Thèmes et apparence

| Prio | Plugin | Idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Pack de thèmes | Solarized, Dracula, Nord, Gruvbox, One Dark, GitHub, contraste élevé, daltonisme | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Packs d'icônes | Icônes de fichiers par extension | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Pack de polices | JetBrains Mono, Fira Code à ligatures, embarquées localement (sans CDN) | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Éditeur de thème | Retouches en direct, export en plugin de thème | M |

---

## 6. Autres axes

### 6.1 Sécurité

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | **Socket-proxy** pour l'API Docker | Le core monte `docker.sock` (équivalent root). Placer un proxy filtrant (liste blanche d'endpoints, conteneurs limités par label, pas de privileged ni de montages hôte) entre le core et le démon | M |
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | Revue des réglages de durcissement | `--cap-drop ALL`, `no-new-privileges`, rootfs en lecture seule quand possible, profil seccomp, plafonds pids/ulimit par sidecar | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Support **Docker rootless / Podman** | Supprime le socket équivalent root ; variante compose documentée ; test de la délégation cgroup v2 | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Durcissement du login | Limitation de débit et verrouillage, vérification des flags de cookie, revue CSRF, journal d'audit | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | 2FA TOTP | RFC 6238 en plus du mot de passe, codes de secours | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Quotas disque | Limite de taille par workspace/utilisateur, alertes, panneau `du`, nettoyage des caches | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Mode multi-utilisateurs | Utilisateurs, workspaces séparés, sidecars et quotas par utilisateur, rôle admin | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | OIDC / SSO | GitHub, Google, Keycloak, Authentik ; correspondance groupes-rôles | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Runtimes d'isolation renforcée | gVisor (`runsc`), Kata, Firecracker au choix par langage pour du code non fiable | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Politique réseau par sidecar | `none` / `proxy-only` / `full` ; liste blanche de sortie vers les registres de paquets | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Coffre à secrets | Variables d'environnement chiffrées injectées dans les runs, masquées en sortie | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Fuzzing et tests de propriétés des chemins fs | Traversée, courses sur symlinks, normalisation unicode, chemins longs (voir 6.6) | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Releases signées et SBOM | Signatures cosign et SPDX pour le core et les images | S |

### 6.2 Performance et RAM

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Idle-stop plus fin | Délai par langage, « arrêter sans session ni port en écoute », surcharge par sidecar dans l'UI | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **Pré-chauffage** | Démarrer le conteneur du dernier langage utilisé à l'ouverture du projet ; préchauffage prédictif en option | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **AppCDS / CDS pour Java** | Archive de classes pré-construite pour JDK et JBang afin de réduire le démarrage JVM ; option `-XX:TieredStopAtLevel=1`, `-Xshare:auto` | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Images de base partagées | Couche commune aux plugins de langages (Debian slim + tini + bash) pour réduire disque et temps de pull | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Pull paresseux d'images | eStargz / lazy pulling `containerd` ou zstd:chunked pour démarrer avant la fin du téléchargement | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Snapshot CRIU** | Geler les sidecars inactifs sur disque au lieu de les arrêter ; reprise en ms avec leur état | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Conseiller mémoire | Suggérer des limites d'après la RSS max observée par langage ; alerter si la somme des limites dépasse la RAM hôte | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Cache de compilation | ccache, sccache, démon Gradle/Maven désactivé par défaut, dossiers incrémentaux dans `/cache` | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Découpage du bundle | Garder le bundle initial sous ~460 Ko malgré les nouvelles fonctions ; chunks paresseux par plugin | M |

### 6.3 UX

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | Interface de paramètres <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie : fenêtre de réglages (Ctrl/⌘+,) avec Général, Éditeur, Exécution, Clavier* | Réglages éditeur, terminal, run, mémoire, thème avec JSON schema ; stockés dans `/workspace/.alllang/settings.json` ; surcharge par projet | M |
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | Raccourcis clavier configurables <img src="docs/assets/done.svg" alt="Fait" width="14"> *en partie : raccourcis modifiables dans Réglages > Clavier* | Éditeur de raccourcis, préréglages importables (VS Code, JetBrains, Vim) | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Éditeur scindé | Éditeurs côte à côte ou en grille, glisser un onglet pour scinder | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Minimap et fil d'Ariane | Aperçu du défilement, fil d'Ariane chemin/symbole | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | **PWA hors ligne** | Service worker pour la coque de l'UI, installable sur bureau/mobile, bandeau hors ligne | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Affichage mobile / tablette | Panneaux adaptatifs, barre tactile (Tab, Échap, flèches), touches de terminal à l'écran | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Espaces de travail / multi-projets | Sélecteur, projets récents, onglets et disposition restaurés par projet | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Améliorations de l'arborescence | Déplacement par glisser-déposer, multi-sélection, couleurs d'état git, grisage `.gitignore` | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Rechercher/remplacer dans les fichiers | Aperçu et application des remplacements avec annulation | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Analyse de la sortie | Des problem matchers transforment la sortie du compilateur en problèmes cliquables | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Mode zen, épinglage d'onglets, défilement collant | Petites finitions | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Visite d'accueil | Court parcours interactif avec un hello-world par langage | S |

### 6.4 Observabilité

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Endpoint Prometheus `/metrics` | RSS du core, RSS/CPU/limite/compteur d'OOM par sidecar, sessions par état, durées de run, jobs d'installation ; derrière auth ou jeton dédié | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Historique RAM et CPU | Tampon circulaire sur disque (24 h) avec graphe dans le panneau Langages | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Logs structurés | Logs JSON avec niveaux et ids de requête ; panneau de consultation | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Endpoints de santé | `/healthz`, `/readyz`, `HEALTHCHECK` Docker | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Tableau de bord Grafana | JSON fourni dans `deploy/` | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Piste d'audit | Qui a lancé quoi et quand (multi-utilisateurs) | M |

### 6.5 Distribution

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | **Images de langages pré-construites sur GHCR** *(v1.0.0)* | Installation en quelques secondes au lieu d'un build (parfois des dizaines de minutes). Tags par version, installation par digest ; une image n'est reconstruite que si son empreinte change (reconstruction hebdomadaire planifiée encore à faire) | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Pipeline de release *(v1.0.0)* | Releases taguées, changelog, image du core sur GHCR, multi-arch (amd64/arm64) | M |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | **Support ARM** *(v1.0.0)* | Builds arm64 du core et de toutes les images ; CI QEMU + runners natifs | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Support Podman et compose rootless | Voir 6.1 ; documenter `podman-compose` / quadlet | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | **Chart Helm** | Déploiement Kubernetes (sidecars en pods via un backend Kubernetes, ou DinD en première étape) | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Backend runtime Kubernetes | Remplacer les appels API Docker par une interface avec implémentations Docker et K8s | L |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Installeur en une ligne et commande de mise à jour | `curl … \| sh` qui vérifie les prérequis ; `make upgrade` | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Mode binaire unique | Core + UI embarquée + plugins optionnels intégrés, en asset de release | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Modèles Homebrew / Nix / Unraid / TrueNAS | Adoption plus simple en home-lab | S |

### 6.6 Qualité

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | **Test e2e de fumée en CI** *(v1.0.0)* | Core + `lang-lua` installés par build local, hello via WebSocket (`.github/scripts/e2e.sh`) | M |
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | **Tests e2e Playwright en CI** | Connexion, ouverture de fichier, run Java/Python, kill, upload, proxy de ports ; contre la stack compose | M |
| <img src="docs/assets/p-now.svg" alt="Maintenant" width="12"> | Couverture Go unitaire/intégration | Étendre `app_test.go` et `detect_test.go` ; mock de l'API Docker ; seuil de couverture | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Fuzzing des chemins fs | Fuzzing natif Go sur le nettoyage de chemins, la résolution de symlinks, l'extraction d'archives (zip-slip), les noms d'upload | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Tests de charge | k6/vegeta : N sessions parallèles, diffusion WS, précision du watchdog mémoire, fiabilité du kill | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Lint et analyse statique | `golangci-lint`, `govulncheck`, `eslint`/`tsc --strict`, `trivy` sur les images | S |
| <img src="docs/assets/done.svg" alt="Fait" width="14"> | Mises à jour de dépendances *(v1.0.0)* | Renovate/Dependabot pour Go, npm, images Docker de base | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Régression visuelle | Diffs de captures pour les dispositions et thèmes principaux | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Audit d'accessibilité | Navigation clavier, rôles ARIA, contraste, libellés lecteur d'écran | M |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Tests de chaos | Tuer le démon, remplir le disque, OOM d'un sidecar, vérifier la reprise | M |

### 6.7 Documentation et communauté

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Guide d'auteur de plugin | Référence du manifeste, référence de l'API d'extension, tutoriels (« votre premier plugin de langage en 15 minutes ») | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Modèles d'issues / PR, labels, `good first issue` | Accueil des contributeurs | S |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Site de docs sur GitHub Pages | Même site que le registre : docs, catalogue de plugins, référence d'API | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Mode démo | Démo publique en lecture seule avec limites strictes, ou GIF/vidéo enregistrée | M |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Architecture decision records | `docs/adr/` pour les décisions clés (plugins, sandbox, runtime) | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Code de conduite, gouvernance, vote sur la roadmap | Espace Discussions | S |

### 6.8 Internationalisation

| Prio | Élément | Pourquoi / idée | Effort |
|---|---|---|---|
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Cadre i18n dans l'UI | Catalogues de messages (ICU léger), sélecteur de langue dans les paramètres, script d'extraction des clés, chaîne de repli | M |
| <img src="docs/assets/p-next.svg" alt="Ensuite" width="12"> | Langues : anglais, français (existant), puis espagnol, allemand, portugais (BR), italien, japonais, chinois simplifié, russe, arabe (RTL) | Catalogues apportés par la communauté via PR | S par langue |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | i18n des plugins | Bloc `i18n` dans les manifestes et fichiers de traduction dans les plugins UI | S |
| <img src="docs/assets/p-later.svg" alt="Plus tard" width="12"> | Formats selon la locale | Dates, nombres, tailles | S |
| <img src="docs/assets/p-nice.svg" alt="Bonus" width="12"> | Support de la mise en page RTL | Panneaux en miroir, exceptions pour le terminal | M |

---

## Ordre suggéré

1. <img src="docs/assets/done.svg" alt="Fait" width="14"> **Fondations (v1.0.0) :** spécification et manifeste des plugins, langages extraits en plugins, images multi-arch sur GHCR, pipeline de release. Reste : socket-proxy, interface de paramètres, CI Playwright.
2. <img src="docs/assets/done.svg" alt="Fait" width="14"> **Valeur (v1.0.0) :** gestionnaire de versions avec `.alllang.json` + détection, panneau Extensions, assistant de premier lancement, plugin Prolog et 27 plugins de langage, terminal par langage, ARM. Reste : panneau Git, formateurs/linters, terminaux persistants (façon tmux), PWA.
3. **Profondeur (Later) :** LSP, DAP, notebooks, explorateur façon godbolt, comparateur de benchmarks, multi-utilisateurs + OIDC, collaboration, CRIU, Helm.
4. **Plaisir (Nice to have) :** langages ésotériques, Pomodoro, katas, parcours d'apprentissage, éditeur de thème.
