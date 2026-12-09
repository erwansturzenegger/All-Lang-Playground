package main

import (
	"fmt"
	"sort"
	"strings"
)

// ReleaseMeta is everything the release notes are generated from.
type ReleaseMeta struct {
	Release     string       `json:"release"`  // v1.0.0
	Repo        string       `json:"repo"`     // owner/name
	Commit      string       `json:"commit"`   // full SHA
	Date        string       `json:"date"`     // RFC 3339
	Previous    string       `json:"previous"` // previous tag or ""
	Images      []ImageMeta  `json:"images"`   // core + language images
	BuildImages []FromDigest `json:"buildImages"`
	Actions     []ActionUse  `json:"actions"`
	GoModules   []Dep        `json:"goModules"`
	Npm         []Dep        `json:"npm"`
	Assets      []string     `json:"assets"`
}

// NotesInput bundles the inputs of RenderNotes.
type NotesInput struct {
	Meta     ReleaseMeta
	Commits  []Commit
	Plugins  []*Manifest
	Excluded string // contents of plugins/EXCLUDED.md ("" if none)
}

func mb(b int64) string { return fmt.Sprintf("%.1f MB", float64(b)/1e6) }

func shortDigest(d string) string {
	d = strings.TrimPrefix(d, "sha256:")
	if len(d) > 12 {
		d = d[:12]
	}
	return "sha256:" + d
}

func pagesURL(repo string) string {
	owner, name, _ := strings.Cut(repo, "/")
	return fmt.Sprintf("https://%s.github.io/%s/", strings.ToLower(owner), name)
}

func esc(s string) string { return strings.NewReplacer("|", "\\|", "\n", " ").Replace(s) }

var typeOrder = []struct{ typ, title string }{
	{"feat", "Features"}, {"fix", "Bug fixes"}, {"perf", "Performance"}, {"refactor", "Refactoring"},
	{"docs", "Documentation"}, {"test", "Tests"}, {"build", "Build system"}, {"ci", "CI and release"},
	{"style", "Style"}, {"chore", "Chores"}, {"revert", "Reverts"}, {"other", "Other changes"},
}

