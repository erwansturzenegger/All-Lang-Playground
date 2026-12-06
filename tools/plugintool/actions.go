package main

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// ActionUse is a GitHub Action referenced by a workflow.
type ActionUse struct {
	Name   string `json:"name"`
	Ref    string `json:"ref"`           // commit SHA (or tag when not pinned)
	Tag    string `json:"tag,omitempty"` // human tag kept in the trailing comment
	Pinned bool   `json:"pinned"`
}

var (
	reUses = regexp.MustCompile(`^\s*(?:-\s*)?uses:\s*['"]?([^\s'"#]+)['"]?\s*(?:#\s*(\S+))?`)
	reSHA  = regexp.MustCompile(`^[0-9a-f]{40}$|^[0-9a-f]{64}$`)
)

// ScanActions lists the distinct third-party actions used by the workflows of dir.
func ScanActions(dir string) ([]ActionUse, error) {
	files, _ := filepath.Glob(filepath.Join(dir, "*.yml"))
	more, _ := filepath.Glob(filepath.Join(dir, "*.yaml"))
	files = append(files, more...)
	seen := map[string]ActionUse{}
	for _, f := range files {
		fh, err := os.Open(f)
		if err != nil {
			return nil, err
		}
		sc := bufio.NewScanner(fh)
		for sc.Scan() {
			m := reUses.FindStringSubmatch(sc.Text())
			if m == nil || strings.HasPrefix(m[1], "./") || strings.HasPrefix(m[1], "docker://") {
				continue
			}
			name, ref, ok := strings.Cut(m[1], "@")
			if !ok {
				ref = ""
			}
			a := ActionUse{Name: name, Ref: ref, Tag: m[2], Pinned: reSHA.MatchString(ref)}
			seen[name+"@"+ref] = a
		}
		fh.Close()
	}
	out := make([]ActionUse, 0, len(seen))
	for _, a := range seen {
		out = append(out, a)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Name != out[j].Name {
			return out[i].Name < out[j].Name
		}
		return out[i].Ref < out[j].Ref
	})
	return out, nil
}

// CheckPinned returns an error listing actions that are not pinned to a commit SHA
// or lack the version comment.
func CheckPinned(uses []ActionUse) error {
	var bad []string
	for _, a := range uses {
		switch {
		case !a.Pinned:
			bad = append(bad, fmt.Sprintf("%s@%s is not pinned to a commit SHA", a.Name, a.Ref))
		case a.Tag == "":
			bad = append(bad, fmt.Sprintf("%s@%s has no `# vX.Y.Z` comment", a.Name, a.Ref))
		}
	}
	if len(bad) > 0 {
		return fmt.Errorf("%s", strings.Join(bad, "\n"))
	}
	return nil
}
