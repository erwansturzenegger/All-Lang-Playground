# Swift (lang-swift)

Swift 6 toolchain (script mode, SwiftPM).
TIOBE rank (Dec 2026): 16.


## Versions

- `6.2`: Swift 6.2 (default)
- `6.1`: Swift 6.1

## Tools

swift, swiftc, SwiftPM, LLDB

## Licenses

- Swift: Apache-2.0 WITH LLVM-exception

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~3.8 GB (about 1 GB compressed).

## Notes

- Official `swift` image (full toolchain; the `-slim` variant has no compiler). `swift file.swift` runs a script.
- This is the heaviest plugin; install it only if needed.
- amd64 and arm64 verified.

## Smoke test

`swift test/hello.swift` must print the content of `test/expected.txt`.
