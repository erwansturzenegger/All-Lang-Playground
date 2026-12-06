package main

import (
	"strconv"
	"strings"
)

// semver is a minimal semantic version (major.minor.patch[-pre]); build metadata is ignored.
type semver struct {
	maj, min, pat int
	pre           string
}

// parseSemver accepts "1.2.3", "v1.2.3", "1.2" and "1" (missing parts are 0), with an optional -prerelease.
func parseSemver(s string) (semver, bool) {
	s = strings.TrimPrefix(strings.TrimSpace(s), "v")
	if i := strings.IndexByte(s, '+'); i >= 0 {
		s = s[:i]
	}
	var v semver
	if i := strings.IndexByte(s, '-'); i >= 0 {
		v.pre, s = s[i+1:], s[:i]
	}
	parts := strings.Split(s, ".")
	if s == "" || len(parts) > 3 {
		return v, false
	}
	n := [3]int{}
	for i, p := range parts {
		x, err := strconv.Atoi(p)
		if err != nil || x < 0 || p == "" {
			return v, false
		}
		n[i] = x
	}
	v.maj, v.min, v.pat = n[0], n[1], n[2]
	return v, true
}

// cmp returns -1, 0 or 1. A prerelease sorts before the release.
func (a semver) cmp(b semver) int {
	for _, p := range [][2]int{{a.maj, b.maj}, {a.min, b.min}, {a.pat, b.pat}} {
		if p[0] != p[1] {
			if p[0] < p[1] {
				return -1
			}
			return 1
		}
	}
	switch {
	case a.pre == b.pre:
		return 0
	case a.pre == "":
		return 1
	case b.pre == "":
		return -1
	}
	return cmpPre(a.pre, b.pre)
}

func cmpPre(a, b string) int {
	as, bs := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(as) && i < len(bs); i++ {
		x, ex := strconv.Atoi(as[i])
		y, ey := strconv.Atoi(bs[i])
		switch {
		case ex == nil && ey == nil && x != y:
			if x < y {
				return -1
			}
			return 1
		case ex == nil && ey != nil:
			return -1
		case ex != nil && ey == nil:
			return 1
		case ex != nil && ey != nil && as[i] != bs[i]:
			if as[i] < bs[i] {
				return -1
			}
			return 1
		}
	}
	switch {
	case len(as) < len(bs):
		return -1
	case len(as) > len(bs):
		return 1
	}
	return 0
}

// semverCompare compares two version strings; ok=false if either is invalid.
func semverCompare(a, b string) (int, bool) {
	x, ok1 := parseSemver(a)
	y, ok2 := parseSemver(b)
	if !ok1 || !ok2 {
		return 0, false
	}
	return x.cmp(y), true
}

// semverSatisfies reports whether version v satisfies a constraint such as ">=1.0.0",
// "^1.2", "~1.2.3", "<2", "=1.0.0" or several space/comma separated ones (all must hold).
// An empty constraint is always satisfied. An invalid constraint returns an error.
func semverSatisfies(v, constraint string) (bool, error) {
	cv, ok := parseSemver(v)
	if !ok {
		return false, &httpErr{400, "invalid version " + strconv.Quote(v)}
	}
	fields := strings.FieldsFunc(constraint, func(r rune) bool { return r == ' ' || r == ',' })
	for i := 0; i < len(fields); i++ {
		f := fields[i]
		// ">= 1.0.0" written with a space
		if (f == ">=" || f == ">" || f == "<=" || f == "<" || f == "=" || f == "^" || f == "~") && i+1 < len(fields) {
			f += fields[i+1]
			i++
		}
		op := ""
		for _, o := range []string{">=", "<=", ">", "<", "=", "^", "~"} {
			if strings.HasPrefix(f, o) {
				op, f = o, f[len(o):]
				break
			}
		}
		t, ok := parseSemver(f)
		if !ok {
			return false, &httpErr{400, "invalid constraint " + strconv.Quote(constraint)}
		}
		c := cv.cmp(t)
		var pass bool
		switch op {
		case ">=":
			pass = c >= 0
		case ">":
			pass = c > 0
		case "<=":
			pass = c <= 0
		case "<":
			pass = c < 0
		case "", "=":
			pass = c == 0
		case "^":
			pass = c >= 0 && cv.cmp(caretUpper(t)) < 0
		case "~":
			pass = c >= 0 && cv.cmp(semver{maj: t.maj, min: t.min + 1}) < 0
		}
		if !pass {
			return false, nil
		}
	}
	return true, nil
}

func caretUpper(t semver) semver {
	switch {
	case t.maj > 0:
		return semver{maj: t.maj + 1}
	case t.min > 0:
		return semver{min: t.min + 1}
	}
	return semver{pat: t.pat + 1}
}

// coreCompatible: whether the running core (coreVersion, "dev" = always compatible) satisfies
// a plugin's compat.core constraint. Unparsable input is treated as incompatible except for "dev".
func coreCompatible(coreVersion, constraint string) bool {
	if coreVersion == "" || coreVersion == "dev" || strings.TrimSpace(constraint) == "" {
		return true
	}
	// a release candidate of 1.0.0 satisfies ">=1.0.0": compare the numeric part only
	if i := strings.IndexByte(coreVersion, '-'); i > 0 {
		coreVersion = coreVersion[:i]
	}
	ok, err := semverSatisfies(coreVersion, constraint)
	return err == nil && ok
}
