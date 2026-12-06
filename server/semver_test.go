package main

import "testing"

func TestSemverCompare(t *testing.T) {
	cases := []struct {
		a, b string
		want int
	}{
		{"1.0.0", "1.0.0", 0}, {"1.0.1", "1.0.0", 1}, {"1.9.0", "1.10.0", -1}, {"v2.0.0", "1.99.99", 1},
		{"1.0.0-rc.1", "1.0.0", -1}, {"1.0.0-rc.2", "1.0.0-rc.10", -1}, {"1.0.0+build5", "1.0.0", 0},
		{"1.2", "1.2.0", 0}, {"1.0.0-alpha", "1.0.0-alpha.1", -1}, {"1.0.0-1", "1.0.0-alpha", -1},
	}
	for _, c := range cases {
		got, ok := semverCompare(c.a, c.b)
		if !ok || got != c.want {
			t.Errorf("cmp(%q,%q)=%d,%v want %d", c.a, c.b, got, ok, c.want)
		}
	}
	for _, bad := range []string{"", "x", "1.2.3.4", "1..2", "-1.0.0"} {
		if _, ok := parseSemver(bad); ok {
			t.Errorf("%q should not parse", bad)
		}
	}
}

func TestSemverSatisfies(t *testing.T) {
	cases := []struct {
		v, c string
		want bool
	}{
		{"1.0.0", ">=1.0.0", true}, {"0.9.9", ">=1.0.0", false}, {"1.5.0", ">=1.0.0 <2.0.0", true},
		{"2.0.0", ">=1.0.0 <2.0.0", false}, {"1.5.0", ">=1.0.0, <2.0.0", true}, {"1.2.3", "^1.2.0", true},
		{"2.0.0", "^1.2.0", false}, {"0.2.5", "^0.2.0", true}, {"0.3.0", "^0.2.0", false}, {"1.2.9", "~1.2.3", true},
		{"1.3.0", "~1.2.3", false}, {"1.0.0", "=1.0.0", true}, {"1.0.1", "1.0.0", false}, {"1.0.0", ">= 1.0.0", true},
		{"1.0.0", "", true}, {"1.0.0-rc.1", ">=1.0.0", false}, {"1.1.0", ">1.0.0", true}, {"1.0.0", "<=1.0.0", true},
	}
	for _, c := range cases {
		got, err := semverSatisfies(c.v, c.c)
		if err != nil || got != c.want {
			t.Errorf("satisfies(%q,%q)=%v,%v want %v", c.v, c.c, got, err, c.want)
		}
	}
	if _, err := semverSatisfies("1.0.0", ">=abc"); err == nil {
		t.Error("invalid constraint must error")
	}
	if _, err := semverSatisfies("nope", ">=1.0.0"); err == nil {
		t.Error("invalid version must error")
	}
}

func TestCoreCompatible(t *testing.T) {
	cases := []struct {
		core, c string
		want    bool
	}{
		{"dev", ">=99.0.0", true}, {"", ">=99.0.0", true}, {"1.0.0", ">=1.0.0", true}, {"1.0.0", ">=1.1.0", false},
		{"1.2.0", "", true}, {"garbage", ">=1.0.0", false}, {"1.0.0-rc.1", ">=1.0.0", true}, {"1.0.0-it", ">=1.1.0", false}, {"1.0.0", "???", false},
	}
	for _, c := range cases {
		if got := coreCompatible(c.core, c.c); got != c.want {
			t.Errorf("coreCompatible(%q,%q)=%v want %v", c.core, c.c, got, c.want)
		}
	}
}
