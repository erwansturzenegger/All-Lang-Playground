# Ada (lang-ada)

Ada with GNAT and gprbuild; single files run through adarun.
TIOBE rank (Dec 2026): 24.


## Versions

- `14`: GNAT 14 (Debian 13) (default)
- `12`: GNAT 12 (Debian 12)

## Tools

gnatmake, gcc-ada, gprbuild, helper `adarun`

## Licenses

- GNAT (GCC): GPL-3.0-or-later WITH GCC-exception-3.1
- GPRbuild: GPL-3.0-or-later WITH GCC-exception-3.1

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~565 MB.

## Notes

- `adarun main.adb` builds the main unit and runs it. Use `gprbuild -P project.gpr` for projects.
- Alire is not bundled (optional, later). Version 14 comes from Debian 13, version 12 from Debian 12.

## Smoke test

`adarun test/hello.adb` must print the content of `test/expected.txt`.
