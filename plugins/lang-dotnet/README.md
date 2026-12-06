# .NET (C#) plugin (`lang-dotnet`)

.NET SDK (C#); single .cs files run through csrun.

- Image: `alllang-dotnet:<version>`, one image per release line: `11`, `10` (default `10`).
- Default image size: 974 MB (uncompressed, 10).
- Memory limit: 1024 MB by default (adjustable per version in the UI).
- Caches live under `/cache` (shared volume), the working directory is `/workspace`.
- TIOBE rank (December 2026): 5.

## Tools and licenses

- .NET SDK - MIT

The plugin files themselves are MIT licensed. The tools are separate, unmodified programs inside the image.

## Notes

Image tag `mcr.microsoft.com/dotnet/sdk:<line>.0` (the Microsoft Container Registry terms apply). Only the lines still under support are offered (.NET 8 and 9 reached end of support in November 2026). `csrun file.cs` builds a standalone file with top-level statements in a throw-away project under `/tmp/csrun`.

## Build and test locally

```sh
make plugin P=dotnet V=10        # builds alllang-dotnet:10
make plugin-test P=dotnet V=10   # builds, runs `csrun test/hello.cs` and compares with test/expected.txt
```
