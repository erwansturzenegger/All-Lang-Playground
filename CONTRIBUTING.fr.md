[English](CONTRIBUTING.md) | **Français**

# Contribuer

Les contributions sont bienvenues : issues, nouveaux langages, corrections, traductions.

## Principes

1. **Légèreté d'abord.** Chaque Mo de RAM et chaque Ko de bundle compte. Pas de framework frontend, pas de nouvelle dépendance Go sans bonne raison (aujourd'hui il n'y en a que deux).
2. **Rapidité.** Un run doit démarrer en moins d'une seconde quand le langage est installé.
3. **Licences permissives uniquement** pour ce qui est embarqué (MIT, BSD, Apache-2.0, ISC). Toute nouvelle dépendance doit être ajoutée à [`THIRD_PARTY.fr.md`](THIRD_PARTY.fr.md).

## Structure

| Dossier | Contenu |
|---|---|
| `server/` | backend Go (package unique `main`), UI embarquée via `go:embed` depuis `server/web/` (généré) |
| `frontend/` | TypeScript vanilla + esbuild, CodeMirror 6, xterm.js |
| `langs/` | `catalog.json` + un Dockerfile par langage |
| `deploy/` | exemples de configuration Caddy et nginx |
| `docs/ARCHITECTURE.fr.md` | architecture et contrat d'API complet |

## Développement

```bash
cp .env.example .env            # PG_PASSWORD ≥ 8 caractères
make up                         # stack complète dans Docker
cd frontend && npm ci && npm run typecheck && npm run build
docker run --rm -v "$PWD/server":/src -w /src golang:1.27-bookworm go test -race ./...
```

`npm run dev` dans `frontend/` lance un backend factice (sans Docker) pour travailler sur l'UI.

## Ajouter un langage

1. `langs/<id>/Dockerfile` : base officielle Debian bookworm, `bash git curl ca-certificates procps`, caches dans `/cache/<outil>`, `WORKDIR /workspace`, pas d'`ENTRYPOINT`/`CMD` bloquant, versions épinglées quand c'est possible.
2. Une entrée dans `langs/catalog.json` (voir `docs/ARCHITECTURE.fr.md`).
3. `make lang L=<id>`, puis testez un fichier seul **et** un projet depuis l'UI.
4. Mettez à jour le tableau du README (`README.md` et `README.fr.md`) et `THIRD_PARTY.md` / `THIRD_PARTY.fr.md` (versions et licences).

## Pull requests

- Une PR par sujet, avec une description du « pourquoi ».
- La CI (typecheck, build, `go vet`, tests, build Docker) doit passer.
- La documentation existe en anglais et en français : mettez à jour les deux versions.
- Pour un changement visible dans l'UI, joignez une capture d'écran.
