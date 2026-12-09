import { EditorState, Compartment, Text, Prec, type Extension, type StateEffect } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { indentOnInput, bracketMatching, foldGutter, foldKeymap, syntaxHighlighting, HighlightStyle, indentUnit } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { api, ApiError, errText } from './api';
import { t as tr } from './i18n';
import { h, icon, basename, debounce, store, toast, fileBadge } from './util';
import { loadLanguage, langLabel } from './languages';
import { createPreview, type Preview } from './panels/preview';
import { debugExtensions, filePath, syncView, setViewGetter, renameBreakpoints } from './breakpoints';
import { prefs, onPref } from './prefs';
import { runCommand, commandLabel } from './commands';
import { pushRecent } from './recent';

export interface Tab { id: string; kind: 'file' | 'preview'; path: string; title: string; dirty: boolean; state?: EditorState; saved?: Text; preview?: Preview; lang: Compartment; pc?: Compartment }
type Cb = () => void;
const cbs: Record<'tabs' | 'active' | 'cursor' | 'saved', Cb[]> = { tabs: [], active: [], cursor: [], saved: [] };
export const onEditor = (e: keyof typeof cbs, f: Cb) => { cbs[e].push(f); };
const fire = (e: keyof typeof cbs) => cbs[e].forEach((f) => f());

export const tabs: Tab[] = [];
export let active: Tab | null = null;

const hl = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.operatorKeyword, t.controlKeyword], color: 'var(--syn-kw)' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--syn-str)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--syn-num)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--syn-com)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--syn-fn)' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--syn-type)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--syn-prop)' },
  { tag: [t.tagName, t.heading], color: 'var(--syn-tag)', fontWeight: '600' },
  { tag: [t.operator, t.punctuation, t.bracket], color: 'var(--syn-op)' },
  { tag: [t.definition(t.variableName)], color: 'var(--syn-def)' },
  { tag: t.link, color: 'var(--syn-fn)', textDecoration: 'underline' },
  { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.strong, fontWeight: '700' },
  { tag: t.invalid, color: 'var(--danger)' },
]);
// Cursor, selection and current line: see the .cm-* rules of styles/editor.css (they need !important / animations).
const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--label)', backgroundColor: 'var(--bg-editor)' },
  '.cm-content': { caretColor: 'transparent', fontFamily: 'var(--mono)', padding: '6px 0 40vh' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: 'var(--editor-lh, 1.6)', fontSize: 'var(--editor-fs, 14px)' },
  '.cm-gutters': { backgroundColor: 'var(--bg-editor)', color: 'var(--gutter-fg)', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 14px', minWidth: '44px' },
  '.cm-selectionMatch': { backgroundColor: 'var(--match)', borderRadius: '2px' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--bracket)', outline: '1px solid var(--bracket-bd)', borderRadius: '2px', color: 'inherit' },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--danger)' },
  '.cm-tooltip': { backgroundColor: 'var(--bg-raised)', border: 'none', color: 'var(--label)', borderRadius: 'var(--r-menu)', boxShadow: 'var(--shadow-pop)', overflow: 'hidden' },
  '.cm-panels': { backgroundColor: 'var(--bg-side)', color: 'var(--label)', borderColor: 'var(--sep)' },
  '.cm-searchMatch': { backgroundColor: 'var(--match)', outline: '1px solid var(--match-bd)', borderRadius: '2px' }, '.cm-searchMatch-selected': { backgroundColor: 'var(--accent-soft)' },
  '.cm-panel input, .cm-panel button': { font: 'inherit' },
  '.cm-panel.cm-search': { padding: '6px 10px', display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--fill-hover)', border: '1px solid var(--sep-strong)', color: 'var(--label-2)', borderRadius: '4px', padding: '0 6px', margin: '0 2px' },
  '.cm-foldGutter .cm-gutterElement': { color: 'var(--label-3)', opacity: '0', transition: 'opacity .15s', cursor: 'pointer', display: 'grid', placeItems: 'center' },
  '.cm-gutters:hover .cm-foldGutter .cm-gutterElement': { opacity: '1' },
});

