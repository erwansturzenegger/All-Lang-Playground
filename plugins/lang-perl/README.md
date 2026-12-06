# Perl (lang-perl)

Perl with cpanm and local::lib (modules cached in /cache/perl).
TIOBE rank (Dec 2026): 15.


## Versions

- `5.42`: Perl 5.42 (default)
- `5.40`: Perl 5.40

## Tools

perl, cpanm, local::lib, gcc/make for XS modules

## Licenses

- Perl: Artistic-1.0-Perl OR GPL-1.0-or-later
- App::cpanminus: Artistic-1.0-Perl OR GPL-1.0-or-later
- local::lib: Artistic-1.0-Perl OR GPL-1.0-or-later

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~475 MB.

## Notes

- Modules install into `/cache/perl` (`cpanm Some::Module`), already on `PERL5LIB` and `PATH`.
- The `.pl` extension is also used by Prolog (`lang-prolog`).

## Smoke test

`perl test/hello.pl` must print the content of `test/expected.txt`.
