# Bun plugin (`lang-bun`)

Bun (runtime, bundler, package manager).

- Image: `alllang-bun:<version>`, one image per release line: `1` (default `1`).
- Default image size: 381 MB (uncompressed, 1).
- Memory limit: 512 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 6.

## Tools and licenses

- Bun - MIT
- JavaScriptCore/WebKit (statically linked) - LGPL-2.0

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Image tag `oven/bun:1-debian` (Debian 12; the upstream project does not publish a Debian 13 variant yet). Bun is statically linked with JavaScriptCore (LGPL-2.0); the sources are published by Oven.

## Build and test locally

```sh
make plugin P=bun V=1        # builds alllang-bun:1
make plugin-test P=bun V=1   # builds, runs `bun test/hello.ts` and compares with test/expected.txt
```
