# Prolog (lang-prolog)

SWI-Prolog with packs (cache in /cache/swipl); REPL via the terminal, files run with plrun.

## Versions

- `11`: SWI-Prolog 11 (stable) (default)
- `10`: SWI-Prolog 10.0 (final release)

## Tools

swipl (SWI-Prolog with the full standard library), helper `plrun`

## Licenses

- SWI-Prolog: BSD-2-Clause

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~415 MB.

## Notes

- Featured logic-programming plugin (not ranked by TIOBE this year).
- `plrun file.pl` consults the file and exits: a file with `:- initialization(main).` runs itself, otherwise `main/0` is called when defined. For the REPL, open the terminal and run `swipl file.pl`.
- Packs install into `/cache/swipl/swi-prolog/pack` (`swipl -g "pack_install(name)" -t halt`).
- Upstream publishes only the moving tags `stable` (11.x) and `latest` (development). Version `11` follows `stable`; version `10` is pinned to the final 10.0.2 release.
- Scryer Prolog / Trealla Prolog are not bundled yet (no multi-arch binaries to verify); candidates for a later version.
- The `.pl` extension is also used by Perl (`lang-perl`): only Perl has a `fileRun` for `.pl` (the validator forbids duplicates); Prolog runs `.pro`/`.prolog` from the Run button and `.pl` via `plrun file.pl` in the terminal.

## Smoke test

`plrun test/hello.pl` must print the content of `test/expected.txt`.
