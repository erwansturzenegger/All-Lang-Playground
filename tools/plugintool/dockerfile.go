package main

import (
	"fmt"
	"regexp"
	"strings"
)

var (
	reFrom = regexp.MustCompile(`(?i)^FROM\s+(.*)$`)
	reArg  = regexp.MustCompile(`(?i)^ARG\s+(.*)$`)
	reVar  = regexp.MustCompile(`\$\{([A-Za-z_][A-Za-z0-9_]*)(?::?([-+])([^}]*))?\}|\$([A-Za-z_][A-Za-z0-9_]*)`)
)

// logicalLines joins continuation lines and drops comments / blank lines.
func logicalLines(content string) []string {
	var out []string
	var cur strings.Builder
	for _, raw := range strings.Split(strings.ReplaceAll(content, "\r\n", "\n"), "\n") {
		t := strings.TrimSpace(raw)
		if strings.HasPrefix(t, "#") {
			continue // comment lines are ignored, also inside continuations
		}
		if strings.HasSuffix(t, "\\") {
			cur.WriteString(strings.TrimSuffix(t, "\\"))
			cur.WriteString(" ")
			continue
		}
		cur.WriteString(t)
		if s := strings.TrimSpace(cur.String()); s != "" {
			out = append(out, s)
		}
		cur.Reset()
	}
	if s := strings.TrimSpace(cur.String()); s != "" {
		out = append(out, s)
	}
	return out
}

func expand(s string, vars map[string]string) (string, error) {
	var err error
	out := reVar.ReplaceAllStringFunc(s, func(m string) string {
		sub := reVar.FindStringSubmatch(m)
		name := sub[1]
		if name == "" {
			name = sub[4]
		}
		val, ok := vars[name]
		switch sub[2] {
		case "-":
			if !ok || val == "" {
				return sub[3]
			}
		case "+":
			if ok && val != "" {
				return sub[3]
			}
			return ""
		}
		if !ok {
			err = fmt.Errorf("unresolved variable %q in %q", name, s)
		}
		return val
	})
	return out, err
}

func platformVars(platform string) map[string]string {
	parts := strings.Split(platform, "/")
	v := map[string]string{"TARGETPLATFORM": platform}
	if len(parts) > 0 {
		v["TARGETOS"] = parts[0]
	}
	if len(parts) > 1 {
		v["TARGETARCH"] = parts[1]
	}
	v["TARGETVARIANT"] = ""
	if len(parts) > 2 {
		v["TARGETVARIANT"] = parts[2]
	}
	return v
}

// ParseFroms returns the external base images of a Dockerfile, in order, with ARG values and
// predefined platform arguments expanded. Stage references and "scratch" are omitted.
func ParseFroms(content string, buildArgs map[string]string, platform string) ([]string, error) {
	vars := platformVars(platform)
	globals := map[string]string{}
	stages := map[string]bool{}
	var refs []string
	seenFrom := false
	for _, line := range logicalLines(content) {
		if m := reArg.FindStringSubmatch(line); m != nil && !seenFrom {
			for _, decl := range strings.Fields(m[1]) {
				name, def, hasDef := strings.Cut(decl, "=")
				def = strings.Trim(def, `"'`)
				if v, ok := buildArgs[name]; ok {
					globals[name] = v
				} else if hasDef {
					exp, err := expand(def, mergeVars(vars, globals))
					if err != nil {
						return nil, err
					}
					globals[name] = exp
				}
			}
			continue
		}
		m := reFrom.FindStringSubmatch(line)
		if m == nil {
			continue
		}
		seenFrom = true
		fields := strings.Fields(m[1])
		for len(fields) > 0 && strings.HasPrefix(fields[0], "--") {
			fields = fields[1:]
		}
		if len(fields) == 0 {
			return nil, fmt.Errorf("empty FROM")
		}
		ref, err := expand(fields[0], mergeVars(vars, globals))
		if err != nil {
			return nil, err
		}
		isStage := stages[strings.ToLower(ref)]
		if len(fields) >= 3 && strings.EqualFold(fields[1], "AS") {
			stages[strings.ToLower(fields[2])] = true
		}
		if strings.EqualFold(ref, "scratch") || isStage {
			continue
		}
		refs = append(refs, ref)
	}
	return refs, nil
}

func mergeVars(a, b map[string]string) map[string]string {
	o := make(map[string]string, len(a)+len(b))
	for k, v := range a {
		o[k] = v
	}
	for k, v := range b {
		o[k] = v
	}
	return o
}

// dockerfileArgDefault returns the default value of a global ARG.
func dockerfileArgDefault(content, name string) (string, bool) {
	for _, line := range logicalLines(content) {
		if reFrom.MatchString(line) {
			break
		}
		if m := reArg.FindStringSubmatch(line); m != nil {
			for _, decl := range strings.Fields(m[1]) {
				n, v, ok := strings.Cut(decl, "=")
				if n == name && ok {
					return strings.Trim(v, `"'`), true
				}
			}
		}
	}
	return "", false
}
