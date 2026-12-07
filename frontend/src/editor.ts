import { EditorState, Compartment, Text, type Extension } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { indentOnInput, bracketMatching, foldGutter, foldKeymap, syntaxHighlighting, HighlightStyle, indentUnit } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap, completeAnyWord } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { Prec } from '@codemirror/state';
import { tags as t } from '@lezer/highlight';
import { api, ApiError, errText } from './api';
import { t as tr } from './i18n';
import { h, icon, basename, debounce, store, toast, contextMenu, fileBadge } from './util';
import { loadLanguage, langLabel } from './languages';
import { createPreview, type Preview } from './panels/preview';
import { debugExtensions, filePath, syncView, setViewGetter, renameBreakpoints } from './breakpoints';

export interface Tab { id: string; kind: 'file' | 'preview'; path: string; title: string; dirty: boolean; state?: EditorState; saved?: Text; preview?: Preview; lang: Compartment; pc?: Compartment; wrap?: boolean }
type Cb = () => void;
const cbs: Record<'tabs' | 'active' | 'cursor' | 'saved', Cb[]> = { tabs: [], active: [], cursor: [], saved: [] };
export const onEditor = (e: keyof typeof cbs, f: Cb) => { cbs[e].push(f); };
const fire = (e: keyof typeof cbs) => cbs[e].forEach((f) => f());

export const tabs: Tab[] = [];
export let active: Tab | null = null;
export const autosave = { on: store.get('autosave', false) };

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
// Cursor, selection and current line: see the .cm-* rules of styles.css (they need !important / animations).
const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--fg)', backgroundColor: 'var(--editor-bg)' },
  '.cm-content': { caretColor: 'transparent', fontFamily: 'var(--mono)', padding: '6px 0 40vh' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: 'var(--editor-lh, 1.6)', fontSize: 'var(--editor-fs, 14px)' },
  '.cm-gutters': { backgroundColor: 'var(--editor-bg)', color: 'var(--gutter-fg)', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 14px', minWidth: '44px' },
  '.cm-selectionMatch': { backgroundColor: 'var(--match)', borderRadius: '2px' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--bracket)', outline: '1px solid var(--bracket-bd)', borderRadius: '2px', color: 'inherit' },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--danger)' },
  '.cm-tooltip': { backgroundColor: 'var(--panel)', border: '1px solid var(--border)', color: 'var(--fg)', borderRadius: '8px', boxShadow: 'var(--shadow-md)', overflow: 'hidden' },
  '.cm-panels': { backgroundColor: 'var(--panel)', color: 'var(--fg)', borderColor: 'var(--border)' },
  '.cm-searchMatch': { backgroundColor: 'var(--match)', outline: '1px solid var(--match-bd)', borderRadius: '2px' }, '.cm-searchMatch-selected': { backgroundColor: 'var(--accent-soft)' },
  '.cm-panel input, .cm-panel button': { font: 'inherit' },
  '.cm-panel.cm-search': { padding: '6px 10px', display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--hover)', border: '1px solid var(--border)', color: 'var(--fg-dim)', borderRadius: '4px', padding: '0 6px', margin: '0 2px' },
  '.cm-foldGutter .cm-gutterElement': { color: 'var(--fg-dim)', opacity: '0', transition: 'opacity .15s', cursor: 'pointer' },
  '.cm-gutters:hover .cm-foldGutter .cm-gutterElement': { opacity: '1' },
});
/** Actions owned by other modules (run, debug, format, palette), used by the editor context menu. */
export const editorActions: Partial<Record<'run' | 'debug' | 'format' | 'palette' | 'toggleBp', () => void>> = {};
export const wrapComp = new Compartment();
export const wrapPref = { on: store.get('wrap', false) };
const anyWord = EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]);

let view: EditorView; let host: HTMLElement; let tabBar: HTMLElement; let holder: HTMLElement; let empty: HTMLElement;
const sched = debounce(() => { if (autosave.on && active?.dirty) void save(active); }, 1000);

