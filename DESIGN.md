---
name: allLang Playground
description: A complete, deferent desktop IDE workbench in a browser tab, where code is the brightest thing on screen.
colors:
  accent: "#4c8dff"
  accent-light: "#1f6feb"
  on-accent: "#fff"
  bg-chrome: "#26272b"
  bg-side: "#212226"
  bg-editor: "#1b1c1f"
  bg-raised: "#2c2d32"
  bg-inset: "#17181a"
  bg-field: "#1a1b1e"
  label: "#e8e9ec"
  label-2: "#a3a6ad"
  label-3: "#8b8e96"
  label-4: "#5d6068"
  sep: "rgba(255,255,255,.075)"
  sep-strong: "rgba(255,255,255,.13)"
  fill-hover: "rgba(255,255,255,.055)"
  fill-press: "rgba(255,255,255,.1)"
  fill-ctl: "rgba(255,255,255,.075)"
  material: "rgba(40,41,46,.82)"
  scrim: "rgba(0,0,0,.42)"
  ok: "#3cc075"
  warn: "#f2a33a"
  danger: "#f2585d"
  info: "#58a6ff"
  bg-chrome-light: "#e9eaed"
  bg-side-light: "#f3f4f6"
  bg-editor-light: "#fff"
  bg-inset-light: "#f7f7f8"
  label-light: "#1c1d21"
  label-2-light: "#565b64"
  label-3-light: "#6c717b"
  label-4-light: "#a5a9b1"
  sep-light: "rgba(0,0,0,.085)"
  sep-strong-light: "rgba(0,0,0,.15)"
  material-light: "rgba(250,250,251,.84)"
  ok-light: "#1b8a4c"
  warn-light: "#a85d00"
  danger-light: "#cf3338"
  info-light: "#0f62d6"
  term-bg: "#17181a"
  term-bg-light: "#fbfbfc"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.25
  input-lg:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "\"tnum\""
  control:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
  group-heading:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI Variable Text\", \"Segoe UI\", system-ui, Ubuntu, Cantarell, \"Noto Sans\", sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.02em"
  code:
    fontFamily: "\"JetBrains Mono\", \"SF Mono\", \"Cascadia Code\", \"Fira Code\", ui-monospace, Menlo, Consolas, monospace"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  item: "5px"
  ctl: "6px"
  capsule: "7px"
  menu: "8px"
  pill: "9px"
  dlg: "12px"
spacing:
  xxs: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  2xl: "20px"
  3xl: "32px"
components:
  button:
    backgroundColor: "{colors.fill-ctl}"
    textColor: "{colors.label}"
    typography: "{typography.control}"
    rounded: "{rounded.ctl}"
    padding: "0 12px"
    height: "28px"
  button-hover:
    backgroundColor: "{colors.fill-press}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.control}"
    rounded: "{rounded.ctl}"
    padding: "0 12px"
    height: "28px"
  button-destructive:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.ctl}"
    padding: "0 12px"
    height: "28px"
  button-quiet:
    textColor: "{colors.label-2}"
    rounded: "{rounded.ctl}"
    padding: "0 12px"
    height: "28px"
  button-quiet-hover:
    backgroundColor: "{colors.fill-hover}"
    textColor: "{colors.label}"
  button-sm:
    typography: "{typography.label}"
    rounded: "{rounded.ctl}"
    padding: "0 9px"
    height: "24px"
  icon-button:
    textColor: "{colors.label-2}"
    rounded: "{rounded.ctl}"
    size: "28px"
  icon-button-hover:
    backgroundColor: "{colors.fill-hover}"
    textColor: "{colors.label}"
  input:
    backgroundColor: "{colors.bg-field}"
    textColor: "{colors.label}"
    typography: "{typography.body}"
    rounded: "{rounded.ctl}"
    padding: "0 9px"
    height: "28px"
  segmented:
    backgroundColor: "{colors.fill-ctl}"
    rounded: "{rounded.capsule}"
    padding: "2px"
  segmented-selected:
    backgroundColor: "{colors.bg-raised}"
    textColor: "{colors.label}"
    rounded: "{rounded.item}"
  menu:
    backgroundColor: "{colors.material}"
    rounded: "{rounded.menu}"
    padding: "5px"
  menu-item:
    textColor: "{colors.label}"
    typography: "{typography.body}"
    rounded: "{rounded.item}"
    padding: "0 8px"
    height: "24px"
  menu-item-focus:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  dialog:
    backgroundColor: "{colors.bg-raised}"
    textColor: "{colors.label}"
    rounded: "{rounded.dlg}"
  run-capsule:
    backgroundColor: "{colors.fill-ctl}"
    textColor: "{colors.label-2}"
    rounded: "{rounded.capsule}"
    height: "26px"
  palette-row-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.item}"
    height: "28px"
  badge:
    backgroundColor: "{colors.fill-ctl}"
    textColor: "{colors.label-2}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "0 7px"
    height: "18px"
  status-item:
    textColor: "{colors.label-2}"
    typography: "{typography.label}"
    rounded: "{rounded.item}"
    padding: "0 7px"
    height: "20px"
  editor-tab-active:
    backgroundColor: "{colors.bg-editor}"
    textColor: "{colors.label}"
    height: "36px"
