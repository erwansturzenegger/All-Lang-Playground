package main

import (
	"strings"
	"testing"
)

const goodManifest = `{
 "schema":1,"id":"lang-java","type":"language","version":"1.0.0","name":"Java","icon":"x",
 "description":{"en":"e","fr":"f"},"tags":["jvm"],"bundles":["jvm"],"tiobe":3,
 "compat":{"core":">=1.0.0"},"permissions":["docker.image"],
 "language":{"id":"java","defaultVersion":"25",
  "versions":[{"version":"25","label":"Temurin 25","buildArgs":{"VERSION":"25"},"lts":true},{"version":"21","label":"21"}],
  "versionFiles":[{"file":".java-version"},{"file":".sdkmanrc","regex":"^java=(\\d+)"}],
  "toolVersions":{"asdf":"java"},"defaultMemMB":1024,"extensions":[".java"],"codemirror":"java",
  "fileRun":{".java":"jrun {file}"},"projectRun":[{"marker":"pom.xml","command":"mvn -q compile"}],
  "test":{"file":"test/hello.java","command":"jrun test/hello.java"}}}`

func TestParseManifestOK(t *testing.T) {
	m, err := parseManifest([]byte(goodManifest))
	if err != nil {
		t.Fatal(err)
	}
	if m.Language.ID != "java" || len(m.Language.Versions) != 2 || m.Tiobe == nil || *m.Tiobe != 3 || !m.Language.Versions[0].LTS {
		t.Errorf("%+v", m.Language)
	}
	if m.Language.VersionFiles[1].re == nil || m.Language.VersionFiles[0].re != nil {
		t.Error("regex compilation")
	}
	if m.Language.VersionFiles[1].extract("a\njava=17.0.2-tem\n") != "17" {
		t.Error("multiline regex extract")
	}
}

func TestParseManifestInvalid(t *testing.T) {
	rep := func(old, new string) string { return strings.Replace(goodManifest, old, new, 1) }
	cases := map[string]string{
		"bad json":           "{",
		"schema":             rep(`"schema":1`, `"schema":2`),
		"id chars":           rep(`"id":"lang-java"`, `"id":"Lang_Java"`),
		"id prefix":          rep(`"id":"lang-java"`, `"id":"java-lang"`),
		"unknown type":       rep(`"type":"language"`, `"type":"plugin"`),
		"plugin version":     rep(`"version":"1.0.0","name"`, `"version":"one","name"`),
		"no name":            rep(`"name":"Java"`, `"name":""`),
		"compat":             rep(`">=1.0.0"`, `">=x"`),
		"lang id core":       rep(`"id":"java"`, `"id":"core"`),
		"lang id chars":      rep(`"id":"java"`, `"id":"Ja va"`),
		"default not listed": rep(`"defaultVersion":"25"`, `"defaultVersion":"26"`),
		"version chars":      rep(`"version":"21"`, `"version":"Two One"`),
		"duplicate version":  rep(`"version":"21"`, `"version":"25"`),
		"no versions":        rep(`"versions":[{"version":"25","label":"Temurin 25","buildArgs":{"VERSION":"25"},"lts":true},{"version":"21","label":"21"}]`, `"versions":[]`),
		"vfile traversal":    rep(`".java-version"`, `"../x"`),
		"vfile regex":        rep(`"^java=(\\d+)"`, `"(["`),
		"extension":          rep(`".java"]`, `"java"]`),
		"negative mem":       rep(`"defaultMemMB":1024`, `"defaultMemMB":-1`),
		"no language":        `{"schema":1,"id":"lang-x","type":"language","version":"1.0.0","name":"X"}`,
	}
	for name, doc := range cases {
		if _, err := parseManifest([]byte(doc)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestNonLanguageManifest(t *testing.T) {
	m, err := parseManifest([]byte(`{"schema":1,"id":"theme-dark","type":"theme","version":"0.1.0","name":"Dark"}`))
	if err != nil || m.Language != nil {
		t.Fatalf("%v %+v", err, m)
	}
}