function extensions(lang: Compartment, pc: Compartment, path: string): Extension[] {
  return [
    pc.of(filePath.of(path)), debugExtensions, lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(),
    foldGutter({ openText: '⌄', closedText: '›' }), drawSelection({ cursorBlinkRate: 1100 }), dropCursor(),
    EditorState.allowMultipleSelections.of(true), indentOnInput(), syntaxHighlighting(hl), bracketMatching(), closeBrackets(),
    autocompletion({ activateOnTyping: true, icons: true, maxRenderedOptions: 80, defaultKeymap: true, closeOnBlur: true }),
    wrapComp.of(wrapPref.on ? EditorView.lineWrapping : []),
    Prec.low(EditorView.domEventHandlers({ contextmenu: (e, v) => { openMenu(e, v); return true; } })),
    rectangularSelection(), crosshairCursor(), highlightActiveLine(), highlightSelectionMatches(), indentUnit.of('  '),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, indentWithTab,
      { key: 'Mod-s', preventDefault: true, run: () => { if (active) void save(active); return true; } },
      { key: 'Alt-z', preventDefault: true, run: () => { setWrap(!wrapPref.on); return true; } },
      { key: 'Mod-=', preventDefault: true, run: () => { zoomEditor(1); return true; } }, { key: 'Mod-+', preventDefault: true, run: () => { zoomEditor(1); return true; } },
      { key: 'Mod--', preventDefault: true, run: () => { zoomEditor(-1); return true; } }, { key: 'Mod-0', preventDefault: true, run: () => { zoomEditor(0); return true; } }]),
    lang.of(anyWord), theme,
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
  tabBar = h('div', { class: 'tabs', role: 'tablist' });
  holder = h('div', { class: 'cm-holder' });
  empty = h('div', { class: 'empty-editor' }, h('div', { class: 'logo' }, icon('term', 40)), h('div', null, tr('editor.empty')),
    h('div', { class: 'hint' }, tr('editor.hint')));
  host = h('div', { class: 'editor-host' }, holder, empty);
  root.append(tabBar, host);
  applyFs(store.get('editorFs', FS_DEF));
  view = new EditorView({ parent: holder, state: EditorState.create({ doc: '', extensions: [] }) });
  setViewGetter(() => active?.kind === 'file' ? view : null);
  tabBar.addEventListener('dblclick', (e) => { if (e.target === tabBar) { /* noop */ } });
  window.addEventListener('beforeunload', (e) => { if (tabs.some((x) => x.dirty)) { e.preventDefault(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && autosave.on) for (const x of tabs) if (x.dirty) void save(x); else void 0; });
  renderTabs();
}
function openMenu(e: MouseEvent, v: EditorView): void {
  if (e.defaultPrevented || (e.target as Element).closest('.cm-gutters')) return;
  e.preventDefault();
  // right-click outside the selection moves the cursor there (like desktop editors)
  const pos = v.posAtCoords({ x: e.clientX, y: e.clientY });
  if (pos != null && !v.state.selection.ranges.some((r) => pos >= r.from && pos <= r.to)) v.dispatch({ selection: { anchor: pos } });
  v.focus();
  void import('./editor-menu').then((m) => m.editorMenu(v, e.clientX, e.clientY, active?.kind === 'file' ? active.path : ''));
}
const FS_DEF = 14;
const applyFs = (n: number) => document.documentElement.style.setProperty('--editor-fs', n + 'px');
/** Editor font size: +1 / -1 step, 0 resets (remembered). */
export function zoomEditor(d: number): void {
  const n = d === 0 ? FS_DEF : Math.min(32, Math.max(9, store.get('editorFs', FS_DEF) + d));
  store.set('editorFs', n); applyFs(n); view?.requestMeasure();
}
/** Word wrap for every open editor (remembered). */
export function setWrap(on: boolean): void {
  wrapPref.on = on; store.set('wrap', on); const eff = wrapComp.reconfigure(on ? EditorView.lineWrapping : []);
  for (const x of tabs) if (x.kind === 'file') { if (x === active) view.dispatch({ effects: eff }); else x.state = x.state!.update({ effects: eff }).state; }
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
  renderTabs(); persist(); fire('active'); fire('cursor');
}
export function activateTab(id: string): void { const t0 = tabs.find((x) => x.id === id); if (t0 && t0 !== active) activate(t0); }

export async function openFile(path: string, line?: number, col?: number): Promise<void> {
  let tab = tabs.find((x) => x.kind === 'file' && x.path === path);
  if (!tab) {
    let text: string;
    try { text = await api.read(path); } catch (e) { toast(e instanceof ApiError && e.status === 413 ? tr('err.tooBig') : tr('err.openFailed', { err: errText(e) }), 'err'); return; }
    if (text.includes('\0')) { toast(tr('err.binary'), 'err'); return; }
    const lang = new Compartment(), pc = new Compartment(); const state = EditorState.create({ doc: text, extensions: extensions(lang, pc, path) });
    tab = { id: 'f:' + path, kind: 'file', path, title: basename(path), dirty: false, state, saved: state.doc, lang, pc };
    tabs.push(tab); fire('tabs');
    void loadLanguage(path).then((ext) => {
      if (!ext || !tabs.includes(tab!)) return;
      const eff = tab!.lang.reconfigure(ext);
      if (active === tab) view.dispatch({ effects: eff }); else tab!.state = tab!.state!.update({ effects: eff }).state;
    });
  }
  if (active !== tab) activate(tab);
  if (line) { const d = view.state.doc; const ln = d.line(Math.min(Math.max(line, 1), d.lines)); view.dispatch({ selection: { anchor: ln.from + Math.min(Math.max((col ?? 1) - 1, 0), ln.length) }, effects: EditorView.scrollIntoView(ln.from, { y: 'center' }) }); view.focus(); }
}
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
 * Ctrl+Z undoes the change. Returns 'conflict' when the tab has unsaved edits (left untouched).
 */
