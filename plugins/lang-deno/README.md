# Deno plugin (`lang-deno`)

Deno (native TypeScript, npm:/jsr: imports).

- Image: `alllang-deno:<version>`, one image per release line: `2` (default `2`).
- Default image size: 303 MB (uncompressed, 2).
- Memory limit: 512 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 6.

## Tools and licenses

- Deno - MIT

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Image tag `denoland/deno:debian`, which always follows the newest Deno 2.x (Debian 12 base; no Debian 13 variant is published upstream). `DENO_DIR` is `/cache/deno`.

## Build and test locally

```sh
make plugin P=deno V=2        # builds alllang-deno:2
make plugin-test P=deno V=2   # builds, runs `deno run -A test/hello.ts` and compares with test/expected.txt
```
