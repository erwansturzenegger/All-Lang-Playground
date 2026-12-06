package main

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestScanAndCheckActions(t *testing.T) {
	dir := t.TempDir()
	sha := strings.Repeat("a", 40)
	writeFile(t, filepath.Join(dir, "a.yml"), `jobs:
  x:
    steps:
      - uses: actions/checkout@`+sha+` # v7.0.1
      - uses: ./.github/workflows/ci.yml
      - uses: docker/build-push-action@`+sha+`   # v7.4.0
        with: { x: y }
      - uses: github/codeql-action/init@`+sha+` # v4.39.5
`)
	uses, err := ScanActions(dir)
	if err != nil || len(uses) != 3 {
		t.Fatalf("%v %+v", err, uses)
	}
	if uses[0].Name != "actions/checkout" || uses[0].Tag != "v7.0.1" || !uses[0].Pinned {
		t.Fatalf("%+v", uses[0])
	}
	if err := CheckPinned(uses); err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(dir, "b.yml"), "      - uses: actions/setup-go@v7\n      - uses: foo/bar@"+sha+"\n")
	uses, _ = ScanActions(dir)
	err = CheckPinned(uses)
	if err == nil || !strings.Contains(err.Error(), "setup-go@v7 is not pinned") || !strings.Contains(err.Error(), "foo/bar") {
		t.Fatalf("%v", err)
	}
}

func TestParseLicenses(t *testing.T) {
	sep := strings.Repeat("=", 78)
	txt := "Third-party licenses\n\n== Go modules embedded in the server binary ==\n" +
		"\n" + sep + "\ngithub.com/creack/pty v1.1.24\nLicense: MIT\n\ntext\n" +
		"\n\n== npm packages (production dependencies of the frontend) ==\n" +
		"\n" + sep + "\n@codemirror/view@6.44.2\nLicense: MIT\n\ntext\n" +
		"\n" + sep + "\n@xterm/xterm@6.0.0\nLicense: MIT\n\ntext\n"
	g, n := ParseLicenses(txt)
	if len(g) != 1 || g[0] != (Dep{"github.com/creack/pty", "v1.1.24", "MIT"}) {
		t.Fatalf("%+v", g)
	}
	if len(n) != 2 || n[0] != (Dep{"@codemirror/view", "6.44.2", "MIT"}) {
		t.Fatalf("%+v", n)
	}
}
