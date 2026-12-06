package main

import (
	"reflect"
	"testing"
)

func TestParseFroms(t *testing.T) {
	cases := []struct {
		name string
		df   string
		args map[string]string
		plat string
		want []string
		err  bool
	}{
		{"simple", "FROM debian:bookworm-slim\nRUN x\n", nil, "linux/amd64", []string{"debian:bookworm-slim"}, false},
		{"arg default", "ARG VERSION=25\nFROM eclipse-temurin:${VERSION}-jdk\n", nil, "linux/amd64", []string{"eclipse-temurin:25-jdk"}, false},
		{"build arg overrides", "ARG VERSION=25\nFROM eclipse-temurin:${VERSION}-jdk\n", map[string]string{"VERSION": "21"}, "linux/amd64", []string{"eclipse-temurin:21-jdk"}, false},
		{"stages and scratch", "FROM node:26 AS web\nFROM golang:1.27 AS build\nFROM scratch\nCOPY --from=web /a /a\nFROM web\n", nil, "linux/amd64", []string{"node:26", "golang:1.27"}, false},
		{"platform flag and continuation", "FROM --platform=$TARGETPLATFORM \\\n  # comment\n  ubuntu:24.04 AS x\n", nil, "linux/arm64", []string{"ubuntu:24.04"}, false},
		{"target arch", "FROM img:${TARGETARCH}\n", nil, "linux/arm64", []string{"img:arm64"}, false},
		{"default operator", "FROM img:${TAG:-latest}\n", nil, "linux/amd64", []string{"img:latest"}, false},
		{"unresolved", "FROM img:${NOPE}\n", nil, "linux/amd64", nil, true},
		{"lowercase", "from alpine:3.20\n", nil, "linux/amd64", []string{"alpine:3.20"}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := ParseFroms(c.df, c.args, c.plat)
			if (err != nil) != c.err {
				t.Fatalf("err = %v", err)
			}
			if !c.err && !reflect.DeepEqual(got, c.want) {
				t.Fatalf("got %v want %v", got, c.want)
			}
		})
	}
}

func TestDockerfileArgDefault(t *testing.T) {
	v, ok := dockerfileArgDefault("ARG VERSION=\"3.13\"\nFROM x\nARG VERSION=9\n", "VERSION")
	if !ok || v != "3.13" {
		t.Fatalf("got %q %v", v, ok)
	}
	if _, ok := dockerfileArgDefault("FROM x\nARG VERSION=9\n", "VERSION"); ok {
		t.Fatal("ARG after FROM must be ignored")
	}
}