// Preferences that live in the editor state, reconfigured for every open file when they change.
const settingsComp = new Compartment();
const settings = (): Extension => [prefs.wordWrap ? EditorView.lineWrapping : [], EditorState.tabSize.of(prefs.tabSize), indentUnit.of(' '.repeat(prefs.tabSize))];

// Completion, search and closing brackets arrive in a separate chunk (see editor-extras.ts). Until then Mod+F and
// Ctrl+Space fetch it on demand and run once it is there.
type Extras = typeof import('./editor-extras');
const lazyComp = new Compartment();
let extras: Extras | null = null; let extrasLoad: Promise<Extras> | null = null;
export function loadExtras(): Promise<Extras> {
  return extrasLoad ??= import('./editor-extras').then((m) => { extras = m; reconfigureAll(lazyComp.reconfigure(m.extras)); return m; }).catch((e) => { extrasLoad = null; throw e; });
}
const later = (f: (m: Extras) => (v: EditorView) => unknown) => (v: EditorView) => { void loadExtras().then((m) => f(m)(v), () => undefined); return true; };
const early = keymap.of([
  { key: 'Mod-f', run: later((m) => m.find), preventDefault: true }, { key: 'Mod-h', run: later((m) => m.replace), preventDefault: true },
  { key: 'Ctrl-Space', run: later((m) => m.startCompletion), preventDefault: true }, { key: 'Mod-d', run: later((m) => m.selectNextOccurrence), preventDefault: true },
  { key: 'Mod-Shift-l', run: later((m) => m.selectSelectionMatches), preventDefault: true },
]);
/** Applies a reconfiguration to the open editor and to the stashed state of every other tab. */
function reconfigureAll(eff: StateEffect<unknown>): void {
  for (const x of tabs) if (x.kind === 'file' && x.state) { if (x === active) view.dispatch({ effects: eff }); else x.state = x.state.update({ effects: eff }).state; }
}

let view: EditorView; let host: HTMLElement; let tabsWrap: HTMLElement; let tabsEl: HTMLElement; let moreBtn: HTMLButtonElement; let crumbs: HTMLElement; let holder: HTMLElement; let empty: HTMLElement;
const sched = debounce(() => { if (prefs.autoSave && active?.dirty) void save(active); }, 1000);

function extensions(lang: Compartment, pc: Compartment, path: string): Extension[] {
  return [
    pc.of(filePath.of(path)), debugExtensions, lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(),
    foldGutter({ markerDOM: (open) => { const i = icon('chev', 12); if (open) i.style.transform = 'rotate(90deg)'; return i as unknown as HTMLElement; } }),
    drawSelection({ cursorBlinkRate: 1100 }), dropCursor(),
    EditorState.allowMultipleSelections.of(true), indentOnInput(), syntaxHighlighting(hl), bracketMatching(),
    lazyComp.of(extras ? extras.extras : early), settingsComp.of(settings()),
    Prec.low(EditorView.domEventHandlers({ contextmenu: (e, v) => { openMenu(e, v); return true; } })),
    rectangularSelection(), crosshairCursor(), highlightActiveLine(),
    keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, indentWithTab,
      { key: 'Mod-=', preventDefault: true, run: () => runCommand('view.zoomIn') }, { key: 'Mod-+', preventDefault: true, run: () => runCommand('view.zoomIn') },
      { key: 'Mod--', preventDefault: true, run: () => runCommand('view.zoomOut') }, { key: 'Mod-0', preventDefault: true, run: () => runCommand('view.zoomReset') }]),
    lang.of([]), theme,
    EditorView.updateListener.of((u) => {
      if (u.docChanged && active?.kind === 'file') {
        const d = !u.state.doc.eq(active.saved!); if (d !== active.dirty) { active.dirty = d; renderTabs(); }
        if (d) sched();
      }
      if (u.selectionSet || u.docChanged) fire('cursor');
    }),
  ];
}

