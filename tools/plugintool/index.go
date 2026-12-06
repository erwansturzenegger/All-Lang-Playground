package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// TrivySummary counts findings of a vulnerability scan (fixed vulnerabilities only).
type TrivySummary struct {
	Critical int `json:"critical"`
	High     int `json:"high"`
	Medium   int `json:"medium"`
	Low      int `json:"low"`
	Unknown  int `json:"unknown"`
}

// ImageMeta is the facts about one published image, collected by the release workflow (images.json).
type ImageMeta struct {
	Name        string            `json:"name"`
	Kind        string            `json:"kind"`
	Plugin      string            `json:"plugin,omitempty"`
	Lang        string            `json:"lang,omitempty"`
	Version     string            `json:"version,omitempty"`
	Repo        string            `json:"repo"`
	Ref         string            `json:"ref"`    // tagged reference of this release
	Digest      string            `json:"digest"` // multi-arch index digest
	Platforms   map[string]string `json:"platforms"`
	Fingerprint string            `json:"fingerprint"`
	Reused      bool              `json:"reused"`
	BuiltIn     string            `json:"builtIn"`
	SizeBytes   map[string]int64  `json:"sizeBytes"` // compressed size per platform
	ToolVersion string            `json:"toolVersion,omitempty"`
	Froms       []FromDigest      `json:"froms,omitempty"`
	Tags        []string          `json:"tags,omitempty"`
	Trivy       *TrivySummary     `json:"trivy,omitempty"`
	SBOM        string            `json:"sbom,omitempty"` // release asset file name
}

// MaxSizeMB is the largest compressed per-platform size in MB (decimal), rounded up.
func (m ImageMeta) MaxSizeMB() int {
	var max int64
	for _, s := range m.SizeBytes {
		if s > max {
			max = s
		}
	}
	return int(math.Ceil(float64(max) / 1e6))
}

// Index is the registry document (docs/PLUGINS.md section 6).
type Index struct {
	Schema      int           `json:"schema"`
	GeneratedAt string        `json:"generatedAt"`
	Release     string        `json:"release"`
	Core        IndexCore     `json:"core"`
	Plugins     []IndexPlugin `json:"plugins"`
}

type IndexCore struct {
	Image   string `json:"image"`
	Version string `json:"version"`
	Digest  string `json:"digest"`
}

type IndexPlugin struct {
	ID             string                `json:"id"`
	Type           string                `json:"type"`
	Version        string                `json:"version"`
	Name           string                `json:"name"`
	Icon           string                `json:"icon"`
	Description    map[string]string     `json:"description"`
	Tags           []string              `json:"tags"`
	Bundles        []string              `json:"bundles"`
	Tiobe          *int                  `json:"tiobe"`
	Compat         map[string]string     `json:"compat"`
	Manifest       string                `json:"manifest"`
	ManifestSha256 string                `json:"manifestSha256"`
	Archive        string                `json:"archive"`
	ArchiveSha256  string                `json:"archiveSha256"`
	ArchiveSize    int64                 `json:"archiveSize"`
	Images         map[string]IndexImage `json:"images,omitempty"`
}

type IndexImage struct {
	Ref         string            `json:"ref"`
	Digest      string            `json:"digest"`
	Platforms   map[string]string `json:"platforms"`
	Fingerprint string            `json:"fingerprint"`
	Reused      bool              `json:"reused"`
	BuiltIn     string            `json:"builtIn"`
	SizeMB      int               `json:"sizeMB"`
	ToolVersion string            `json:"toolVersion,omitempty"`
}

