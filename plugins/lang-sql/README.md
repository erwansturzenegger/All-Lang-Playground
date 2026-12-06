# SQL (lang-sql)

SQL with SQLite 3 (default) and DuckDB; pick the engine with a first-line '-- engine: duckdb' comment.
TIOBE rank (Dec 2026): 8.


## Versions

- `latest`: SQLite 3 + DuckDB (latest) (default)

## Tools

sqlite3 shell, duckdb CLI, helper `sqlrun`

## Licenses

- SQLite: blessing (public domain)
- DuckDB: MIT

Plugin files: MIT.

## Image size

Default version, local arm64 build: ~295 MB.

## Notes

- `sqlrun file.sql` runs the file on an in-memory SQLite database. Start the file with `-- engine: duckdb` to use DuckDB instead.
- DuckDB is the latest upstream release at build time (the manifest has a single `latest` version).
- The PostgreSQL client (`psql`) is not included to stay light; PL/SQL is proprietary and out of scope (see `../EXCLUDED.md`).

## Smoke test

`sqlrun test/hello.sql` must print the content of `test/expected.txt`.
