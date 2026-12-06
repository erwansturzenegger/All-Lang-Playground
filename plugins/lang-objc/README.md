# Objective-C (lang-objc)

Objective-C with GCC gobjc and GNUstep Base (Foundation); run through objcrun.
TIOBE rank (Dec 2026): 29.


## Versions

- `14`: gobjc 14 (Debian 13) (default)

## Tools

gcc/g++ with Objective-C and Objective-C++ front ends, GNUstep Base (Foundation), GNUstep Make, helper `objcrun`

## Licenses

- GCC Objective-C (gobjc): GPL-3.0-or-later WITH GCC-exception-3.1
- GNUstep Base: LGPL-2.1-or-later
- GNUstep Make: GPL-3.0-or-later

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~685 MB.

## Notes

- `objcrun file.m` (or `.mm`) compiles against GNUstep Base and runs the program.
- GNU runtime: use `NSAutoreleasePool` (no `@autoreleasepool` or ARC); AppKit/UIKit are not available.
- Extension conflict: `.m` is also MATLAB/Octave (`lang-octave`). Both plugins claim it as an extension, but only `lang-octave` has a `fileRun` for `.m` (the validator forbids duplicates); `lang-objc` runs `.mm` from the Run button and `.m` via `objcrun file.m` in the terminal. The core should pick the language by content (`#import`, `@interface`) when both are installed.

## Smoke test

`objcrun test/hello.m` must print the content of `test/expected.txt`.
