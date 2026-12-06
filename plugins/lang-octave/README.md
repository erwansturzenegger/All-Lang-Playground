# MATLAB (GNU Octave) (lang-octave)

MATLAB-compatible scripting with GNU Octave (.m files).
TIOBE rank (Dec 2026): 14.


## Versions

- `9`: GNU Octave 9 (Debian 13) (default)
- `7`: GNU Octave 7 (Debian 12)

## Tools

octave-cli (GNU Octave from Debian)

## Licenses

- GNU Octave: GPL-3.0-or-later

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~645 MB.

## Notes

- TIOBE rank 14 is MATLAB. GNU Octave runs most MATLAB scripts; toolboxes are not available.
- Version 9 comes from Debian 13, version 7 from Debian 12 (Debian does not publish floating release-line images; the upstream `gnuoctave/octave` images are amd64 only).
- Extra packages: Debian `octave-*` packages (`apt` is not available to the runtime user in a sidecar; build a derived image) or `pkg install` after adding a compiler.
- The `.m` extension is also used by Objective-C (`lang-objc`).

## Smoke test

`octave-cli -q test/hello.m` must print the content of `test/expected.txt`.
