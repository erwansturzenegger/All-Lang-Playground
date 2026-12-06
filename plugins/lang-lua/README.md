# Lua plugin (`lang-lua`)

Lua (ultra lightweight): 5.4, 5.1 and LuaJIT.

- Image: `alllang-lua:<version>`, one image per release line: `5.4`, `5.1`, `luajit` (default `5.4`).
- Default image size: 218 MB (uncompressed, 5.4).
- Memory limit: 128 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 23.

## Tools and licenses

- Lua - MIT
- LuaJIT - MIT

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Debian packages `lua5.4`, `lua5.1` and `luajit`; the interpreter is always reachable as `lua`.

## Build and test locally

```sh
make plugin P=lua V=5.4        # builds alllang-lua:5.4
make plugin-test P=lua V=5.4   # builds, runs `lua test/hello.lua` and compares with test/expected.txt
```