// RenderNotes produces the GitHub release notes (Markdown, English with a short French summary).
func RenderNotes(in NotesInput) string {
	m := in.Meta
	ver := strings.TrimPrefix(m.Release, "v")
	repoURL := "https://github.com/" + m.Repo
	var core *ImageMeta
	var langs []ImageMeta
	for i := range m.Images {
		if m.Images[i].Kind == "core" {
			core = &m.Images[i]
		} else {
			langs = append(langs, m.Images[i])
		}
	}
	manifests := map[string]*Manifest{}
	for _, p := range in.Plugins {
		if p.Language != nil {
			manifests[p.Language.ID] = p
		}
	}
	order := map[string]int{}
	for i, p := range in.Plugins {
		if p.Language != nil {
			order[p.Language.ID] = i
		}
	}
	sort.SliceStable(langs, func(i, j int) bool {
		a, b := order[langs[i].Lang], order[langs[j].Lang]
		if a != b {
			return a < b
		}
		return langs[i].Lang < langs[j].Lang
	})
	built, reused := 0, 0
	for _, im := range m.Images {
		if im.Reused {
			reused++
		} else {
			built++
		}
	}
	nFeat, nFix := 0, 0
	for _, c := range in.Commits {
		switch c.Type {
		case "feat":
			nFeat++
		case "fix":
			nFix++
		}
	}
	nLang := len(manifests)

	var b strings.Builder
	w := func(f string, a ...any) { fmt.Fprintf(&b, f+"\n", a...) }

	w("# allLang Playground %s", m.Release)
	w("")
	w("## TL;DR")
	w("")
	if m.Previous == "" {
		w("- First stable release: a web IDE with a ~10 MB core and **%d languages** you install on demand (plus Bash built in).", nLang)
	} else {
		w("- **%d language plugins** (%d images) plus Bash built in. %s since %s: %s, %s.", nLang, len(langs), plural(len(in.Commits), "change", "changes"), m.Previous, plural(nFeat, "feature", "features"), plural(nFix, "fix", "fixes"))
	}
	w("- **%s built** in this release, **%d reused unchanged** from earlier releases (an identical image is never rebuilt).", plural(built, "image", "images"), reused)
	if core != nil {
		w("- Core image: `%s` (%s).", core.Ref, platformList(core))
		w("- Install: `docker pull %s`, then pick your languages in the UI (first-run wizard).", core.Ref)
	}
	w("- Every image is multi-arch (amd64 + arm64), signed with cosign, attested (build provenance) and has an SPDX SBOM.")
	w("- Language registry: %splugins/index.json", pagesURL(m.Repo))
	tr := trivyTotals(m.Images)
	w("- Vulnerability scan (fixed vulnerabilities only): %d critical, %d high across all images.", tr.Critical, tr.High)
	if m.Previous != "" {
		w("- Full diff: [%s...%s](%s/compare/%s...%s)", m.Previous, m.Release, repoURL, m.Previous, m.Release)
	}
	w("")

	w("## Quick start")
	w("")
	w("Create a `.env` with `PG_PASSWORD` (8+ characters) and `PG_SECRET` (`openssl rand -hex 32`), then:")
	w("")
	ref := "ghcr.io/" + strings.ToLower(strings.SplitN(m.Repo, "/", 2)[0]) + "/alllang-core:" + ver
	if core != nil {
		ref = core.Ref
	}
	w("```yaml")
	w("services:")
	w("  core:")
	w("    image: %s", ref)
	w("    container_name: pg-core")
	w("    restart: unless-stopped")
	w("    ports:")
	w("      - \"127.0.0.1:7000:7000\"   # local only; never expose without PG_PASSWORD and HTTPS")
	w("    environment:")
	w("      PG_PASSWORD: ${PG_PASSWORD:?set PG_PASSWORD in .env}")
	w("      PG_SECRET: ${PG_SECRET:-}")
	w("      PG_WORKSPACE_VOLUME: alllang-workspace")
	w("      PG_CACHE_VOLUME: alllang-cache")
	w("    volumes:")
	w("      - alllang-workspace:/workspace")
	w("      - alllang-cache:/cache")
	w("      - /var/run/docker.sock:/var/run/docker.sock   # = root on the host")
	w("    cap_add: [SYS_PTRACE]")
	w("    mem_limit: 256m")
	w("volumes:")
	w("  alllang-workspace: { name: alllang-workspace }")
	w("  alllang-cache: { name: alllang-cache }")
	w("```")
	w("")
	w("Then `docker compose up -d` and open http://127.0.0.1:7000.")
	w("")

	// Highlights
	w("## Highlights")
	w("")
	hl := 0
	for _, c := range in.Commits {
		if c.Breaking {
			w("- **Breaking:** %s", commitLine(c, repoURL))
			hl++
		}
	}
	for _, c := range in.Commits {
		if c.Type == "feat" && !c.Breaking && hl < 8 {
			w("- %s", commitLine(c, repoURL))
			hl++
		}
	}
	if hl == 0 {
		w("- Maintenance release: see the changelog below.")
	}
	w("")

	// Changelog
	w("## Changelog")
	w("")
	if len(in.Commits) == 0 {
		w("No changes.")
		w("")
	}
	for _, t := range typeOrder {
		var items []Commit
		for _, c := range in.Commits {
			ct := c.Type
			if !isKnownType(ct) {
				ct = "other"
			}
			if ct == t.typ {
				items = append(items, c)
			}
		}
		if len(items) == 0 {
			continue
		}
		w("### %s", t.title)
		w("")
		for _, c := range items {
			w("- %s", commitLine(c, repoURL))
		}
		w("")
	}

	// Everything
	w("## Everything this release uses")
	w("")
	w("### Core image")
	w("")
	if core != nil {
		w("| Image | Tag | Digest | Platforms | Size (amd64 / arm64) | Status |")
		w("|---|---|---|---|---|---|")
		w("| `%s` | `%s` | `%s` | %s | %s | %s |", core.Repo, strings.TrimPrefix(core.Ref, core.Repo+":"), shortDigest(core.Digest), platformList(core), sizeCell(core), statusCell(core))
		w("")
	}
	if len(m.BuildImages) > 0 {
		w("### Build base images")
		w("")
		w("Upstream images the core and the language images are built from, pinned by digest at build time:")
		w("")
		w("| Image | amd64 digest | arm64 digest |")
		w("|---|---|---|")
		for _, f := range m.BuildImages {
			w("| `%s` | `%s` | `%s` |", f.Ref, dash(shortDigest0(f.Digests["linux/amd64"])), dash(shortDigest0(f.Digests["linux/arm64"])))
		}
		w("")
	}

	w("### Language images (%d)", len(langs))
	w("")
	w("| Language | Line | Tool version | Image | Digest | Base image | Size amd64 / arm64 | Status | Licenses |")
	w("|---|---|---|---|---|---|---|---|---|")
	for _, im := range langs {
		mf := manifests[im.Lang]
		name := im.Lang
		lic := ""
		if mf != nil {
			name = mf.Name
			var ls []string
			for _, tl := range mf.ToolLicenses {
				ls = append(ls, fmt.Sprintf("%s: %s", tl.Name, tl.License))
			}
			lic = strings.Join(ls, "; ")
		}
		w("| %s | `%s` | %s | `%s` | `%s` | %s | %s | %s | %s |", esc(name), im.Version, esc(dash(im.ToolVersion)), im.Ref, shortDigest(im.Digest), baseCell(im), sizeCell(&im), statusCell(&im), esc(dash(lic)))
	}
	w("")
	w("<details><summary>Pinned references (copy and paste)</summary>")
	w("")
	w("```text")
	if core != nil {
		w("%s@%s", core.Repo, core.Digest)
	}
	for _, im := range langs {
		w("%s@%s", im.Repo+":"+im.Version, im.Digest)
	}
	w("```")
	w("")
	w("</details>")
	w("")

	w("### Bundled dependencies")
	w("")
	w("<details><summary>Go modules in the core binary (%d)</summary>", len(m.GoModules))
	w("")
	depTable(&b, m.GoModules)
	w("</details>")
	w("")
	w("<details><summary>npm packages in the web UI, production only (%d)</summary>", len(m.Npm))
	w("")
	depTable(&b, m.Npm)
	w("</details>")
	w("")

	w("### GitHub Actions used by this release")
	w("")
	w("| Action | Version | Commit |")
	w("|---|---|---|")
	for _, a := range m.Actions {
		w("| `%s` | %s | `%s` |", a.Name, dash(a.Tag), shortRef(a.Ref))
	}
	w("")

	// Assets
	w("## Release assets")
	w("")
	for _, a := range m.Assets {
		w("- `%s`%s", a, assetNote(a))
	}
	w("")
	w("- Plugin registry (GitHub Pages): %splugins/index.json", pagesURL(m.Repo))
	if core != nil {
		w("- Core image: `%s`", core.Repo)
	}
	if len(langs) > 0 {
		w("- Language images: `%s/alllang-<language>:<version>`", strings.TrimSuffix(langs[0].Repo, "/alllang-"+langs[0].Lang))
	}
	w("")

	// Security
	w("## Verify what you download")
	w("")
	w("```sh")
	w("# Signature (cosign keyless, GitHub OIDC identity)")
	w("cosign verify %s \\", ref)
	w("  --certificate-identity-regexp '^https://github.com/%s/\\.github/workflows/release\\.yml@' \\", m.Repo)
	w("  --certificate-oidc-issuer https://token.actions.githubusercontent.com")
	w("")
	w("# Build provenance")
	w("gh attestation verify oci://%s --repo %s", ref, m.Repo)
	w("")
	w("# Release files")
	w("sha256sum -c SHA256SUMS")
	w("```")
	w("")
	w("Plugins are pulled by digest from the registry index. The core embeds the registry public key and refuses an index whose `index.json.sig` is missing or invalid.")
	w("")

	w("### Vulnerability scan (Trivy, fixed vulnerabilities only)")
	w("")
	w("Totals over all %d images: %d critical, %d high, %d medium, %d low.", len(m.Images), tr.Critical, tr.High, tr.Medium, tr.Low)
	w("")
	w("<details><summary>Per-image results</summary>")
	w("")
	w("| Image | Critical | High | Medium | Low |")
	w("|---|---|---|---|---|")
	for _, im := range m.Images {
		t := im.Trivy
		if t == nil {
			w("| `%s` | n/a | n/a | n/a | n/a |", imageLabel(im))
			continue
		}
		w("| `%s` | %d | %d | %d | %d |", imageLabel(im), t.Critical, t.High, t.Medium, t.Low)
	}
	w("")
	w("</details>")
	w("")
	w("A critical finding in the core blocks the release; findings in language images are reported here and fixed by the next base image update.")
	w("")

	if strings.TrimSpace(in.Excluded) != "" {
		w("## Languages not included")
		w("")
		w("%s", strings.TrimSpace(demoteHeadings(in.Excluded)))
		w("")
	}

	// French
	w("## Résumé en français")
	w("")
	if m.Previous == "" {
		w("- Première version stable : un IDE web avec un cœur d'environ 10 Mo et **%d langages** à installer à la demande (Bash est intégré).", nLang)
	} else {
		w("- **%d plugins de langage** (%d images) plus Bash intégré. %s depuis %s : %s, %s.", nLang, len(langs), plural(len(in.Commits), "changement", "changements"), m.Previous, plural(nFeat, "nouveauté", "nouveautés"), plural(nFix, "correction", "corrections"))
	}
	w("- **%s** dans cette version, **%s** des versions précédentes (une image identique n'est jamais reconstruite).", plural(built, "image construite", "images construites"), plural(reused, "réutilisée à l'identique", "réutilisées à l'identique"))
	if core != nil {
		w("- Image du cœur : `%s` (%s). Installation : `docker pull %s`, puis choisissez vos langages dans l'interface.", core.Ref, platformList(core), core.Ref)
	}
	w("- Toutes les images sont multi-architecture (amd64 + arm64), signées (cosign), attestées (provenance de build) et accompagnées d'un SBOM SPDX.")
	w("- Registre des langages : %splugins/index.json", pagesURL(m.Repo))
	w("- Analyse de vulnérabilités (correctifs disponibles uniquement) : %d critiques, %d élevées sur l'ensemble des images.", tr.Critical, tr.High)
	w("- Vérification (cosign, attestation, SHA256SUMS) : voir la section « Verify what you download ».")
	return b.String()
}

