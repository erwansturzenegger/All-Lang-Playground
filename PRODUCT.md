# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primarily a developer who self-hosts allLang Playground (Docker) and opens it in a browser tab, often full screen on a large monitor, to write and run code in any language without installing toolchains. Secondary: someone discovering the tool (a student in a workshop, a teammate on a shared instance) who must understand it without reading docs. Both run, debug and iterate on single files and small projects across many languages.

## Product Purpose

A complete IDE in a browser tab: editor, explorer, terminals, run and debug, languages as installable plugins. Success means that in full screen the user forgets it is a web page: every command is in the menu bar with its shortcut, run configurations, context menus and dialogs behave like a desktop IDE.

## Positioning

The IDE itself is almost free: the core container is a single Go binary targeting about 10 MB of RAM, and the UI is a light static bundle. Only the per-language execution containers use RAM, CPU or GPU, and only while they run. Any language is one plugin install away.

## Operating Context

Long coding sessions, keyboard first, in any desktop browser on macOS, Windows or Linux. Shortcuts and labels must speak the visitor's OS (⌘ on macOS, Ctrl elsewhere). Browsers reserve some shortcuts in a normal tab (Ctrl/⌘+W, N, T); full screen with the Keyboard Lock API can release them.

## Capabilities and Constraints

- Explorer, multi-tab CodeMirror editor, search, formatting, xterm.js terminals per language, run and debug (DAP, Python and Node/TypeScript today), language and plugin manager, processes, ports, web preview.
- Run configurations: named, editable, persisted in the workspace; per-file language and version detection stays as the zero-config default.
- Frontend: TypeScript + esbuild. A framework is allowed if it pays for itself, but the promise of an ultra-light web IDE and backend stands. CI enforces an initial-bundle budget (500 KiB).
- English and French, complete in both.

## Brand Commitments

- Name: allLang Playground.
- Interface follows Apple's Human Interface Guidelines as principles (clarity, deference, consistency, menu-bar completeness), without copying macOS's look and without favoring Mac users; controls and shortcuts adapt to the detected OS.
- Never attribute work to an AI in commits, pull requests or anything published on GitHub.

## Evidence on Hand

- README screenshots: `docs/screenshot-run.png`, `docs/screenshot-langs.png`.
- No testimonials, user counts or benchmarks beyond the documented RAM target; none may be invented.

## Product Principles

1. Lightness is a feature: every KB and MB is justified.
2. Keyboard first, and every command discoverable from the menu bar.
3. Zero-config by default, configurable when needed (detection first, run configurations second).
4. Speak the user's platform: shortcuts, labels and button order adapt to their OS.
5. Code is the brightest thing on screen; chrome defers.

## Accessibility & Inclusion

Full keyboard operation of menus, dialogs and panels; visible focus; WCAG AA contrast in light and dark; reduced motion and reduced transparency respected.
