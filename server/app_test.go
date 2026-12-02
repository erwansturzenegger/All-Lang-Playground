package main

import "testing"

func TestCheckPassword(t *testing.T) {
	for _, c := range []struct {
		pw       string
		insecure bool
		ok       bool
	}{{"", false, false}, {"change-me", false, false}, {"short", false, false}, {"longenough", false, true}, {"", true, true}, {"change-me", true, true}} {
		if err := checkPassword(c.pw, c.insecure); (err == nil) != c.ok {
			t.Errorf("%q insecure=%v: err=%v", c.pw, c.insecure, err)
		}
	}
}