func sha256Hex(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

// PackPlugin builds a deterministic tar.gz of a plugin directory: sorted entries, fixed
// mtime/owner/modes, no gzip header metadata. Every entry lives under "<id>/".
func PackPlugin(dir, id string) ([]byte, error) {
	var files []string
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if n := d.Name(); n == "node_modules" || n == ".git" {
				return filepath.SkipDir
			}
			return nil
		}
		if n := d.Name(); n == ".DS_Store" {
			return nil
		}
		rel, _ := filepath.Rel(dir, p)
		files = append(files, filepath.ToSlash(rel))
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Strings(files)
	var buf bytes.Buffer
	gz, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	tw := tar.NewWriter(gz)
	for _, f := range files {
		p := filepath.Join(dir, filepath.FromSlash(f))
		info, err := os.Lstat(p)
		if err != nil {
			return nil, err
		}
		if !info.Mode().IsRegular() {
			return nil, fmt.Errorf("%s: only regular files are allowed in a plugin", f)
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return nil, err
		}
		mode := int64(0o644)
		if info.Mode()&0o111 != 0 {
			mode = 0o755
		}
		hdr := &tar.Header{Name: id + "/" + f, Mode: mode, Size: int64(len(b)), Typeflag: tar.TypeReg, Format: tar.FormatPAX}
		if err := tw.WriteHeader(hdr); err != nil {
			return nil, err
		}
		if _, err := tw.Write(b); err != nil {
			return nil, err
		}
	}
	if err := tw.Close(); err != nil {
		return nil, err
	}
	if err := gz.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// BuildIndex writes <out>/index.json, <out>/<id>/<version>/manifest.json and the archives.
// images may be nil only when allowMissing is true.
func BuildIndex(ms []*Manifest, images []ImageMeta, out, release, generatedAt string, allowMissing bool) (*Index, error) {
	byKey := map[string]ImageMeta{}
	var core *ImageMeta
	for i, im := range images {
		if im.Kind == "core" {
			core = &images[i]
			continue
		}
		byKey[im.Lang+"@"+im.Version] = im
	}
	idx := &Index{Schema: 1, GeneratedAt: generatedAt, Release: release, Plugins: []IndexPlugin{}}
	if core != nil {
		idx.Core = IndexCore{Image: core.Repo, Version: strings.TrimPrefix(release, "v"), Digest: core.Digest}
	} else if !allowMissing {
		return nil, fmt.Errorf("core image metadata is missing")
	}
	for _, m := range ms {
		base := fmt.Sprintf("%s/%s", m.ID, m.Version)
		if err := os.MkdirAll(filepath.Join(out, filepath.FromSlash(base)), 0o755); err != nil {
			return nil, err
		}
		mb, err := os.ReadFile(filepath.Join(m.Dir, "manifest.json"))
		if err != nil {
			return nil, err
		}
		if err := os.WriteFile(filepath.Join(out, filepath.FromSlash(base), "manifest.json"), mb, 0o644); err != nil {
			return nil, err
		}
		ab, err := PackPlugin(m.Dir, m.ID)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", m.ID, err)
		}
		aname := fmt.Sprintf("%s-%s.tar.gz", m.ID, m.Version)
		if err := os.WriteFile(filepath.Join(out, filepath.FromSlash(base), aname), ab, 0o644); err != nil {
			return nil, err
		}
		p := IndexPlugin{
			ID: m.ID, Type: m.Type, Version: m.Version, Name: m.Name, Icon: m.Icon, Description: m.Description,
			Tags: nonNil(m.Tags), Bundles: nonNil(m.Bundles), Tiobe: m.Tiobe, Compat: m.Compat,
			Manifest: base + "/manifest.json", ManifestSha256: sha256Hex(mb),
			Archive: base + "/" + aname, ArchiveSha256: sha256Hex(ab), ArchiveSize: int64(len(ab)),
		}
		if m.Language != nil {
			p.Images = map[string]IndexImage{}
			for _, v := range m.Language.Versions {
				im, ok := byKey[m.Language.ID+"@"+v.Version]
				if !ok {
					if allowMissing {
						continue
					}
					return nil, fmt.Errorf("no image metadata for %s %s", m.Language.ID, v.Version)
				}
				p.Images[v.Version] = IndexImage{
					Ref: im.Ref, Digest: im.Digest, Platforms: im.Platforms, Fingerprint: im.Fingerprint,
					Reused: im.Reused, BuiltIn: im.BuiltIn, SizeMB: im.MaxSizeMB(), ToolVersion: im.ToolVersion,
				}
			}
		}
		idx.Plugins = append(idx.Plugins, p)
	}
	sort.Slice(idx.Plugins, func(i, j int) bool { return idx.Plugins[i].ID < idx.Plugins[j].ID })
	b, err := json.MarshalIndent(idx, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(out, "index.json"), append(b, '\n'), 0o644); err != nil {
		return nil, err
	}
	return idx, nil
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