export async function reloadFromDisk(path: string): Promise<'same' | 'reloaded' | 'conflict' | 'closed'> {
  const tab = tabs.find((x) => x.kind === 'file' && x.path === path); if (!tab) return 'closed';
  let text: string; try { text = (await api.read(path)).replace(/\r\n?/g, '\n'); } catch { return 'same'; }
  if (!tabs.includes(tab) || text.includes('\0')) return tabs.includes(tab) ? 'same' : 'closed';
  // equal to the last save: our own write; otherwise an outside change that would overwrite unsaved edits
  if (tab.dirty) return text === tab.saved!.toString() ? 'same' : 'conflict';
  const cur = tab === active ? view.state.doc : tab.state!.doc; const old = cur.toString();
  if (old === text) return 'same';
  let a = 0; const max = Math.min(old.length, text.length); while (a < max && old.charCodeAt(a) === text.charCodeAt(a)) a++;
  let b = 0; while (b < max - a && old.charCodeAt(old.length - 1 - b) === text.charCodeAt(text.length - 1 - b)) b++;
  const changes = { from: a, to: old.length - b, insert: text.slice(a, text.length - b) };
  if (tab === active) { tab.saved = cur.replace(changes.from, changes.to, Text.of(changes.insert.split('\n'))); view.dispatch({ changes }); tab.saved = view.state.doc; }
  else { tab.state = tab.state!.update({ changes }).state; tab.saved = tab.state.doc; }
  tab.dirty = false; renderTabs(); return 'reloaded';
}

export async function closeTab(tab: Tab, force = false): Promise<void> {
  if (tab.dirty && !force) {
    const { confirmDlg } = await import('./util');
    if (!await confirmDlg(tr('confirm.unsaved', { name: tab.title }), tr('common.close'), true)) return;
  }
  const i = tabs.indexOf(tab); if (i < 0) return;
  tabs.splice(i, 1); tab.preview?.dispose(); tab.preview?.el.remove();
  if (active === tab) { active = null; activate(tabs[Math.min(i, tabs.length - 1)] ?? null); } else { renderTabs(); persist(); }
  fire('tabs');
}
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
export function setAutosave(v: boolean): void { autosave.on = v; store.set('autosave', v); renderTabs(); if (v) void saveAll(); }

export async function restoreTabs(): Promise<void> {
  const s = store.get<{ paths: string[]; active: string | null }>('tabs', { paths: [], active: null });
  for (const p of s.paths) await openFile(p);
  if (s.active) { const t0 = tabs.find((x) => x.path === s.active); if (t0) activate(t0); }
}

let dragId = '';
function renderTabs(): void {
  tabBar.replaceChildren(...tabs.map((tb) => {
    const el = h('div', { class: 'tab' + (tb === active ? ' active' : '') + (tb.dirty ? ' dirty' : ''), role: 'tab', 'aria-selected': tb === active ? 'true' : 'false', draggable: 'true', tabindex: '0', title: tb.path || tr('preview.title'),
      onClick: () => activate(tb),
      onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') activate(tb); },
      onAuxclick: (e: MouseEvent) => { if (e.button === 1) { e.preventDefault(); void closeTab(tb); } },
      onMousedown: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
      onContextmenu: (e: MouseEvent) => { e.preventDefault(); contextMenu(e.clientX, e.clientY, [
        { label: tr('common.close'), run: () => void closeTab(tb) },
        { label: tr('tab.closeOthers'), run: () => { for (const o of tabs.filter((x) => x !== tb)) void closeTab(o); } },
        { label: tr('tab.closeAll'), run: () => { for (const o of [...tabs]) void closeTab(o); } }]); },
      onDragstart: (e: DragEvent) => { dragId = tb.id; e.dataTransfer?.setData('text/x-tab', tb.id); },
      onDragover: (e: DragEvent) => { if (dragId) e.preventDefault(); },
      onDrop: (e: DragEvent) => { if (!dragId || dragId === tb.id) return; e.preventDefault(); const from = tabs.findIndex((x) => x.id === dragId), to = tabs.indexOf(tb);
        const [m] = tabs.splice(from, 1); tabs.splice(to, 0, m); dragId = ''; renderTabs(); persist(); },
      onDragend: () => { dragId = ''; },
    }, tb.kind === 'file' ? fileBadge(tb.title) : icon('globe', 13), h('span', { class: 'tt' }, tb.title),
      h('button', { class: 'tx', 'aria-label': tr('common.close'), tabindex: '-1', onClick: (e: Event) => { e.stopPropagation(); void closeTab(tb); } }, h('span', { class: 'dot' }), icon('x', 12)));
    return el;
  }));
  tabBar.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  fire('tabs');
}
