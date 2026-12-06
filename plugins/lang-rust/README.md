# Rust plugin (`lang-rust`)

rustc and cargo (rustup channels), shared target dir in /cache.

- Image: `alllang-rust:<version>`, one image per release line: `stable`, `beta`, `nightly` (default `stable`).
- Default image size: 942 MB (uncompressed, stable).
- Memory limit: 1536 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 9.

## Tools and licenses

- Rust (rustc, cargo, rustup) - MIT OR Apache-2.0

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

`stable` comes from `rust:1-slim-trixie`; `beta` and `nightly` are installed with rustup (minimal profile) on top and replace the stable toolchain. Because rustup channels move daily, `beta`/`nightly` are only rebuilt when the base image changes or the plugin version is bumped. `cargo` writes its registry to `/cache/cargo` and build output to `/cache/cargo-target`.

## Build and test locally

```sh
make plugin P=rust V=stable        # builds alllang-rust:stable
make plugin-test P=rust V=stable   # builds, runs `rustc --edition 2024 test/hello.rs -o /tmp/hello && /tmp/hello` and compares with test/expected.txt
```