func isKnownType(t string) bool {
	for _, x := range typeOrder {
		if x.typ == t {
			return true
		}
	}
	return false
}

func plural(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %s", n, many)
}

// assetNote describes a known release asset.
func assetNote(name string) string {
	switch {
	case name == "SHA256SUMS":
		return " - checksums of every attached file"
	case name == "images.json":
		return " - complete metadata of every image (digests per platform, fingerprints, sizes, base images, tool versions)"
	case name == "index.json":
		return " - plugin registry index of this release"
	case name == "index.json.sig":
		return " - ed25519 signature of index.json"
	case name == "registry.tar.gz":
		return " - the whole registry tree as published on GitHub Pages (offline mirror: point `PG_PLUGIN_REGISTRY` at the extracted folder)"
	case name == "trivy-summary.json":
		return " - vulnerability counts per image"
	case strings.HasSuffix(name, ".spdx.json"):
		return " - SPDX SBOM"
	case strings.HasPrefix(name, "lang-") && strings.HasSuffix(name, ".tar.gz"):
		return " - plugin archive"
	}
	return ""
}

func commitLine(c Commit, repoURL string) string {
	s := c.Desc
	if c.Breaking {
		s = "**BREAKING** " + s
	}
	if c.Scope != "" {
		s = "**" + c.Scope + ":** " + s
	}
	var refs []string
	if c.PR > 0 {
		refs = append(refs, fmt.Sprintf("[#%d](%s/pull/%d)", c.PR, repoURL, c.PR))
	}
	if len(c.SHA) >= 7 {
		refs = append(refs, fmt.Sprintf("[`%s`](%s/commit/%s)", c.SHA[:7], repoURL, c.SHA))
	}
	if len(refs) > 0 {
		s += " (" + strings.Join(refs, ", ") + ")"
	}
	return s
}

