# Object Pascal (Free Pascal) (lang-pascal)

Delphi-compatible Object Pascal with Free Pascal; single files run through pasrun.
TIOBE rank (Dec 2026): 20.


## Versions

- `3.2`: Free Pascal 3.2 (Debian 13) (default)

## Tools

fpc (compiler, RTL, FCL units), helper `pasrun`

## Licenses

- Free Pascal compiler: GPL-2.0-or-later
- Free Pascal RTL and packages: LGPL-2.0-or-later WITH FPC-modified-LGPL-exception

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~375 MB.

## Notes

- `pasrun file.pas` compiles and runs a single file; `.dpr` is compiled in Delphi mode (`-Mdelphi`).
- TIOBE rank 20 is Delphi/Object Pascal; Free Pascal is the free, largely Delphi-compatible implementation (no VCL).
- Lazarus (IDE/LCL) is not included.

## Smoke test

`pasrun test/hello.pas` must print the content of `test/expected.txt`.
