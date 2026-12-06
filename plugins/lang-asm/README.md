# Assembly (lang-asm)

Assembly with GNU as (x86-64 and AArch64) and NASM (x86-64 only), via asmrun.
TIOBE rank (Dec 2026): 19.


## Versions

- `latest`: binutils + NASM (Debian 13) (default)

## Tools

GNU as, ld, gcc, NASM, gdb, helper `asmrun`

## Licenses

- GNU binutils (as, ld): GPL-3.0-or-later
- GCC: GPL-3.0-or-later WITH GCC-exception-3.1
- NASM: BSD-2-Clause

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~455 MB.

## Notes

- `asmrun file.s|file.S` assembles with GNU as through `gcc -nostdlib -static` and runs it (a `.S` file is preprocessed, so one file can carry per-architecture `#if defined(__x86_64__)` / `__aarch64__` blocks, as `test/hello.S` does).
- `asmrun file.asm` uses NASM and is x86-64 Linux only; on arm64 it exits with an explanatory message.
- File extensions are matched case-insensitively (`.S` is handled like `.s`).
- The architecture is the one of the container: x86-64 code on amd64 hosts, AArch64 code on arm64 hosts. No emulation.

## Smoke test

`asmrun test/hello.S` must print the content of `test/expected.txt`.
