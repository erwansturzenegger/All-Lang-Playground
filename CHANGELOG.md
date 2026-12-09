# Changelog

All notable changes are listed here. The detailed release notes (images, dependencies, assets and checksums) are attached to each [GitHub Release](https://github.com/erwansturzenegger/All-Lang-Playground/releases).

## Unreleased

- **IDE shell**: a new workbench with a menu bar (File, Edit, Selection, View, Go, Run, Terminal, Window, Help) built on a single command registry, a command center, a rewritten quick open and command palette (`>` commands, `:` line, recent first), HIG-style context menus, native dialogs, a Settings window (General, Editor, Run, Keyboard with rebindable shortcuts), About and Welcome screens, a notification history, and a refreshed look in light and dark with eight accent colors. Shortcuts and dialog button order adapt to macOS, Windows and Linux; full screen locks the keyboard so `Ctrl/⌘+W`, `N` and `T` reach the IDE.
- **Run configurations in the UI**: a run control in the title bar (configuration picker, run, debug, stop, running time, exit status) and an Edit Configurations window; it replaces the run bar above the editor.
- **Run configurations**: named run configurations stored in `.alllang/run.json` (`GET`/`PUT /_/api/runconfigs`, validated, written atomically, git-friendly JSON).
- **Environment variables** for runs and debug sessions (`env` in `POST /_/api/sessions` and `POST /_/api/debug`), kept when a session restarts.
- **Editor**: clearer caret (thicker, smooth movement and blink), visible current line and selection (the selection now shows on the current line), refreshed dark and light palettes, larger editor font, thin scrollbars.
- **Editor context menu**: undo/redo, clipboard, find, go to line, comments, and Selection, Line, Transform (case, sort, dedupe, trim), Folding and View (word wrap, zoom) submenus; run, debug, breakpoint, format. Context menus support submenus everywhere.
- **Language-aware completion**: keywords, built-ins and snippets for about 30 languages, merged with the words of the file.
- Shortcuts: `Alt+PageDown`/`Alt+PageUp` switch tabs and `F1` opens the command palette (browsers keep `Ctrl+Tab` and, in Firefox, `Ctrl+Shift+P`); `Ctrl+Shift+S` saves all; shortcuts use physical keys, so ``Ctrl+` `` works on AZERTY and `Alt+W` on macOS.

- **Debugger for Node.js and TypeScript** (Node.js plugin 1.2.0, vscode-js-debug): breakpoints, stepping, variables you can change while paused, with source maps for `.ts` files run by tsx. Runtime frames fold in the call stack.
- **Debugger** (`F5`): breakpoints with conditions, hit counts and logpoints, stepping, variables you can change while paused, watch expressions, call stack, exception breakpoints, debug console and values on hover. Python first (debugpy); other languages declare it with the new optional manifest field `debug` (Debug Adapter Protocol relayed by the core).
- The Search, Processes and Ports panels and the terminal styles now load on demand, keeping the initial bundle small.
- Explorer: natural sort (`#2` before `#10`), multi-selection, cut/copy/paste/duplicate, multi-item drag and drop and download, a full context menu with shortcuts, collapse all, and automatic refresh when files change on disk (open files reload unless they have unsaved edits).
- **Format** (`Shift+Alt+F`) for files and folders, with the formatter declared by each language plugin (new optional manifest field `format`): Go, Rust, Python (Ruff), Node.js (Prettier), Deno, C/C++, Dart, Swift and C#.

- The registry index signature is verified by default: release builds of the core embed the registry public key (`PG_REGISTRY_PUBKEY` overrides it, `none` disables the check). Releases fail without a signing key.
- The core image now reports its release version.
- Removed the R and Julia plugins.
- CI runs only the jobs affected by a change.

## 1.0.0

- Plugin system: core only by default, first-run wizard, Extensions panel, static registry on GitHub Pages (sha256, optional ed25519 signature, custom or offline registry).
- 27 language plugins (TIOBE top 30 plus Prolog) with pre-built multi-arch images on GHCR, pulled by digest, local build as fallback.
- Language version manager: release lines, `.alllang.json`, detected version files, run bar picker, per-version sub-rows in the Languages panel.
- Terminals: terminal here for every language, reattach after reload, search, rename, copy/paste, `file:line` links.
- Release pipeline: signed, attested and scanned images with SPDX SBOMs. See [`docs/RELEASING.md`](docs/RELEASING.md).

Full notes: https://github.com/erwansturzenegger/All-Lang-Playground/releases/tag/v1.0.0