export function mountEditor(root: HTMLElement): void {
  tabsEl = h('div', { class: 'tabs', role: 'tablist' });
  moreBtn = h('button', { class: 'icon-btn sm tabs-more hidden', type: 'button', title: tr('tab.list'), 'aria-label': tr('tab.list'), 'aria-haspopup': 'menu',
    onClick: () => void import('./editor-ui').then((m) => m.tabsMenu(moreBtn)) }, icon('chevdown', 14));
  tabsWrap = h('div', { class: 'tabs-bar' }, tabsEl, moreBtn);
  crumbs = h('nav', { class: 'crumbs hidden', 'aria-label': tr('tab.breadcrumb') });
  holder = h('div', { class: 'cm-holder', style: 'display:none' });
  empty = h('div', { class: 'empty-editor' });
  host = h('div', { class: 'editor-host' }, holder, empty);
  root.append(tabsWrap, crumbs, host);
  view = new EditorView({ parent: holder, state: EditorState.create({ doc: '', extensions: [] }) });
  setViewGetter(() => active?.kind === 'file' ? view : null);
  // the accent line of the active tab shows where the keyboard is
  host.addEventListener('focusin', () => tabsWrap.classList.add('focus'));
  host.addEventListener('focusout', (e) => { if (!host.contains(e.relatedTarget as Node | null)) tabsWrap.classList.remove('focus'); });
  tabsEl.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { tabsEl.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  window.addEventListener('beforeunload', (e) => { if (tabs.some((x) => x.dirty)) { e.preventDefault(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && prefs.autoSave) void saveAll(); });
  onPref((k) => {
    if (k === 'wordWrap' || k === 'tabSize') reconfigureAll(settingsComp.reconfigure(settings()));
    else if (k === 'editorFontSize' || k === 'editorLineHeight') view.requestMeasure();
    else if (k === 'autoSave' && prefs.autoSave) void saveAll();
  });
  renderTabs(); if (!prefs.restoreTabs) showEmpty();
}
function showEmpty(): void {
  void import('./welcome').then((m) => { m.renderWelcome(empty); if (!empty.firstChild) empty.append(h('div', { class: 'empty-fallback' }, h('div', { class: 'logo' }, icon('term', 40)), h('div', null, tr('editor.empty')), h('div', { class: 'hint' }, tr('editor.hint')))); });
}
function openMenu(e: MouseEvent, v: EditorView): void {
  if (e.defaultPrevented || (e.target as Element).closest('.cm-gutters')) return;
  e.preventDefault();
  // right-click outside the selection moves the cursor there (like desktop editors)
  const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
  if (pos != null && !v.state.selection.ranges.some((r) => pos >= r.from && pos <= r.to)) v.dispatch({ selection: { anchor: pos } });
  v.focus();
  void import('./editor-menu').then((m) => m.editorMenu(v, e.clientX, e.clientY));
}
export const focusEditor = () => { if (active?.kind === 'file') view.focus(); };
export const getView = () => view;
export function cursorInfo(): { line: number; col: number; lang: string; sel: number } | null {
  if (active?.kind !== 'file') return null;
  const s = view.state, p = s.selection.main, l = s.doc.lineAt(p.head);
  return { line: l.number, col: p.head - l.from + 1, lang: langLabel(active.path), sel: Math.abs(p.to - p.from) };
}
export const activePath = () => active?.kind === 'file' ? active.path : null;

function persist(): void {
  store.set('tabs', { paths: tabs.filter((x) => x.kind === 'file').map((x) => x.path), active: active?.kind === 'file' ? active.path : null });
}
function stash(): void { if (active?.kind === 'file') active.state = view.state; }

function activate(tab: Tab | null): void {
  stash(); active = tab;
  holder.style.display = tab?.kind === 'file' ? '' : 'none';
  empty.style.display = tab ? 'none' : '';
  for (const x of tabs) x.preview?.el.classList.toggle('hidden', x !== tab);
  if (tab?.kind === 'file') { view.setState(tab.state!); syncView(view); view.focus(); view.requestMeasure(); }
  else if (!tab) showEmpty();
  renderTabs(); persist(); fire('active'); fire('cursor');
}
export function activateTab(id: string): void { const t0 = tabs.find((x) => x.id === id); if (t0 && t0 !== active) activate(t0); }

async function open(path: string, line: number | undefined, col: number | undefined, user: boolean): Promise<void> {
  let tab = tabs.find((x) => x.kind === 'file' && x.path === path);
  if (!tab) {
    let text: string;
    try { text = await api.read(path); } catch (e) { toast(e instanceof ApiError && e.status === 413 ? tr('err.tooBig') : tr('err.openFailed', { err: errText(e) }), 'err'); return; }
    if (text.includes('\0')) { toast(tr('err.binary'), 'err'); return; }
    const lang = new Compartment(), pc = new Compartment(); const state = EditorState.create({ doc: text, extensions: extensions(lang, pc, path) });
    tab = { id: 'f:' + path, kind: 'file', path, title: basename(path), dirty: false, state, saved: state.doc, lang, pc };
    tabs.push(tab); fire('tabs'); void loadExtras().catch(() => undefined);
    void loadLanguage(path).then((ext) => {
      if (!ext || !tabs.includes(tab!)) return;
      const eff = tab!.lang.reconfigure(ext);
      if (active === tab) view.dispatch({ effects: eff }); else tab!.state = tab!.state!.update({ effects: eff }).state;
    });
  }
  if (user) pushRecent(path);
  if (active !== tab) activate(tab);
  if (line) { const d = view.state.doc; const ln = d.line(Math.min(Math.max(line, 1), d.lines)); view.dispatch({ selection: { anchor: ln.from + Math.min(Math.max((col ?? 1) - 1, 0), ln.length) }, effects: EditorView.scrollIntoView(ln.from, { y: 'center' }) }); view.focus(); }
}
export const openFile = (path: string, line?: number, col?: number): Promise<void> => open(path, line, col, true);
export function openPreview(url: string): void {
  let tab = tabs.find((x) => x.kind === 'preview');
  if (!tab) {
    const preview = createPreview(); host.append(preview.el);
    tab = { id: 'preview', kind: 'preview', path: '', title: tr('preview.title'), dirty: false, preview, lang: new Compartment() };
    tabs.push(tab); fire('tabs');
  }
  tab.preview!.load(url); activate(tab);
}
export async function save(tab: Tab | null = active): Promise<boolean> {
  if (!tab || tab.kind !== 'file') return true;
  const doc = tab === active ? view.state.doc : tab.state!.doc;
  try { await api.write(tab.path, doc.toString()); } catch (e) { toast(tr('err.saveFailed', { name: tab.title, err: errText(e) }), 'err'); return false; }
  tab.saved = doc; tab.dirty = tab === active ? !view.state.doc.eq(doc) : false; renderTabs(); fire('saved'); return true;
}
export async function saveAll(): Promise<void> { for (const x of tabs) if (x.dirty) await save(x); }

const under = (p: string, roots: string[]) => roots.some((r) => r === '' || p === r || p.startsWith(r + '/'));
/** Paths of the files open in tabs. */
export const openPaths = () => tabs.filter((x) => x.kind === 'file').map((x) => x.path);
/** Saves the unsaved tabs under the given paths (files or folders). */
export async function saveUnder(roots: string[]): Promise<boolean> {
  let ok = true; for (const x of tabs) if (x.kind === 'file' && x.dirty && under(x.path, roots)) ok = (await save(x)) && ok; return ok;
}
/**
 * Reloads an open file from disk. Only the changed range is replaced, so the cursor stays put and
 * Ctrl+Z undoes the change. Returns 'conflict' when the tab has unsaved edits (left untouched), unless `force` discards them.
 */
export async function reloadFromDisk(path: string, force = false): Promise<'same' | 'reloaded' | 'conflict' | 'closed'> {
  const tab = tabs.find((x) => x.kind === 'file' && x.path === path); if (!tab) return 'closed';
  let text: string; try { text = (await api.read(path)).replace(/\r\n?/g, '\n'); } catch { return 'same'; }
  if (!tabs.includes(tab) || text.includes('\0')) return tabs.includes(tab) ? 'same' : 'closed';
  // equal to the last save: our own write; otherwise an outside change that would overwrite unsaved edits
  if (tab.dirty && !force) return text === tab.saved!.toString() ? 'same' : 'conflict';
  const cur = tab === active ? view.state.doc : tab.state!.doc; const old = cur.toString();
  if (old === text) { tab.saved = cur; if (tab.dirty) { tab.dirty = false; renderTabs(); } return 'same'; }
  let a = 0; const max = Math.min(old.length, text.length); while (a < max && old.charCodeAt(a) === text.charCodeAt(a)) a++;
  let b = 0; while (b < max - a && old.charCodeAt(old.length - 1 - b) === text.charCodeAt(text.length - 1 - b)) b++;
  const changes = { from: a, to: old.length - b, insert: text.slice(a, text.length - b) };
  if (tab === active) { tab.saved = cur.replace(changes.from, changes.to, Text.of(changes.insert.split('\n'))); view.dispatch({ changes }); tab.saved = view.state.doc; }
  else { tab.state = tab.state!.update({ changes }).state; tab.saved = tab.state.doc; }
  tab.dirty = false; renderTabs(); return 'reloaded';
}

/** Closes a tab (asking first when it has unsaved edits). Resolves to false when the user cancelled. */
export async function closeTab(tab: Tab, force = false): Promise<boolean> {
  if (tab.dirty && !force) {
    const { confirmDlg } = await import('./util');
    if (!await confirmDlg(tr('confirm.unsaved', { name: tab.title }), tr('common.close'), true)) return false;
  }
  const i = tabs.indexOf(tab); if (i < 0) return true;
  tabs.splice(i, 1); tab.preview?.dispose(); tab.preview?.el.remove();
  if (active === tab) { active = null; activate(tabs[Math.min(i, tabs.length - 1)] ?? null); } else { renderTabs(); persist(); }
  fire('tabs'); return true;
}
/** Closes the tabs one after the other; stops when the user cancels one. */
export async function closeTabs(list: Tab[]): Promise<void> { for (const x of list) if (tabs.includes(x) && !await closeTab(x)) return; }
export const closeOthers = (keep: Tab | null = active) => closeTabs(tabs.filter((x) => x !== keep));
export const closeAll = () => closeTabs([...tabs]);
export const closeRight = (tab: Tab) => closeTabs(tabs.slice(tabs.indexOf(tab) + 1));
export function closeActive(): void { if (active) void closeTab(active); }
export function closePath(path: string): void { for (const x of [...tabs]) if (x.kind === 'file' && (x.path === path || x.path.startsWith(path + '/'))) void closeTab(x, true); }
export function renamePath(from: string, to: string): void {
  renameBreakpoints(from, to);
  for (const x of tabs) if (x.kind === 'file' && (x.path === from || x.path.startsWith(from + '/'))) {
    x.path = to + x.path.slice(from.length); x.title = basename(x.path); x.id = 'f:' + x.path;
    const eff = x.pc?.reconfigure(filePath.of(x.path));
    if (eff) { if (x === active) view.dispatch({ effects: eff }); else x.state = x.state!.update({ effects: eff }).state; }
  }
  renderTabs(); persist(); fire('active');
}
export function nextTab(d: number): void { if (tabs.length) activate(tabs[(tabs.indexOf(active!) + d + tabs.length) % tabs.length]); }

export async function restoreTabs(): Promise<void> {
  const s = store.get<{ paths: string[]; active: string | null }>('tabs', { paths: [], active: null });
  for (const p of s.paths) await open(p, undefined, undefined, false);
  if (s.active) { const t0 = tabs.find((x) => x.path === s.active); if (t0) activate(t0); }
  if (!tabs.length) showEmpty();
}

let dragId = '';
function renderCrumbs(): void {
  const p = active?.kind === 'file' ? active.path : '';
  crumbs.classList.toggle('hidden', !p); if (!p) { crumbs.replaceChildren(); return; }
  const parts = p.split('/'); let acc = ''; const nodes: Node[] = [];
  parts.forEach((seg, i) => {
    acc = acc ? acc + '/' + seg : seg; const at = acc, last = i === parts.length - 1;
    if (i) nodes.push(h('span', { class: 'cs' }, icon('chev', 10)));
    nodes.push(h('button', { class: 'crumb' + (last ? ' last' : ''), type: 'button', title: commandLabel('go.reveal'), onClick: () => runCommand('go.reveal', at) }, last ? fileBadge(seg) : null, seg));
  });
  crumbs.replaceChildren(...nodes);
}
function renderTabs(): void {
  const sl = tabsEl.scrollLeft;
  tabsEl.replaceChildren(...tabs.map((tb) => {
    const close = h('button', { class: 'tx', type: 'button', 'aria-label': tr('common.close'), title: tr('common.close'), tabindex: '-1', onClick: (e: Event) => { e.stopPropagation(); void closeTab(tb); } }, h('span', { class: 'dot' }), icon('x', 12));
    return h('div', { class: 'tab' + (tb === active ? ' active' : '') + (tb.dirty ? ' dirty' : ''), role: 'tab', 'aria-selected': tb === active ? 'true' : 'false', draggable: 'true', tabindex: '0', title: tb.path || tr('preview.title'),
      onClick: () => activate(tb),
      onKeydown: (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(tb); }
        else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); (tabsEl.children[tabs.indexOf(tb) + (e.key === 'ArrowRight' ? 1 : -1)] as HTMLElement | undefined)?.focus(); }
      },
      onAuxclick: (e: MouseEvent) => { if (e.button === 1) { e.preventDefault(); void closeTab(tb); } },
      onMousedown: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
      onContextmenu: (e: MouseEvent) => { e.preventDefault(); const { clientX: x, clientY: y } = e; void import('./editor-ui').then((m) => m.tabMenu(tb, x, y)); },
      onDragstart: (e: DragEvent) => { dragId = tb.id; e.dataTransfer?.setData('text/x-tab', tb.id); },
      onDragover: (e: DragEvent) => { if (dragId) e.preventDefault(); },
      onDrop: (e: DragEvent) => { if (!dragId || dragId === tb.id) return; e.preventDefault(); const from = tabs.findIndex((x) => x.id === dragId), to = tabs.indexOf(tb);
        const [m] = tabs.splice(from, 1); tabs.splice(to, 0, m); dragId = ''; renderTabs(); persist(); },
      onDragend: () => { dragId = ''; },
    }, tb.kind === 'file' ? fileBadge(tb.title) : icon('globe', 13), h('span', { class: 'tt' }, tb.title), close);
  }));
  moreBtn.classList.toggle('hidden', !tabs.length);
  // keep the active tab in view without scrolling any ancestor
  tabsEl.scrollLeft = sl; const a = tabsEl.querySelector<HTMLElement>('.tab.active');
  if (a) { const l = a.offsetLeft, r = l + a.offsetWidth; if (l < tabsEl.scrollLeft) tabsEl.scrollLeft = l; else if (r > tabsEl.scrollLeft + tabsEl.clientWidth) tabsEl.scrollLeft = r - tabsEl.clientWidth; }
  renderCrumbs(); fire('tabs');
}
