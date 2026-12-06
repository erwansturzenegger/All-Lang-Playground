# PHP plugin (`lang-php`)

PHP CLI with Composer.

- Image: `alllang-php:<version>`, one image per release line: `8.5`, `8.4`, `8.3` (default `8.5`).
- Default image size: 608 MB (uncompressed, 8.5).
- Memory limit: 256 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 10.

## Tools and licenses

- PHP - PHP-3.01
- Composer - MIT

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Image tag `php:<line>-cli-trixie` plus Composer 2 (copied from `composer:2`). Composer home and cache are in `/cache/composer`.

## Build and test locally

```sh
make plugin P=php V=8.5        # builds alllang-php:8.5
make plugin-test P=php V=8.5   # builds, runs `php test/hello.php` and compares with test/expected.txt
```
