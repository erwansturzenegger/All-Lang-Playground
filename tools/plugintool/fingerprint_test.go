package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func staticDigests() StaticResolver {
	return StaticResolver{Digests: map[string]map[string]string{
		"debian:bookworm-slim":         {"linux/amd64": "sha256:" + rep("a"), "linux/arm64": "sha256:" + rep("b")},
		"alpine:3.2":                   {"*": "sha256:" + rep("c")},
		"alpine:3.1":                   {"*": "sha256:" + rep("c")},
		"ghcr.io/example/beta:nightly": {"*": "sha256:" + rep("d")},
		"node:26-bookworm-slim":        {"*": "sha256:" + rep("e")},
	}}
}

func rep(c string) string {
	s := ""
	for i := 0; i < 64; i++ {
		s += c
	}
	return s
}

func fps(t *testing.T, root string, res Resolver) map[string]ImageFP {
	t.Helper()
	ms, issues := Validate(filepath.Join(root, "plugins"))
	if e := errorsOf(issues); e != "" {
		t.Fatal(e)
	}
	specs := Images(root, filepath.Join(root, "plugins"), defaultRegistry, ms)
	out, err := Fingerprints(context.Background(), root, specs, []string{"linux/amd64", "linux/arm64"}, res, "")
	if err != nil {
		t.Fatal(err)
	}
	m := map[string]ImageFP{}
	for _, f := range out {
		m[f.Name] = f
	}
	return m
}

func TestFingerprintStableAndShaped(t *testing.T) {
	root := fixtureRoot(t)
	a := fps(t, root, staticDigests())
	b := fps(t, root, staticDigests())
	for _, n := range []string{"core", "alpha-2", "alpha-1", "beta-nightly"} {
		if a[n].Fingerprint == "" || a[n].Fingerprint != b[n].Fingerprint {
			t.Fatalf("%s: unstable fingerprint", n)
		}
	}
	if a["alpha-2"].Fingerprint == a["alpha-1"].Fingerprint {
		t.Fatal("different build args must give different fingerprints")
	}
	if got, want := a["alpha-2"].Tag, "2-fp-"+a["alpha-2"].Fingerprint[:12]; got != want {
		t.Fatalf("tag %s want %s", got, want)
	}
	if got, want := a["core"].Tag, "fp-"+a["core"].Fingerprint[:12]; got != want {
		t.Fatalf("core tag %s want %s", got, want)
	}
	// alpha: stage "base" and "tools" are internal, only debian + alpine are external
	if n := len(a["alpha-2"].Froms); n != 2 {
		t.Fatalf("want 2 external froms, got %+v", a["alpha-2"].Froms)
	}
	if a["alpha-2"].Froms[0].Digests["linux/arm64"] != "sha256:"+rep("b") {
		t.Fatal("per-platform digest missing")
	}
	if a["alpha-2"].Repo != defaultRegistry+"/alllang-alpha" || a["core"].Repo != defaultRegistry+"/alllang-core" {
		t.Fatal("bad repo")
	}
}

func TestFingerprintSensitivity(t *testing.T) {
	root := fixtureRoot(t)
	base := fps(t, root, staticDigests())
	plugin := filepath.Join(root, "plugins", "lang-alpha")

	// README and test/ are ignored
	writeFile(t, filepath.Join(plugin, "README.md"), "# changed\n")
	writeFile(t, filepath.Join(plugin, "test", "hello.al"), "changed\n")
	same := fps(t, root, staticDigests())
	if same["alpha-2"].Fingerprint != base["alpha-2"].Fingerprint {
		t.Fatal("README/test changes must not change the fingerprint")
	}
	if same["core"].Fingerprint == base["core"].Fingerprint {
		t.Fatal("core bundles plugins/: its fingerprint must follow README/test changes")
	}

	// other plugin files and the Dockerfile do
	writeFile(t, filepath.Join(plugin, "helper.sh"), "echo\n")
	withFile := fps(t, root, staticDigests())
	if withFile["alpha-2"].Fingerprint == base["alpha-2"].Fingerprint {
		t.Fatal("extra file must change the fingerprint")
	}
	if withFile["beta-nightly"].Fingerprint != base["beta-nightly"].Fingerprint {
		t.Fatal("other plugins must be unaffected")
	}

	// a new upstream digest triggers a rebuild, only where it is used
	res := staticDigests()
	res.Digests["debian:bookworm-slim"] = map[string]string{"linux/amd64": "sha256:" + rep("f"), "linux/arm64": "sha256:" + rep("b")}
	bumped := fps(t, root, res)
	if bumped["alpha-2"].Fingerprint == withFile["alpha-2"].Fingerprint {
		t.Fatal("base digest change must change the fingerprint")
	}
	if bumped["beta-nightly"].Fingerprint != withFile["beta-nightly"].Fingerprint {
		t.Fatal("unrelated base digest must not change the fingerprint")
	}
	if bumped["core"].Fingerprint == withFile["core"].Fingerprint {
		t.Fatal("core also uses debian")
	}

	// server/web (build output) is ignored for the core, server sources are not
	writeFile(t, filepath.Join(root, "server", "web", "y.js"), "x")
	if f := fps(t, root, res); f["core"].Fingerprint != bumped["core"].Fingerprint {
		t.Fatal("server/web must be ignored")
	}
	writeFile(t, filepath.Join(root, "server", "main.go"), "package main // v2\n")
	if f := fps(t, root, res); f["core"].Fingerprint == bumped["core"].Fingerprint {
		t.Fatal("server sources must change the core fingerprint")
	}

	// the executable bit counts
	os.Chmod(filepath.Join(plugin, "helper.sh"), 0o755)
	if f := fps(t, root, res); f["alpha-2"].Fingerprint == bumped["alpha-2"].Fingerprint {
		t.Fatal("mode change must change the fingerprint")
	}
}

func TestFingerprintOfflineFailsOnUnknownBase(t *testing.T) {
	root := fixtureRoot(t)
	ms, _ := Validate(filepath.Join(root, "plugins"))
	specs := Images(root, filepath.Join(root, "plugins"), defaultRegistry, ms)
	_, err := Fingerprints(context.Background(), root, specs, []string{"linux/amd64"}, StaticResolver{}, "")
	if err == nil {
		t.Fatal("expected an error without digests")
	}
}

func TestParseDigestsJSON(t *testing.T) {
	m, err := ParseDigestsJSON([]byte(`{"a:1":"sha256:aa","b:1":{"linux/amd64":"sha256:bb"}}`))
	if err != nil || m["a:1"]["*"] != "sha256:aa" || m["b:1"]["linux/amd64"] != "sha256:bb" {
		t.Fatalf("%v %v", m, err)
	}
	if _, err := ParseDigestsJSON([]byte(`{"a:1":{"linux/amd64":"nope"}}`)); err == nil {
		t.Fatal("expected error")
	}
}

func TestFingerprintSalt(t *testing.T) {
	root := fixtureRoot(t)
	ms, _ := Validate(filepath.Join(root, "plugins"))
	specs := Images(root, filepath.Join(root, "plugins"), defaultRegistry, ms)
	p := []string{"linux/amd64", "linux/arm64"}
	a, _ := Fingerprints(context.Background(), root, specs, p, staticDigests(), "")
	b, _ := Fingerprints(context.Background(), root, specs, p, staticDigests(), "1.0.1")
	if a[1].Fingerprint == b[1].Fingerprint {
		t.Fatal("salt must change the fingerprint")
	}
}
