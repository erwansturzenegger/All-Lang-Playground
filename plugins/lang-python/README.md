# Python plugin (`lang-python`)

Python with uv and pip (PEP 723 for inline dependencies).

- Image: `alllang-python:<version>`, one image per release line: `3.15`, `3.14`, `3.13`, `3.12` (default `3.14`).
- Default image size: 284 MB (uncompressed, 3.14).
- Memory limit: 512 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 1.

## Tools and licenses

- CPython - PSF-2.0
- pip - MIT
- uv - MIT OR Apache-2.0
- Ruff - MIT
- debugpy - MIT (the debugger behind **Debug**, `F5`)

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

`uv` uses the interpreter of the image (`UV_PYTHON_DOWNLOADS=never`), so `uv run file.py` honours PEP 723 inline dependencies without downloading another Python. Packages are cached in `/cache/uv` and `/cache/pip`.

## Build and test locally

```sh
make plugin P=python V=3.14        # builds alllang-python:3.14
make plugin-test P=python V=3.14   # builds, runs `uv run test/hello.py` and compares with test/expected.txt
```
