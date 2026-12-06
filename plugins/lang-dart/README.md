# Dart (lang-dart)

Dart SDK (stable) with pub (package cache in /cache/pub).
TIOBE rank (Dec 2026): 18.


## Versions

- `3`: Dart 3 (stable) (default)

## Tools

dart (SDK with pub, analyzer, formatter)

## Licenses

- Dart SDK: BSD-3-Clause

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~980 MB.

## Notes

- Official `dart` image; tag `3` follows the latest stable 3.x. Pub cache in `/cache/pub`.
- `dart run file.dart` runs a single file; `dart compile exe` produces native binaries.

## Smoke test

`dart run test/hello.dart` must print the content of `test/expected.txt`.
