package main

import "testing"

func TestParseCommit(t *testing.T) {
	cases := []struct {
		subj, body string
		typ, scope string
		brk        bool
		pr         int
		desc       string
	}{
		{"feat(site): bilingual GitHub Pages website (#13)", "", "feat", "site", false, 13, "bilingual GitHub Pages website"},
		{"fix: crash", "", "fix", "", false, 0, "crash"},
		{"feat!: drop API", "", "feat", "", true, 0, "drop API"},
		{"refactor(core): x", "BREAKING CHANGE: removed", "refactor", "core", true, 0, "x"},
		{"Update README", "", "other", "", false, 0, "Update README"},
		{"docs: english documentation with french translations (#11)", "", "docs", "", false, 11, "english documentation with french translations"},
	}
	for _, c := range cases {
		got := ParseCommit("abcdef1234567", c.subj, c.body)
		if got.Type != c.typ || got.Scope != c.scope || got.Breaking != c.brk || got.PR != c.pr || got.Desc != c.desc {
			t.Errorf("%q: %+v", c.subj, got)
		}
	}
}

func TestNextVersion(t *testing.T) {
	feat := []Commit{{Type: "fix"}, {Type: "feat"}}
	fix := []Commit{{Type: "fix"}, {Type: "docs"}}
	brk := []Commit{{Type: "feat"}, {Type: "fix", Breaking: true}}
	cases := []struct {
		last, bump, explicit string
		cs                   []Commit
		want                 string
		err                  bool
	}{
		{"", "auto", "", nil, "1.0.0", false},
		{"", "minor", "", fix, "1.0.0", false},
		{"v1.0.0", "auto", "", fix, "1.0.1", false},
		{"v1.0.0", "auto", "", feat, "1.1.0", false},
		{"v1.4.2", "auto", "", brk, "2.0.0", false},
		{"v1.4.2", "patch", "", brk, "1.4.3", false},
		{"v1.4.2", "minor", "", fix, "1.5.0", false},
		{"v1.4.2", "major", "", fix, "2.0.0", false},
		{"v1.4.2", "auto", "1.5.0", nil, "1.5.0", false},
		{"v1.4.2", "auto", "1.4.2", fix, "", true},
		{"v1.4.2", "auto", "1.4", fix, "", true},
		{"v1.4.2", "auto", "", nil, "", true},
		{"v1.4.2", "weird", "", fix, "", true},
		{"junk", "auto", "", fix, "", true},
		{"", "auto", "2.0.0", nil, "2.0.0", false},
	}
	for _, c := range cases {
		got, err := NextVersion(c.last, c.bump, c.explicit, c.cs)
		if (err != nil) != c.err || got != c.want {
			t.Errorf("%+v: got %q err %v", c, got, err)
		}
	}
}
