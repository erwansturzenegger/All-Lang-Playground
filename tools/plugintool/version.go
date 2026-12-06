package main

import (
	"fmt"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
)

// Commit is one Conventional Commit.
type Commit struct {
	SHA      string `json:"sha"`
	Type     string `json:"type"`
	Scope    string `json:"scope,omitempty"`
	Desc     string `json:"desc"`
	Subject  string `json:"subject"`
	Body     string `json:"body,omitempty"`
	Breaking bool   `json:"breaking"`
	PR       int    `json:"pr,omitempty"`
}

var (
	reConv = regexp.MustCompile(`^(\w+)(?:\(([^)]*)\))?(!)?:\s+(.+)$`)
	rePR   = regexp.MustCompile(`\s*\(#(\d+)\)\s*$`)
	reBrk  = regexp.MustCompile(`(?m)^BREAKING[ -]CHANGE:`)
)

// ParseCommit parses a subject/body into a Commit. Non conventional subjects get type "other".
func ParseCommit(sha, subject, body string) Commit {
	c := Commit{SHA: sha, Subject: subject, Body: body, Type: "other", Desc: subject}
	if m := rePR.FindStringSubmatch(subject); m != nil {
		c.PR, _ = strconv.Atoi(m[1])
		subject = strings.TrimSpace(rePR.ReplaceAllString(subject, ""))
		c.Desc = subject
	}
	if m := reConv.FindStringSubmatch(subject); m != nil {
		c.Type = strings.ToLower(m[1])
		c.Scope = m[2]
		c.Breaking = m[3] == "!"
		c.Desc = m[4]
	}
	if reBrk.MatchString(body) {
		c.Breaking = true
	}
	return c
}

// GitCommits runs git log for from..to (from may be empty).
func GitCommits(dir, from, to string) ([]Commit, error) {
	rng := to
	if from != "" {
		rng = from + ".." + to
	}
	cmd := exec.Command("git", "log", "--no-merges", "--format=%H%x1f%s%x1f%b%x1e", rng)
	cmd.Dir = dir
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("git log %s: %w", rng, err)
	}
	var cs []Commit
	for _, rec := range strings.Split(string(out), "\x1e") {
		rec = strings.Trim(rec, "\n")
		if rec == "" {
			continue
		}
		f := strings.SplitN(rec, "\x1f", 3)
		if len(f) < 3 {
			continue
		}
		cs = append(cs, ParseCommit(f[0], f[1], strings.TrimSpace(f[2])))
	}
	return cs, nil
}

// Semver is a parsed x.y.z.
type Semver struct{ Major, Minor, Patch int }

func ParseSemver(s string) (Semver, error) {
	s = strings.TrimPrefix(strings.TrimSpace(s), "v")
	m := reSemver.FindStringSubmatch(s)
	if m == nil {
		return Semver{}, fmt.Errorf("%q is not a plain x.y.z version", s)
	}
	a, _ := strconv.Atoi(m[1])
	b, _ := strconv.Atoi(m[2])
	c, _ := strconv.Atoi(m[3])
	return Semver{a, b, c}, nil
}

func (v Semver) String() string { return fmt.Sprintf("%d.%d.%d", v.Major, v.Minor, v.Patch) }

func (v Semver) Less(o Semver) bool {
	if v.Major != o.Major {
		return v.Major < o.Major
	}
	if v.Minor != o.Minor {
		return v.Minor < o.Minor
	}
	return v.Patch < o.Patch
}

// NextVersion computes the release version. last is the previous tag ("" for the first release,
// which is always 1.0.0 unless an explicit version is given). bump is auto|patch|minor|major.
func NextVersion(last, bump, explicit string, commits []Commit) (string, error) {
	var prev *Semver
	if last != "" {
		p, err := ParseSemver(last)
		if err != nil {
			return "", fmt.Errorf("last tag: %w", err)
		}
		prev = &p
	}
	if explicit != "" {
		v, err := ParseSemver(explicit)
		if err != nil {
			return "", err
		}
		if prev != nil && !prev.Less(v) {
			return "", fmt.Errorf("version %s must be greater than the last release %s", v, prev)
		}
		return v.String(), nil
	}
	if prev == nil {
		return "1.0.0", nil
	}
	if len(commits) == 0 {
		return "", fmt.Errorf("no commit since %s: nothing to release", last)
	}
	if bump == "" || bump == "auto" {
		bump = "patch"
		for _, c := range commits {
			if c.Breaking {
				bump = "major"
				break
			}
			if c.Type == "feat" {
				bump = "minor"
			}
		}
	}
	n := *prev
	switch bump {
	case "major":
		n = Semver{n.Major + 1, 0, 0}
	case "minor":
		n = Semver{n.Major, n.Minor + 1, 0}
	case "patch":
		n.Patch++
	default:
		return "", fmt.Errorf("unknown bump %q (auto|patch|minor|major)", bump)
	}
	return n.String(), nil
}
