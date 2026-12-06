# Go plugin (`lang-go`)

Go toolchain (GOPATH and caches in /cache/go).

- Image: `alllang-go:<version>`, one image per release line: `1.27`, `1.26` (default `1.27`).
- Default image size: 901 MB (uncompressed, 1.27).
- Memory limit: 768 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 13.

## Tools and licenses

- Go - BSD-3-Clause

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Image tag `golang:<line>-trixie`. `GOFLAGS=-buildvcs=false` avoids VCS stamping errors on mounted workspaces.

## Build and test locally

```sh
make plugin P=go V=1.27        # builds alllang-go:1.27
make plugin-test P=go V=1.27   # builds, runs `go run test/hello.go` and compares with test/expected.txt
```
