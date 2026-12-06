package main

import (
	"path/filepath"
	"strings"
	"testing"
)

func fixtureSpecs(t *testing.T) ([]ImageSpec, []*Manifest) {
	t.Helper()
	ms, issues := Validate("testdata/plugins")
	if e := errorsOf(issues); e != "" {
		t.Fatal(e)
	}
	return Images(".", "testdata/plugins", defaultRegistry, ms), ms
}

func names(es []MatrixEntry) string {
	var n []string
	for _, e := range es {
		n = append(n, e.Name+"/"+e.Arch)
	}
	return strings.Join(n, ",")
}

func TestMatrixDefaultOnly(t *testing.T) {
	specs, _ := fixtureSpecs(t)
	es, err := Matrix(specs, MatrixOptions{Platforms: []string{"linux/amd64"}, DefaultOnly: true, Core: true})
	if err != nil {
		t.Fatal(err)
	}
	if got := names(es); got != "core/amd64,alpha-2/amd64,beta-nightly/amd64" {
		t.Fatal(got)
	}
	a := es[1]
	if a.Runner != "ubuntu-24.04" || a.BuildArgs != "VERSION=2" || a.TestCommand != "alpha test/hello.al" ||
		a.MemMB != 256 || a.Env != "ALPHA_HOME=/opt/alpha" || a.Context != "testdata/plugins/lang-alpha" ||
		a.Artifact != "alpha-2-amd64" || !strings.Contains(a.Labels, "alllang.plugin=lang-alpha") {
		t.Fatalf("%+v", a)
	}
}

func TestMatrixAllPlatforms(t *testing.T) {
	specs, _ := fixtureSpecs(t)
	es, _ := Matrix(specs, MatrixOptions{Platforms: []string{"linux/amd64", "linux/arm64"}})
	if got := names(es); got != "alpha-2/amd64,alpha-2/arm64,alpha-1/amd64,alpha-1/arm64,beta-nightly/amd64,beta-nightly/arm64" {
		t.Fatal(got)
	}
	if es[1].Runner != "ubuntu-24.04-arm" {
		t.Fatal(es[1].Runner)
	}
}

func TestMatrixPlanSkipsReused(t *testing.T) {
	specs, _ := fixtureSpecs(t)
	plan := []PlanEntry{}
	for _, s := range specs {
		plan = append(plan, PlanEntry{ImageFP: ImageFP{ImageSpec: s, Fingerprint: "ff" + s.Name, Tag: "t-" + s.Name}, Reuse: s.Name != "alpha-1" && s.Name != "core"})
	}
	es, err := Matrix(specs, MatrixOptions{Platforms: []string{"linux/amd64", "linux/arm64"}, Core: true, Plan: plan, Release: "v1.0.0"})
	if err != nil {
		t.Fatal(err)
	}
	if got := names(es); got != "core/amd64,core/arm64,alpha-1/amd64,alpha-1/arm64" {
		t.Fatal(got)
	}
	if !strings.Contains(es[2].Labels, "alllang.fingerprint=ffalpha-1") || !strings.Contains(es[2].Labels, "alllang.release=v1.0.0") {
		t.Fatal(es[2].Labels)
	}
	if _, err := Matrix(specs, MatrixOptions{Platforms: []string{"linux/amd64"}, Plan: plan[:1]}); err == nil {
		t.Fatal("incomplete plan must fail")
	}
}

func TestMatrixLimit(t *testing.T) {
	var specs []ImageSpec
	for i := 0; i < 130; i++ {
		specs = append(specs, ImageSpec{Name: strings.Repeat("x", i+1), Kind: "language"})
	}
	if _, err := Matrix(specs, MatrixOptions{Platforms: []string{"linux/amd64", "linux/arm64"}}); err == nil {
		t.Fatal("expected limit error")
	}
}

func TestAffected(t *testing.T) {
	_, ms := fixtureSpecs(t)
	core, all, pl := Affected([]string{"plugins/lang-alpha/Dockerfile", "docs/x.md", "plugins/lang-zzz/a", "plugins/README.md"}, ms, "plugins")
	if core || all || len(pl) != 1 || !pl["lang-alpha"] {
		t.Fatal(core, all, pl)
	}
	core, _, _ = Affected([]string{"server/app.go"}, ms, "plugins")
	if !core {
		t.Fatal("server change must build core")
	}
	_, all, _ = Affected([]string{".github/scripts/smoke.sh"}, ms, "plugins")
	if !all {
		t.Fatal("smoke.sh change must build everything")
	}
	core, all, pl = Affected([]string{"site/index.html", ".github/workflows/ci.yml", "tools/plugintool/main.go"}, ms, "plugins")
	if core || all || len(pl) != 0 {
		t.Fatal("docs/site/ci only: nothing to build")
	}
}

func TestIDPrefixPath(t *testing.T) {
	if filepath.ToSlash("plugins") != "plugins" {
		t.Fatal()
	}
}
