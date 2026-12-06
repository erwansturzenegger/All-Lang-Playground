package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestStateRoundTripAndAtomic(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "nested", ".alllang")
	s := newStateStore(dir)
	if s.firstRunDone() || len(s.all()) != 0 {
		t.Fatal("fresh state must be empty")
	}
	if err := s.update("lang-java", func(p *pluginState) {
		p.Version, p.Source, p.DefaultVersion = "1.0.0", "registry", "21"
		p.Versions["21"] = &versionState{MemLimitMB: 512}
	}); err != nil {
		t.Fatal(err)
	}
	if err := s.setFirstRunDone(); err != nil {
		t.Fatal(err)
	}
	// reload from disk
	s2 := newStateStore(dir)
	p := s2.get("lang-java")
	if p == nil || p.Version != "1.0.0" || p.Source != "registry" || p.DefaultVersion != "21" || p.Versions["21"].MemLimitMB != 512 || !s2.firstRunDone() {
		t.Fatalf("reload: %+v", p)
	}
	// get returns a copy
	p.Versions["21"].MemLimitMB = 1
	if s2.get("lang-java").Versions["21"].MemLimitMB != 512 {
		t.Error("get must return a copy")
	}
	// no temp file left behind
	ents, _ := os.ReadDir(dir)
	if len(ents) != 1 || ents[0].Name() != "state.json" {
		t.Errorf("dir content: %v", ents)
	}
	// file is valid JSON in the documented shape
	b, _ := os.ReadFile(filepath.Join(dir, "state.json"))
	var raw map[string]any
	if json.Unmarshal(b, &raw) != nil || raw["firstRunDone"] != true || raw["plugins"] == nil {
		t.Errorf("state.json: %s", b)
	}
	if err := s2.remove("lang-java"); err != nil || s2.get("lang-java") != nil {
		t.Error("remove")
	}
}

func TestStateCorruptFileStartsEmpty(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "state.json"), []byte("{not json"), 0o644)
	s := newStateStore(dir)
	if len(s.all()) != 0 || s.firstRunDone() {
		t.Error("corrupt state must be ignored")
	}
	if err := s.update("lang-x", func(p *pluginState) { p.Version = "1.0.0" }); err != nil {
		t.Fatal(err)
	}
}

func TestStateConcurrentWrites(t *testing.T) {
	dir := t.TempDir()
	s := newStateStore(dir)
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			id := "lang-p" + string(rune('a'+i))
			if err := s.update(id, func(p *pluginState) { p.Version = "1.0.0" }); err != nil {
				t.Error(err)
			}
		}(i)
	}
	wg.Wait()
	if n := len(newStateStore(dir).all()); n != 20 {
		t.Errorf("persisted %d plugins, want 20", n)
	}
}

func TestWriteFileAtomicReplaces(t *testing.T) {
	p := filepath.Join(t.TempDir(), "f")
	os.WriteFile(p, []byte("old"), 0o600)
	if err := writeFileAtomic(p, []byte("new"), 0o644); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(p); string(b) != "new" {
		t.Errorf("%s", b)
	}
	if err := writeFileAtomic(filepath.Join(p, "x", "y"), []byte("z"), 0o644); err == nil {
		t.Error("expected error for impossible path")
	}
}