---

# Design System: allLang Playground

## Overview

**Creative North Star: "The Deferent Workbench"**

The browser disappears. In full screen, allLang Playground reads as a calm desktop IDE: a real menu bar, a centered command field, a run capsule, a rail, a sidebar, the editor, a bottom panel and a thin status bar. Every surface is graphite or paper-grey chrome that steps back so the code, rendered in a brighter surface and a saturated syntax palette, is the brightest thing on screen. The system follows desktop interface principles (clarity, deference, consistency, menu-bar completeness) without imitating any one operating system's look.

Density is desktop density: a 13 px base, 28 px controls, 24 px rows and menu items, hairline separators instead of borders and boxes. Color is almost entirely neutral. One accent, chosen by the person from an eight-swatch set, marks focus, selection and the current item; green, orange and red appear only to report state (running, succeeded, paused, failed, warnings). Translucent material is reserved for floating layers, and everything turns opaque when the person asks for reduced transparency.

The interface speaks the visitor's platform. Shortcut labels, the primary modifier, dialog button order, the presence of an application menu and menu mnemonics all adapt to the detected OS (macOS, Windows or Linux), while the visuals stay the same everywhere.

**Key Characteristics:**
- Layered graphite neutrals: in dark, chrome is lightest, sidebar a step down, editor darkest; in light, the editor is white and the chrome steps darker.
- One user-chosen accent; semantic colors for run state only.
- System UI faces at 13 px; monospace only for code, paths and data.
- Hairlines (0.5 to 1 px) separate regions; no card boxes.
- Translucent material only on menus, popovers, the palette and floating panels.
- Motion only for state: 80 ms, 120 ms, 180 ms on one easing curve.
- Platform-adaptive labels and ordering, platform-neutral visuals.

## Colors

A graphite-and-paper neutral ladder with one interchangeable accent and a strict semantic trio for run state.

