# Plugin registry

`index.json` is the static registry served by GitHub Pages. The release workflow replaces this directory with the registry of the release (`index.json`, `index.json.sig` when signed, and `<id>/<version>/` manifests and archives). Until the first release the file below is an empty placeholder and the site falls back to `assets/plugins-fallback.json` (regenerate with `site/build-fallback.sh`).

Specification: [docs/PLUGINS.md](../../docs/PLUGINS.md).

---

`index.json` est le registre statique servi par GitHub Pages. Le workflow de release remplace ce dossier par le registre de la version. Avant la première release, le fichier est un espace réservé vide et le site utilise `assets/plugins-fallback.json` (à régénérer avec `site/build-fallback.sh`).
