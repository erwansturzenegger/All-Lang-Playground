# Node.js plugin (`lang-node`)

Node.js with npm, pnpm, tsx and TypeScript.

- Image: `alllang-node:<version>`, one image per release line: `26`, `24`, `22` (default `24`).
- Default image size: 465 MB (uncompressed, 24).
- Memory limit: 512 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 6.

## Tools and licenses

- Node.js - MIT
- npm - Artistic-2.0
- pnpm - MIT
- tsx - MIT
- TypeScript - Apache-2.0
- Prettier - MIT
- vscode-js-debug - MIT (the debugger behind **Debug**, `F5`; release archive checked by sha256)

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Image tag `node:<line>-trixie-slim`, rebuilt as soon as a new patch of the line is published. `npm`, `pnpm` (store in `/cache/pnpm`), `tsx` (run TypeScript directly) and `tsc` are on the PATH.

## Build and test locally

```sh
make plugin P=node V=24        # builds alllang-node:24
make plugin-test P=node V=24   # builds, runs `node test/hello.js` and compares with test/expected.txt
```