### Primary
- **Workbench Blue** (`accent`, dark; `accent-light`, light): the default accent. Focus rings (3 px at 45 % mix), the selected row in menus, palette and lists, the active tab's 2 px top stripe when its group has focus, switch and checkbox fills, links, the app mark, the unread dot on the notification bell. The person can swap it for purple, pink, red, orange, yellow, green or graphite via `[data-accent]`; each swatch has a separate light-appearance value tuned for 4.5:1 on white, and yellow, green and graphite flip `on-accent` to a dark ink in dark appearance.
- **Accent Ink** (`on-accent`): text and icons on an accent fill.
- Derived from the accent through `color-mix` and never hand-picked: `accent-soft` (22 %, active rail item, selected tree row with focus, settings tab), `accent-fill` (30 %), `sel` (32 %, text selection), `line-hl` and `line-bd` (6 % and 14 %, focused editor's current line), `bracket` (20 %), the caret and its glow.

### Tertiary
- **Run Green** (`ok`): running, succeeded, ready-to-run play glyph, healthy gauges, search match highlight (18 % mix with a 55 % outline).
- **Paused Amber** (`warn`): paused debugger, execution line (22 % mix), logpoints, mid gauges, warning status items.
- **Failure Red** (`danger`): failed run and its exit code, Stop, breakpoints, destructive buttons and menu items, field errors.
- **Notice Blue** (`info`): the icon of informational toasts only.

### Neutral
- **Chrome Graphite** (`bg-chrome` / `bg-chrome-light`): title bar, activity rail, status bar, page background.
- **Sidebar Graphite** (`bg-side` / `bg-side-light`): sidebar, tab strip, bottom panel header, master list in master-detail windows.
- **Editor Ink** (`bg-editor` / `bg-editor-light`): editor, breadcrumbs, the active tab, the welcome page.
- **Raised Graphite** (`bg-raised`): dialogs, selected segment, opaque fallback for material.
- **Inset and Field** (`bg-inset`, `bg-field`): sunken areas and text fields.
- **Label ladder** (`label`, `label-2`, `label-3`, `label-4`): primary text; secondary text and resting icons; tertiary hints, shortcuts and placeholders; disabled and empty glyphs.
- **Hairlines** (`sep`, `sep-strong`): region dividers; control outlines and field strokes.
- **Fills** (`fill-hover`, `fill-press`, `fill-sel`, `fill-ctl`): translucent white (dark) or black (light) washes for hover, press, unfocused selection and resting control backgrounds, so they read correctly on any of the three surfaces.
- **Material** (`material` / `material-light`): 82 to 84 % translucent backing for floating layers, with `blur(24px) saturate(1.6)`.
- **Scrim** (`scrim`): dialog backdrop.
- **Terminal Ink** (`term-bg` / `term-bg-light`): terminals and the bottom panel body, with its own 9-color ANSI set aligned to the syntax palette.

### Named Rules
**The Semantic Trio Rule.** Green, amber and red mean run or health state and nothing else. Decoration, emphasis and branding use the accent or neutrals.

**The Token-Only Rule.** Components never use raw colors; they reference the semantic tokens, so both appearances and all eight accents work without per-component overrides. The only literal exceptions in the build are white on destructive fills and the white web-preview frame.

**The Accent Is a Choice Rule.** Nothing may depend on the accent being blue. Every accent-tinted state is derived from `var(--accent)` by `color-mix`, and text on an accent fill always uses `on-accent`.

## Typography

**Display Font:** none; the system has no display face.
**Body Font:** the platform UI face (-apple-system / Segoe UI Variable Text / system-ui, with Ubuntu, Cantarell and Noto Sans fallbacks).
**Label/Mono Font:** JetBrains Mono (with SF Mono, Cascadia Code, Fira Code, ui-monospace fallbacks).

**Character:** native UI type at desktop size, so the workbench reads like software rather than a web page; a code face reserved for what is literally code.

### Hierarchy
- **Headline** (600, 20 px, 1.25): the welcome page title only.
- **Input Large** (400, 15 px): the command palette's query field.
- **Title** (600, 13 px, 1.35): dialog and window titles, empty-state titles. Titles are bold at body size, never large.
- **Body** (400, 13 px, 1.4, tabular figures): all interface text, menu items, tree rows.
- **Control** (500, 13 px): button labels, menu bar titles, segmented options.
- **Label** (400, 12 px): status bar, breadcrumbs, hints, helper text, small controls.
- **Group Heading** (600, 12 px, `label-3`, sentence case): group titles in the welcome page, settings sections and the run configurations list.
- **Caption** (500, 11 px, +0.02em): shortcut chips, badges, settings tab labels.
- **Code** (400, 14 px, 1.6, contextual ligatures): the editor. Search results, paths and data use mono at 12 px.

### Named Rules
**The Mono Means Code Rule.** Monospace is used for code, file paths, line numbers, URLs and machine data; never for interface labels.

**The Bold-Not-Big Rule.** Hierarchy inside the workbench comes from weight and the label ladder, not from size. Only the welcome headline exceeds 15 px.

## Layout

A fixed desktop shell on a CSS grid: a title bar (38 px) across the top; below it an activity rail (44 px), a resizable sidebar (260 px default, closable), a zero-width sash and the main column; a status bar (24 px, hideable) across the bottom. The main column stacks the tab strip (36 px), breadcrumbs (26 px), the editor and a resizable, collapsible, maximizable bottom panel (280 px default) whose header is 34 px.

The title bar puts the app mark and menu bar on the left, a centered command field (max 440 px, 28 px tall, opens the palette) in the middle, and the run capsule on the right.

Rows are 24 px (tree, search results, menu items, section headers), list and palette rows 28 px. Spacing steps are 2, 4, 6, 8, 12, 16, 20 and 32 px; gaps inside toolbars are 2 px, inside rows 5 to 8 px. Dialog content pads 20 px; forms in windows use a right-aligned label column (140 to 180 px) and a control column.

Below 760 px the sidebar becomes a fixed overlay beside the rail with a popover shadow, the sash disappears and the status bar drops language, encoding and line-ending items; below 560 px the command field drops its shortcut hint. Sashes reveal a 6 px accent hit-area on hover after a 200 ms delay.

## Elevation & Depth

The docked workbench is flat: depth comes from the three-step tonal ladder (chrome, sidebar, editor) and hairlines. Shadows exist only on layers that float above it, and those layers also get the translucent material.

### Shadow Vocabulary
- **Popover** (`--shadow-pop`, a 0.5 px contact ring plus `0 10px 28px` and `0 2px 6px` ambient shadows): menus, context menus, popovers, the overlay sidebar on narrow screens.
- **Dialog** (`--shadow-dlg`, a 0.5 px contact ring plus `0 24px 64px` and `0 4px 14px`): dialogs, windows and the command palette.
- **Control hairline** (`inset 0 0 0 .5px var(--sep-strong)`): the resting edge of buttons, the run capsule and segmented controls; fields use a 1 px inset stroke.
- **Focus ring** (`0 0 0 3px` accent at 45 %): every focusable control; fields combine it with a 1 px accent stroke.

### Named Rules
**The Flat Dock Rule.** Anything docked into the shell (rail, sidebar, tabs, panels, status bar) has no shadow; only floating layers cast one.

**The Material Is for Floating Rule.** Backdrop blur appears only on menus, popovers, the palette and floating panels, and becomes opaque `bg-raised` under `prefers-reduced-transparency`.

## Shapes

Gently rounded, size-proportional corners: 5 px for items inside lists and menus, 6 px for controls and fields, 7 px for grouped controls (segmented, run capsule), 8 px for menus, popovers and rail buttons, 12 px for dialogs and the palette; badges and switches are fully rounded. Tabs, bars and panels are square and meet edge to edge. Icons are drawn SVG on a 24-unit grid with a 1.8 stroke, round caps and joins, inheriting `currentColor`; only play, stop and pause are filled.

## Components

### Buttons
Native-feeling desktop push buttons: compact, quiet at rest, clear when primary.
- **Shape:** gently rounded (6 px), 28 px tall, 12 px side padding; small variant 24 px with 12 px text.
- **Default:** translucent control fill with a 0.5 px hairline edge, `label` text at weight 500.
- **Primary:** accent fill, `on-accent` text, a faint top highlight; one per dialog, the default action.
- **Destructive:** danger fill, white text, replaces the primary when the default action destroys data.
- **Quiet:** no fill, `label-2` text; a hover wash reveals it.
- **Hover / Focus / Active:** hover swaps the fill (`fill-press`) or brightens filled buttons (`brightness(1.08)`); press darkens (`0.92`); focus shows the 3 px accent ring; disabled is 40 % opacity. Transitions are 80 ms.
- **Icon button:** 28 px (or 24 px) square, no fill, `label-2` icon; hover wash, pressed or expanded state keeps `fill-press`.

### Inputs / Fields
- **Style:** `bg-field` with a 1 px inset `sep-strong` stroke, 6 px radius, 28 px tall, 9 px padding; selects carry a drawn chevron.
- **Focus:** stroke turns accent plus the 3 px focus ring.
- **Error / Disabled:** `aria-invalid` turns the stroke danger; the message sits below in 12 px danger text.
- **Switch:** 30 x 18 px track, white 14 px knob, accent when on, knob slides in 120 ms.
- **Segmented control:** recessed 7 px track with 2 px padding; the selected segment is a raised `bg-raised` pill with a soft shadow.

### Navigation
- **Menu bar:** text titles at 13 px weight 500, 24 px tall, 5 px radius; hover wash, open menu `fill-press`. On macOS an application menu leads in bold; elsewhere Settings and Sign Out move into File and About into Help, and holding Alt underlines mnemonics.
- **Activity rail:** 34 px icon buttons with 8 px radius in `label-3`; the active view is accent icon on `accent-soft`.
- **Editor tabs:** 36 px on the sidebar surface; the active tab takes the editor surface and a 2 px top stripe (`label-3`, accent when the editor group has focus); close button appears on hover and on the active tab; a dirty dot replaces it until hover.
- **Breadcrumbs:** 12 px buttons with chevron separators; the last crumb is `label`.
- **Status bar:** flat 20 px items separated by gaps, never pipes; warnings get a 14 % amber wash.

### Menus and Context Menus
Floating material panel, 8 px radius, 5 px padding, at least 220 px wide, popover shadow plus an inset hairline. Items are 24 px, 5 px radius, with a 14 px check or icon column, a label, and a right-aligned shortcut in `label-3`. The focused or open item fills with the accent and switches every glyph to `on-accent`; destructive items are red and fill red. Separators are 1 px `sep` inset 8 px. Opens with a 120 ms fade and 0.98 scale, closes with an 80 ms fade.

### Dialogs
Two forms. **Alerts** are compact (380 or 500 px): a 13 px bold title, a `label-2` message, optional field, and a footer. **Windows** (760 or 960 px) have a 44 px header with title and close button, a body, and a hairline-topped footer. Both are `bg-raised`, 12 px radius, dialog shadow, over a scrim; 180 ms scale-in, 80 ms fade-out. Footer buttons are at least 84 px wide, the default button is last on macOS and Linux and first on Windows, and a leading slot holds secondary actions. Focus starts in the first field, otherwise on the default button.

### Command Palette
A 640 px material sheet, 12 px radius, opening 10 vh from the top. A borderless 40 px query field at 15 px over a hairline, then 28 px rows: icon, title (matched characters bold `label`), description in `label-3`, and shortcut at the right. The selected row is filled with the accent.

### Run Capsule (signature)
The workbench's primary action lives in the title bar as one 26 px, 7 px-radius capsule: a configuration pop-up (state glyph, configuration name, elapsed time or exit code, chevron), a hairline divider, then Run, Debug and Stop as 28 px segments. State is mirrored, not announced: idle shows no glyph and a green play; running shows a steady green state dot with a halo with a live mm:ss timer; succeeded a green check; failed a red cross with "exit N" in red; paused turns the Debug segment amber. Stop is red whenever enabled; Debug hides when the configuration cannot debug. Tooltips append the platform shortcut, and a polite live region reads state changes.

### Badges and State Dots
Badges are 18 px pills with 11 px text on `fill-ctl`, or 16 % washes of ok, warn, danger, or `accent-soft`. State dots are 8 px circles: `label-4` idle, green with a 3 px halo running, green ok, red bad, amber warn.

### Toasts
Bottom-right stack above the status bar, up to 380 px, 10 px radius, a colored state icon (info, ok, danger) beside the message and an optional quiet accent action; 180 ms rise-in, 120 ms fall-out.

## Do's and Don'ts

### Do:
- **Do** build every color from the semantic tokens and every accent tint from `color-mix` on `var(--accent)`, so all eight accents and both appearances hold.
- **Do** keep the tonal ladder: in dark, chrome lightest, sidebar a step down, editor darkest; in light, editor white, sidebar a step down, chrome darkest.
- **Do** size controls at 28 px (24 px small), rows at 24 px, and corners at 5, 6, 7, 8 and 12 px by role.
- **Do** show shortcuts through the platform label function (`⇧⌘P` on macOS, `Ctrl+Shift+P` elsewhere) and order dialog buttons by platform (default last on macOS and Linux, first on Windows).
- **Do** give every new command a menu bar entry with its shortcut.
- **Do** title groups in sentence case with the 12 px semibold `label-3` group heading, as the welcome page, settings and run configurations do.
- **Do** animate only state: 80 ms for hover and dismissal, 120 ms for popovers, 180 ms for dialogs, all on `cubic-bezier(.2,.8,.2,1)`, and collapse to 1 ms under reduced motion.
- **Do** draw new icons as 24-unit SVG paths with a 1.8 stroke, round caps and `currentColor`.

### Don't:
- **Don't** use green, amber or red for anything but run, debug or health state.
- **Don't** put shadows or backdrop blur on docked regions; they belong to floating layers only.
- **Don't** enlarge type for hierarchy inside the workbench; use weight and the label ladder.
- **Don't** set interface labels in monospace.
- **Don't** separate status bar items with pipes or borders; use gaps.
- **Don't** hard-code a modifier symbol or Ctrl in labels; always go through the platform label function.
- **Don't** reintroduce a loose toolbar of selects and inputs above the editor; run controls live in the capsule and the Run menu.
