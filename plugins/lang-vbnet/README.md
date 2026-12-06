# Visual Basic .NET (lang-vbnet)

Visual Basic (.NET) on the .NET SDK; single .vb files run through vbrun.
TIOBE rank (Dec 2026): 11.


## Versions

- `10`: VB.NET on .NET 10 (LTS) (default)
- `8`: VB.NET on .NET 8 (LTS)

## Tools

dotnet SDK (Visual Basic compiler), helper `vbrun`

## Licenses

- .NET SDK / Visual Basic compiler: MIT
- Debian base image: various (DFSG-free)

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~975 MB.

## Notes

- `vbrun file.vb` builds the file with a throw-away `.vbproj` (target framework matches the SDK) and runs it. Projects with a `.vbproj` use `dotnet run`.
- NuGet cache in `/cache/nuget`.
- Visual Basic 6 / VBA / VBScript are not covered (see `../EXCLUDED.md`).

## Smoke test

`vbrun test/hello.vb` must print the content of `test/expected.txt`.