func platformList(im *ImageMeta) string {
	var ps []string
	for p := range im.Platforms {
		ps = append(ps, p)
	}
	sort.Strings(ps)
	return strings.Join(ps, ", ")
}

func sizeCell(im *ImageMeta) string {
	f := func(p string) string {
		if s, ok := im.SizeBytes[p]; ok {
			return mb(s)
		}
		return "-"
	}
	return f("linux/amd64") + " / " + f("linux/arm64")
}

func statusCell(im *ImageMeta) string {
	if im.Reused {
		return "reused from " + im.BuiltIn
	}
	return "built in " + dash(im.BuiltIn)
}

func baseCell(im ImageMeta) string {
	var out []string
	for _, f := range im.Froms {
		d := f.Digests["linux/amd64"]
		if d == "" {
			for _, v := range f.Digests {
				d = v
				break
			}
		}
		out = append(out, fmt.Sprintf("`%s` `%s`", f.Ref, shortDigest0(d)))
	}
	return strings.Join(out, "<br>")
}

func shortDigest0(d string) string {
	if d == "" {
		return ""
	}
	return shortDigest(d)
}

func shortRef(r string) string {
	if len(r) > 12 {
		return r[:12]
	}
	return r
}

func dash(s string) string {
	if strings.TrimSpace(s) == "" {
		return "-"
	}
	return s
}

func imageLabel(im ImageMeta) string {
	if im.Kind == "core" {
		return "alllang-core"
	}
	return "alllang-" + im.Lang + ":" + im.Version
}

func trivyTotals(images []ImageMeta) (t TrivySummary) {
	for _, im := range images {
		if im.Trivy != nil {
			t.Critical += im.Trivy.Critical
			t.High += im.Trivy.High
			t.Medium += im.Trivy.Medium
			t.Low += im.Trivy.Low
		}
	}
	return
}

func depTable(b *strings.Builder, deps []Dep) {
	fmt.Fprintln(b, "| Name | Version | License |")
	fmt.Fprintln(b, "|---|---|---|")
	for _, d := range deps {
		fmt.Fprintf(b, "| `%s` | %s | %s |\n", d.Name, dash(d.Version), esc(dash(d.License)))
	}
	fmt.Fprintln(b)
}

// demoteHeadings turns the heading levels of an embedded document into level 3+ headings and
// drops its first H1 (the section already has a title).
func demoteHeadings(s string) string {
	var out []string
	dropped := false
	for _, l := range strings.Split(s, "\n") {
		if strings.HasPrefix(l, "# ") && !dropped {
			dropped = true
			continue
		}
		if strings.HasPrefix(l, "#") {
			l = "##" + l
		}
		out = append(out, l)
	}
	return strings.Join(out, "\n")
}
