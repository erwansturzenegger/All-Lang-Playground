# C / C++ plugin (`lang-cpp`)

GCC (gcc/g++), make, CMake, GDB, clang-format.

- Image: `alllang-cpp:<version>`, one image per release line: `15`, `14`, `13` (default `15`).
- Default image size: 1063 MB (uncompressed, 15).
- Memory limit: 768 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 2.

## Tools and licenses

- GCC - GPL-3.0-or-later WITH GCC-exception-3.1
- GNU make - GPL-3.0-or-later
- GDB - GPL-3.0-or-later
- CMake - BSD-3-Clause
- clang-format - Apache-2.0 WITH LLVM-exception

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

GCC comes from the official `gcc:<major>` image (always the latest release of that major), copied into a Debian 13 slim base together with binutils, make, CMake, GDB and clang-format. Both `gcc` (C) and `g++` (C++, `-std=c++20` by default in the run commands) are available.

## Build and test locally

```sh
make plugin P=cpp V=15        # builds alllang-cpp:15
make plugin-test P=cpp V=15   # builds, runs `g++ -std=c++20 -O2 test/hello.cpp -o /tmp/hello && /tmp/hello` and compares with test/expected.txt
```
