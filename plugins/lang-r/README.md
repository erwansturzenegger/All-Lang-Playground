# R (lang-r)

R statistical computing with Rscript, renv and pak (package cache in /cache/R).
TIOBE rank (Dec 2026): 7.


## Versions

- `4.5`: R 4.5 (default)
- `4.4`: R 4.4

## Tools

Rscript, R, renv, pak (CRAN binaries from Posit Package Manager)

## Licenses

- R: GPL-2.0-or-later
- rocker/r-ver scripts: GPL-2.0-or-later
- renv: MIT
- pak: GPL-3.0-only

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~980 MB.

## Notes

- Base image: rocker/r-ver (Ubuntu). Packages go to `/cache/R/library`; renv and pak caches in `/cache/R/renv` and `/cache/R/pak`.
- Run a script: `Rscript file.R`. Interactive: `R` in the terminal.

## Smoke test

`Rscript test/hello.R` must print the content of `test/expected.txt`.
