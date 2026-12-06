# Fortran (lang-fortran)

Fortran with GNU gfortran; single files run through frun.
TIOBE rank (Dec 2026): 17.


## Versions

- `14`: gfortran 14 (Debian 13) (default)
- `12`: gfortran 12 (Debian 12)

## Tools

gfortran, make, helper `frun`

## Licenses

- GNU Fortran (GCC): GPL-3.0-or-later WITH GCC-exception-3.1
- GNU Make: GPL-3.0-or-later

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~440 MB.

## Notes

- `frun file.f90` compiles and runs a single file.
- fpm (Fortran Package Manager) is not bundled: upstream only ships x86-64 binaries.
- Version 14 comes from Debian 13, version 12 from Debian 12.

## Smoke test

`frun test/hello.f90` must print the content of `test/expected.txt`.
