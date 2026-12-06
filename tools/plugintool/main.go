// plugintool validates plugins and produces the artifacts of a release: build matrices,
// image fingerprints, the registry index, signatures and release notes.
// Standard library only.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const usage = `usage: plugintool <command> [flags]

  validate      check every plugins/*/manifest.json
  matrix        print a GitHub Actions matrix (image x platform) as JSON
  fingerprint   compute the content fingerprint of every image (reuse detection)
  index         write registry index.json, manifests and plugin archives
  sign          sign index.json with REGISTRY_SIGNING_KEY (skips when unset)
  verify        verify an index.json signature
  notes         render the release notes
  next-version  compute the next release version from Conventional Commits
  commits       list commits of a range as JSON
  actions       list (or check the pinning of) the GitHub Actions used by workflows
  deps          extract bundled dependencies from THIRD_PARTY_LICENSES.txt
  pack          write the deterministic archive of one plugin
`

func main() {
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	cmd, args := os.Args[1], os.Args[2:]
	run := map[string]func([]string) error{
		"validate": cmdValidate, "matrix": cmdMatrix, "fingerprint": cmdFingerprint, "index": cmdIndex,
		"sign": cmdSign, "verify": cmdVerify, "notes": cmdNotes, "next-version": cmdNextVersion,
		"commits": cmdCommits, "actions": cmdActions, "deps": cmdDeps, "pack": cmdPack,
	}
	f, ok := run[cmd]
	if !ok {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	if err := f(args); err != nil {
		if !errors.Is(err, errReported) {
			fmt.Fprintln(os.Stderr, "plugintool:", err)
		}
		os.Exit(1)
	}
}

var errReported = errors.New("reported")

func newFlags(name string) *flag.FlagSet {
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	fs.SetOutput(os.Stderr)
	return fs
}

type common struct {
	root, plugins, registry *string
	coreArgs                *kvList
}

// kvList collects repeated KEY=VALUE flags.
type kvList map[string]string

func (k *kvList) String() string { return fmt.Sprint(map[string]string(*k)) }
func (k *kvList) Set(v string) error {
	key, val, ok := strings.Cut(v, "=")
	if !ok || key == "" {
		return fmt.Errorf("expected KEY=VALUE, got %q", v)
	}
	(*k)[key] = val
	return nil
}

func addCommon(fs *flag.FlagSet) common {
	c := common{
		root:     fs.String("root", ".", "repository root"),
		plugins:  fs.String("plugins", "", "plugins directory (default <root>/plugins)"),
		registry: fs.String("registry", defaultRegistry, "image registry namespace"),
		coreArgs: &kvList{},
	}
	fs.Var(c.coreArgs, "core-arg", "build argument of the core image, KEY=VALUE (repeatable; part of its fingerprint)")
	return c
}

// images lists every image, with the core build arguments applied.
func (c common) images(ms []*Manifest) []ImageSpec {
	specs := Images(*c.root, c.pluginsDir(), *c.registry, ms)
	if len(*c.coreArgs) > 0 {
		for i := range specs {
			if specs[i].Kind == "core" {
				specs[i].BuildArgs = map[string]string(*c.coreArgs)
			}
		}
	}
	return specs
}

func (c common) pluginsDir() string {
	if *c.plugins != "" {
		return *c.plugins
	}
	return filepath.Join(*c.root, "plugins")
}

func readJSON(path string, v any) error {
	var b []byte
	var err error
	if path == "-" {
		b, err = io.ReadAll(os.Stdin)
	} else {
		b, err = os.ReadFile(path)
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(b, v); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	return nil
}

func writeOut(path string, b []byte) error {
	if path == "" || path == "-" {
		_, err := os.Stdout.Write(b)
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, b, 0o644)
}

func writeJSON(path string, v any, indent bool) error {
	var b []byte
	var err error
	if indent {
		b, err = json.MarshalIndent(v, "", "  ")
	} else {
		b, err = json.Marshal(v)
	}
	if err != nil {
		return err
	}
	return writeOut(path, append(b, '\n'))
}

func cmdValidate(args []string) error {
	fs := newFlags("validate")
	c := addCommon(fs)
	strict := fs.Bool("strict", false, "treat warnings as errors")
	if err := fs.Parse(args); err != nil {
		return err
	}
	ms, issues := Validate(c.pluginsDir())
	n := Report(issues, os.Stderr)
	warns := len(issues) - n
	if len(ms) == 0 && n == 0 {
		return fmt.Errorf("no plugin found in %s", c.pluginsDir())
	}
	fmt.Printf("%d plugin(s), %d error(s), %d warning(s)\n", len(ms), n, warns)
	if n > 0 || (*strict && warns > 0) {
		return errReported
	}
	return nil
}

func loadValid(c common) ([]*Manifest, error) {
	ms, issues := Validate(c.pluginsDir())
	if n := Report(issues, os.Stderr); n > 0 {
		return nil, fmt.Errorf("%d validation error(s)", n)
	}
	return ms, nil
}

func cmdMatrix(args []string) error {
	fs := newFlags("matrix")
	c := addCommon(fs)
	platforms := fs.String("platforms", "linux/amd64", "comma separated platforms")
	defOnly := fs.Bool("default-only", false, "only the default version of each language")
	withCore := fs.Bool("core", false, "include the core image (always evaluated against --changed-file when given)")
	changed := fs.String("changed-file", "", "file with changed paths, one per line (- = stdin); restricts the matrix to affected images")
	planFile := fs.String("plan", "", "plan.json: only images that must be built")
	only := fs.String("only", "", "comma separated image names")
	release := fs.String("release", "", "release tag (adds image labels)")
	source := fs.String("source", "", "source repository URL (image label)")
	revision := fs.String("revision", "", "commit SHA (image label)")
	out := fs.String("out", "-", "output file")
	if err := fs.Parse(args); err != nil {
		return err
	}
	ps, err := parsePlatforms(*platforms)
	if err != nil {
		return err
	}
	ms, err := loadValid(c)
	if err != nil {
		return err
	}
	specs := c.images(ms)
	o := MatrixOptions{Platforms: ps, DefaultOnly: *defOnly, Core: *withCore, Release: *release, Source: *source, Revision: *revision}
	if *only != "" {
		o.Only = map[string]bool{}
		for _, n := range strings.Split(*only, ",") {
			o.Only[strings.TrimSpace(n)] = true
		}
	}
	if *planFile != "" {
		var plan []PlanEntry
		if err := readJSON(*planFile, &plan); err != nil {
			return err
		}
		o.Plan = plan
		if plan == nil {
			o.Plan = []PlanEntry{}
		}
	}
	if *changed != "" {
		var b []byte
		if *changed == "-" {
			b, err = io.ReadAll(os.Stdin)
		} else {
			b, err = os.ReadFile(*changed)
		}
		if err != nil {
			return err
		}
		prefix := filepath.ToSlash(filepath.Clean(strings.TrimPrefix(c.pluginsDir(), *c.root+"/")))
		core, all, plugins := Affected(strings.Split(string(b), "\n"), ms, prefix)
		o.Core = core || all
		if !all {
			o.Only = map[string]bool{}
			if core {
				o.Only["core"] = true
			}
			for _, s := range specs {
				if s.Kind == "language" && plugins[s.Plugin] {
					o.Only[s.Name] = true
				}
			}
		}
	}
	entries, err := Matrix(specs, o)
	if err != nil {
		return err
	}
	if entries == nil {
		entries = []MatrixEntry{}
	}
	return writeJSON(*out, map[string]any{"include": entries}, false)
}

func cmdFingerprint(args []string) error {
	fs := newFlags("fingerprint")
	c := addCommon(fs)
	platforms := fs.String("platforms", "linux/amd64,linux/arm64", "comma separated platforms")
	digests := fs.String("digests", "", "JSON file {ref: digest | {platform: digest}} used before the registry")
	offline := fs.Bool("offline", false, "never contact a registry (every base image must be in --digests)")
	salt := fs.String("salt", "", "extra input that forces every fingerprint to change (forced rebuild)")
	out := fs.String("out", "-", "output file")
	if err := fs.Parse(args); err != nil {
		return err
	}
	ps, err := parsePlatforms(*platforms)
	if err != nil {
		return err
	}
	ms, err := loadValid(c)
	if err != nil {
		return err
	}
	var res Resolver = StaticResolver{}
	st := StaticResolver{Digests: map[string]map[string]string{}}
	if *digests != "" {
		b, err := os.ReadFile(*digests)
		if err != nil {
			return err
		}
		if st.Digests, err = ParseDigestsJSON(b); err != nil {
			return err
		}
	}
	if !*offline {
		st.Next = NewOCIResolver()
	}
	res = st
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	fps, err := Fingerprints(ctx, *c.root, c.images(ms), ps, res, *salt)
	if err != nil {
		return err
	}
	return writeJSON(*out, fps, true)
}

func cmdIndex(args []string) error {
	fs := newFlags("index")
	c := addCommon(fs)
	images := fs.String("images", "", "images.json collected by the release workflow")
	out := fs.String("out", "dist/plugins", "output directory")
	release := fs.String("release", "", "release tag, e.g. v1.0.0")
	gen := fs.String("generated-at", "", "RFC 3339 timestamp (default now)")
	allowMissing := fs.Bool("allow-missing", false, "tolerate missing image metadata (local simulation)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *release == "" {
		return fmt.Errorf("--release is required")
	}
	ms, err := loadValid(c)
	if err != nil {
		return err
	}
	var metas []ImageMeta
	if *images != "" {
		if err := readJSON(*images, &metas); err != nil {
			return err
		}
	}
	ts := *gen
	if ts == "" {
		ts = time.Now().UTC().Format(time.RFC3339)
	}
	idx, err := BuildIndex(ms, metas, *out, *release, ts, *allowMissing)
	if err != nil {
		return err
	}
	fmt.Printf("index: %d plugin(s) written to %s\n", len(idx.Plugins), *out)
	return nil
}

func cmdSign(args []string) error {
	fs := newFlags("sign")
	in := fs.String("in", "", "file to sign")
	out := fs.String("out", "", "signature file (default <in>.sig)")
	printPub := fs.Bool("print-pubkey", false, "print the public key (PG_REGISTRY_PUBKEY value)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	env := os.Getenv("REGISTRY_SIGNING_KEY")
	if strings.TrimSpace(env) == "" {
		fmt.Println("sign: REGISTRY_SIGNING_KEY is not set, skipping (index.json stays unsigned)")
		return nil
	}
	key, err := parseSigningKey(env)
	if err != nil {
		return err
	}
	if *printPub {
		fmt.Println(PublicKeyB64(key))
		return nil
	}
	if *in == "" {
		return fmt.Errorf("--in is required")
	}
	data, err := os.ReadFile(*in)
	if err != nil {
		return err
	}
	if *out == "" {
		*out = *in + ".sig"
	}
	if err := os.WriteFile(*out, []byte(SignBytes(key, data)+"\n"), 0o644); err != nil {
		return err
	}
	fmt.Printf("sign: wrote %s (public key %s)\n", *out, PublicKeyB64(key))
	return nil
}

func cmdVerify(args []string) error {
	fs := newFlags("verify")
	in := fs.String("in", "", "signed file")
	sig := fs.String("sig", "", "signature file (default <in>.sig)")
	pub := fs.String("pubkey", os.Getenv("PG_REGISTRY_PUBKEY"), "base64 raw ed25519 public key")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *sig == "" {
		*sig = *in + ".sig"
	}
	data, err := os.ReadFile(*in)
	if err != nil {
		return err
	}
	sb, err := os.ReadFile(*sig)
	if err != nil {
		return err
	}
	if err := VerifyBytes(*pub, data, string(sb)); err != nil {
		return err
	}
	fmt.Println("signature OK")
	return nil
}

func cmdNotes(args []string) error {
	fs := newFlags("notes")
	c := addCommon(fs)
	meta := fs.String("meta", "", "release-meta.json")
	commits := fs.String("commits", "", "commits.json")
	excluded := fs.String("excluded", "", "plugins/EXCLUDED.md (default <plugins>/EXCLUDED.md if present)")
	out := fs.String("out", "-", "output file")
	if err := fs.Parse(args); err != nil {
		return err
	}
	var in NotesInput
	if err := readJSON(*meta, &in.Meta); err != nil {
		return err
	}
	if *commits != "" {
		if err := readJSON(*commits, &in.Commits); err != nil {
			return err
		}
	}
	ms, err := loadValid(c)
	if err != nil {
		return err
	}
	in.Plugins = ms
	ex := *excluded
	if ex == "" {
		ex = filepath.Join(c.pluginsDir(), "EXCLUDED.md")
	}
	if b, err := os.ReadFile(ex); err == nil {
		in.Excluded = string(b)
	}
	return writeOut(*out, []byte(RenderNotes(in)))
}

func cmdNextVersion(args []string) error {
	fs := newFlags("next-version")
	last := fs.String("last", "", "previous tag (empty for the first release)")
	bump := fs.String("bump", "auto", "auto|patch|minor|major")
	version := fs.String("version", "", "explicit version")
	commits := fs.String("commits", "", "commits.json")
	if err := fs.Parse(args); err != nil {
		return err
	}
	var cs []Commit
	if *commits != "" {
		if err := readJSON(*commits, &cs); err != nil {
			return err
		}
	}
	v, err := NextVersion(*last, *bump, *version, cs)
	if err != nil {
		return err
	}
	fmt.Println(v)
	return nil
}

func cmdCommits(args []string) error {
	fs := newFlags("commits")
	dir := fs.String("dir", ".", "git repository")
	from := fs.String("from", "", "exclusive start (tag), empty = whole history")
	to := fs.String("to", "HEAD", "inclusive end")
	out := fs.String("out", "-", "output file")
	if err := fs.Parse(args); err != nil {
		return err
	}
	cs, err := GitCommits(*dir, *from, *to)
	if err != nil {
		return err
	}
	if cs == nil {
		cs = []Commit{}
	}
	return writeJSON(*out, cs, true)
}

func cmdActions(args []string) error {
	fs := newFlags("actions")
	dir := fs.String("dir", ".github/workflows", "workflows directory")
	check := fs.Bool("check", false, "fail when an action is not pinned to a commit SHA with a version comment")
	out := fs.String("out", "", "write the list as JSON")
	if err := fs.Parse(args); err != nil {
		return err
	}
	uses, err := ScanActions(*dir)
	if err != nil {
		return err
	}
	if *out != "" {
		if uses == nil {
			uses = []ActionUse{}
		}
		if err := writeJSON(*out, uses, true); err != nil {
			return err
		}
	}
	if *check {
		if err := CheckPinned(uses); err != nil {
			return err
		}
		fmt.Printf("%d action reference(s), all pinned\n", len(uses))
	}
	return nil
}

func cmdDeps(args []string) error {
	fs := newFlags("deps")
	in := fs.String("licenses", "", "THIRD_PARTY_LICENSES.txt")
	out := fs.String("out", "-", "output file")
	if err := fs.Parse(args); err != nil {
		return err
	}
	b, err := os.ReadFile(*in)
	if err != nil {
		return err
	}
	g, n := ParseLicenses(string(b))
	if g == nil {
		g = []Dep{}
	}
	if n == nil {
		n = []Dep{}
	}
	return writeJSON(*out, map[string]any{"goModules": g, "npm": n}, true)
}

func cmdPack(args []string) error {
	fs := newFlags("pack")
	dir := fs.String("plugin", "", "plugin directory")
	out := fs.String("out", "", "archive path")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *dir == "" || *out == "" {
		return fmt.Errorf("--plugin and --out are required")
	}
	b, err := PackPlugin(*dir, filepath.Base(filepath.Clean(*dir)))
	if err != nil {
		return err
	}
	return os.WriteFile(*out, b, 0o644)
}
