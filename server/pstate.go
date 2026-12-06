package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
)

type versionState struct {
	MemLimitMB int `json:"memLimitMB,omitempty"`
}

type pluginState struct {
	Version        string                   `json:"version"`
	Source         string                   `json:"source"` // registry | bundled
	DefaultVersion string                   `json:"defaultVersion,omitempty"`
	Versions       map[string]*versionState `json:"versions,omitempty"`
}

type stateDoc struct {
	FirstRunDone bool                    `json:"firstRunDone"`
	Plugins      map[string]*pluginState `json:"plugins"`
}

// stateStore persists state.json (atomic writes: temp file + rename).
type stateStore struct {
	mu   sync.Mutex
	path string
	doc  stateDoc
}

func newStateStore(dir string) *stateStore {
	s := &stateStore{path: filepath.Join(dir, "state.json")}
	s.doc.Plugins = map[string]*pluginState{}
	if b, err := os.ReadFile(s.path); err == nil {
		var d stateDoc
		if json.Unmarshal(b, &d) == nil {
			s.doc = d
			if s.doc.Plugins == nil {
				s.doc.Plugins = map[string]*pluginState{}
			}
		}
	}
	return s
}

func (s *stateStore) saveLocked() error {
	b, err := json.MarshalIndent(s.doc, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return err
	}
	return writeFileAtomic(s.path, b, 0o644)
}

// writeFileAtomic writes via a temp file in the same directory, fsyncs, then renames.
func writeFileAtomic(path string, data []byte, perm os.FileMode) error {
	f, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".tmp*")
	if err != nil {
		return err
	}
	tmp := f.Name()
	ok := false
	defer func() {
		if !ok {
			os.Remove(tmp)
		}
	}()
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Chmod(tmp, perm); err != nil {
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		return err
	}
	ok = true
	return nil
}

func clonePluginState(p *pluginState) *pluginState {
	c := *p
	c.Versions = map[string]*versionState{}
	for k, v := range p.Versions {
		vv := *v
		c.Versions[k] = &vv
	}
	return &c
}

// get returns a copy of the plugin state (nil if not installed).
func (s *stateStore) get(id string) *pluginState {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p := s.doc.Plugins[id]; p != nil {
		return clonePluginState(p)
	}
	return nil
}

func (s *stateStore) all() map[string]*pluginState {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[string]*pluginState, len(s.doc.Plugins))
	for k, v := range s.doc.Plugins {
		out[k] = clonePluginState(v)
	}
	return out
}

// update applies fn to the plugin entry (created if missing) and persists.
func (s *stateStore) update(id string, fn func(p *pluginState)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.doc.Plugins[id]
	if p == nil {
		p = &pluginState{Versions: map[string]*versionState{}}
	}
	if p.Versions == nil {
		p.Versions = map[string]*versionState{}
	}
	fn(p)
	s.doc.Plugins[id] = p
	return s.saveLocked()
}

func (s *stateStore) remove(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.doc.Plugins, id)
	return s.saveLocked()
}

func (s *stateStore) firstRunDone() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.doc.FirstRunDone
}

func (s *stateStore) setFirstRunDone() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.doc.FirstRunDone = true
	return s.saveLocked()
}
