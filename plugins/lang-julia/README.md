# Julia (lang-julia)

Julia with Pkg (depot in /cache/julia).
TIOBE rank (Dec 2026): 26.


## Versions

- `1.12`: Julia 1.12 (default)
- `1.11`: Julia 1.11

## Tools

julia, Pkg

## Licenses

- Julia: MIT

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~1.3 GB.

## Notes

- Official `julia` image. Depot (packages, precompiled caches) in `/cache/julia`.
- First use of a package triggers precompilation; keep the depot cache volume.

## Smoke test

`julia test/hello.jl` must print the content of `test/expected.txt`.
