package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
)

// FromDigest is a base image with its resolved digest per platform.
type FromDigest struct {
	Ref     string            `json:"ref"`
	Digests map[string]string `json:"digests"`
}

// ImageFP is the fingerprint of one image (docs/PLUGINS.md D9).
type ImageFP struct {
	ImageSpec
	Platforms   []string     `json:"platforms"`
	Fingerprint string       `json:"fingerprint"`
	Short       string       `json:"short"`
	Tag         string       `json:"tag"` // content-addressed tag
	Froms       []FromDigest `json:"froms"`
	Files       int          `json:"files"`
}

const fpFormat = "alllang-fingerprint/1"

// core build inputs (everything the root Dockerfile copies or compiles)
var coreInputs = []string{"Dockerfile", ".dockerignore", "server", "frontend", "plugins"}

func skipCommon(rel string, d fs.DirEntry) bool {
	n := d.Name()
	return d.IsDir() && (n == "node_modules" || n == ".git")
}

// fileList returns the sorted relative paths that feed the fingerprint of spec.
func fileList(root string, spec ImageSpec) (base string, files []string, err error) {
	var starts []string
	var skip func(rel string, d fs.DirEntry) bool
	if spec.Kind == "core" {
		base = root
		starts = coreInputs
		skip = func(rel string, d fs.DirEntry) bool {
			return skipCommon(rel, d) || (d.IsDir() && rel == "server/web")
		}
	} else {
		base = filepath.Join(root, filepath.FromSlash(spec.Context))
		starts = []string{"."}
		skip = func(rel string, d fs.DirEntry) bool {
			if skipCommon(rel, d) {
				return true
			}
			if d.IsDir() && rel == "test" {
				return true
			}
			return !d.IsDir() && rel == "README.md"
		}
	}
	for _, s := range starts {
		start := filepath.Join(base, s)
		if _, serr := os.Lstat(start); serr != nil {
			if os.IsNotExist(serr) {
				continue
			}
			return "", nil, serr
		}
		err = filepath.WalkDir(start, func(p string, d fs.DirEntry, werr error) error {
			if werr != nil {
				return werr
			}
			rel, _ := filepath.Rel(base, p)
			rel = filepath.ToSlash(rel)
			if rel == "." {
				return nil
			}
			if skip(rel, d) {
				if d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
			if !d.IsDir() {
				files = append(files, rel)
			}
			return nil
		})
		if err != nil {
			return "", nil, err
		}
	}
	sort.Strings(files)
	return base, files, nil
}

func hashFile(path string) (string, bool, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return "", false, err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		t, err := os.Readlink(path)
		return "symlink:" + t, false, err
	}
	f, err := os.Open(path)
	if err != nil {
		return "", false, err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", false, err
	}
	return hex.EncodeToString(h.Sum(nil)), info.Mode()&0o111 != 0, nil
}

// Fingerprints computes the fingerprint of every image for the given platforms.
func Fingerprints(ctx context.Context, root string, specs []ImageSpec, platforms []string, res Resolver, salt string) ([]ImageFP, error) {
	type job struct{ ref, platform string }
	froms := make([]map[string][]string, len(specs))
	need := map[job]bool{}
	for i, s := range specs {
		df, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(s.Dockerfile)))
		if err != nil {
			return nil, fmt.Errorf("%s: %w", s.Name, err)
		}
		froms[i] = map[string][]string{}
		for _, p := range platforms {
			refs, err := ParseFroms(string(df), s.BuildArgs, p)
			if err != nil {
				return nil, fmt.Errorf("%s: %s: %w", s.Name, s.Dockerfile, err)
			}
			if len(refs) == 0 {
				return nil, fmt.Errorf("%s: no external FROM in %s", s.Name, s.Dockerfile)
			}
			froms[i][p] = refs
			for _, r := range refs {
				need[job{r, p}] = true
			}
		}
	}
	// resolve every distinct (ref, platform) once, in parallel
	digests := map[job]string{}
	var mu sync.Mutex
	var firstErr error
	sem := make(chan struct{}, 8)
	var wg sync.WaitGroup
	for j := range need {
		wg.Add(1)
		sem <- struct{}{}
		go func(j job) {
			defer wg.Done()
			defer func() { <-sem }()
			d, err := res.Resolve(ctx, j.ref, j.platform)
			mu.Lock()
			defer mu.Unlock()
			if err != nil && firstErr == nil {
				firstErr = err
			}
			digests[j] = d
		}(j)
	}
	wg.Wait()
	if firstErr != nil {
		return nil, firstErr
	}
	out := make([]ImageFP, 0, len(specs))
	for i, s := range specs {
		base, files, err := fileList(root, s)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", s.Name, err)
		}
		h := sha256.New()
		fmt.Fprintln(h, fpFormat)
		if salt != "" {
			fmt.Fprintf(h, "salt %s\n", salt)
		}
		for _, f := range files {
			sum, exec, err := hashFile(filepath.Join(base, filepath.FromSlash(f)))
			if err != nil {
				return nil, err
			}
			fmt.Fprintf(h, "file %s %t %s\n", f, exec, sum)
		}
		keys := make([]string, 0, len(s.BuildArgs))
		for k := range s.BuildArgs {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			fmt.Fprintf(h, "arg %s=%s\n", k, s.BuildArgs[k])
		}
		ps := append([]string(nil), platforms...)
		sort.Strings(ps)
		merged := map[string]*FromDigest{}
		var order []string
		for _, p := range ps {
			for n, r := range froms[i][p] {
				d := digests[job{r, p}]
				fmt.Fprintf(h, "from %s %d %s %s\n", p, n, r, d)
				if merged[r] == nil {
					merged[r] = &FromDigest{Ref: r, Digests: map[string]string{}}
					order = append(order, r)
				}
				merged[r].Digests[p] = d
			}
		}
		fp := hex.EncodeToString(h.Sum(nil))
		short := fp[:12]
		tag := "fp-" + short
		if s.Kind == "language" {
			tag = s.Version + "-fp-" + short
		}
		item := ImageFP{ImageSpec: s, Platforms: ps, Fingerprint: fp, Short: short, Tag: tag, Files: len(files)}
		for _, r := range order {
			item.Froms = append(item.Froms, *merged[r])
		}
		out = append(out, item)
	}
	return out, nil
}

// LoadDigests reads a JSON map {"ref": "sha256:..." | {"linux/amd64": "sha256:..."}}.
func ParseDigestsJSON(b []byte) (map[string]map[string]string, error) {
	var raw map[string]any
	if err := json.Unmarshal(b, &raw); err != nil {
		return nil, err
	}
	out := map[string]map[string]string{}
	for ref, v := range raw {
		switch t := v.(type) {
		case string:
			out[ref] = map[string]string{"*": t}
		case map[string]any:
			m := map[string]string{}
			for p, d := range t {
				ds, ok := d.(string)
				if !ok || !strings.HasPrefix(ds, "sha256:") {
					return nil, fmt.Errorf("digest for %s/%s must be a sha256 string", ref, p)
				}
				m[p] = ds
			}
			out[ref] = m
		default:
			return nil, fmt.Errorf("digest for %s must be a string or an object", ref)
		}
	}
	return out, nil
}
