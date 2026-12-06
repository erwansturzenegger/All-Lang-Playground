# COBOL (lang-cobol)

COBOL with GnuCOBOL; run through cobrun (fixed or free format).
TIOBE rank (Dec 2026): 30.


## Versions

- `3.2`: GnuCOBOL 3.2 (Debian 13) (default)

## Tools

cobc, libcob (GnuCOBOL), helper `cobrun`

## Licenses

- GnuCOBOL compiler (cobc): GPL-3.0-or-later
- GnuCOBOL runtime (libcob): LGPL-3.0-or-later

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~410 MB.

## Notes

- `cobrun file.cob` compiles an executable and runs it. Fixed format by default; free format when a division starts in column 1 or `COBOL_FORMAT=free`.

## Smoke test

`cobrun test/hello.cob` must print the content of `test/expected.txt`.
