# Ruby plugin (`lang-ruby`)

Ruby with Bundler.

- Image: `alllang-ruby:<version>`, one image per release line: `4.0`, `3.4`, `3.3` (default `4.0`).
- Default image size: 489 MB (uncompressed, 4.0).
- Memory limit: 384 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): not ranked in the top 30.

## Tools and licenses

- Ruby - Ruby OR BSD-2-Clause
- Bundler - MIT
- gcc/make (native gems) - GPL-3.0-or-later

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Image tag `ruby:<line>-slim-trixie` plus gcc/make/libc headers so native gems compile. Gems install to `/cache/gem`.

## Build and test locally

```sh
make plugin P=ruby V=4.0        # builds alllang-ruby:4.0
make plugin-test P=ruby V=4.0   # builds, runs `ruby test/hello.rb` and compares with test/expected.txt
```
