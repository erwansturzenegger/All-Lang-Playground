package main

import (
	"regexp"
	"strings"
)

// Dep is a bundled dependency with its declared license.
type Dep struct {
	Name    string `json:"name"`
	Version string `json:"version"`
	License string `json:"license"`
}

var reSep = regexp.MustCompile(`^={20,}$`)

// ParseLicenses reads THIRD_PARTY_LICENSES.txt as written by frontend/build.mjs: a "== Go modules"
// section followed by a "== npm packages" section, each entry starting after a separator line
// with "<name> <version>" (Go) or "<name>@<version>" (npm) then "License: <spdx>".
func ParseLicenses(txt string) (goMods, npm []Dep) {
	lines := strings.Split(strings.ReplaceAll(txt, "\r\n", "\n"), "\n")
	section := ""
	for i := 0; i < len(lines); i++ {
		l := lines[i]
		switch {
		case strings.HasPrefix(l, "== Go modules"):
			section = "go"
		case strings.HasPrefix(l, "== npm packages"):
			section = "npm"
		case reSep.MatchString(l) && i+2 < len(lines) && strings.HasPrefix(lines[i+2], "License: "):
			head := strings.TrimSpace(lines[i+1])
			lic := strings.TrimSpace(strings.TrimPrefix(lines[i+2], "License: "))
			d := Dep{License: lic}
			if section == "go" {
				if n, v, ok := strings.Cut(head, " "); ok {
					d.Name, d.Version = n, v
				} else {
					d.Name = head
				}
				goMods = append(goMods, d)
			} else if section == "npm" {
				if at := strings.LastIndex(head, "@"); at > 0 {
					d.Name, d.Version = head[:at], head[at+1:]
				} else {
					d.Name = head
				}
				npm = append(npm, d)
			}
		}
	}
	return
}
