# Languages excluded from the plugin set

Top TIOBE languages (December 2026) that cannot be offered as free, self-hostable Linux sidecars.

| Language | TIOBE | Reason |
|---|---|---|
| Scratch | 12 | Visual block editor that runs in a browser or desktop app; there is no standalone text language or CLI runtime to execute in a container. |
| SAS | 21 | Proprietary commercial runtime; no free redistributable Linux image. |
| Classic Visual Basic (VB6) | 22 | Proprietary Windows-only toolchain and runtime (COM, Win32); not runnable on Linux. VB.NET is covered by `lang-vbnet`. |
| ABAP | 25 | Runs only inside a proprietary SAP application server; no free runtime. |
| VBScript | 27 | Windows Script Host technology, Windows only (and deprecated by Microsoft). |
| PL/SQL | 28 | Oracle proprietary language bound to Oracle Database. Standard SQL is covered by `lang-sql` (SQLite and DuckDB). |
