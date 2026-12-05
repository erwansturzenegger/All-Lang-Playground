import { EditorState, Compartment, type Extension, type Text } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { indentOnInput, bracketMatching, foldGutter, foldKeymap, syntaxHighlighting, HighlightStyle, indentUnit } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap, completeAnyWord } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { api, ApiError } from './api';
import { h, icon, basename, debounce, store, toast, contextMenu, fileBadge } from './util';
import { loadLanguage, langLabel } from './languages';
import { createPreview, type Preview } from './panels/preview';

export interface Tab { id: string; kind: 'file' | 'preview'; path: string; title: string; dirty: boolean; state?: EditorState; saved?: Text; preview?: Preview; lang: Compartment; wrap?: boolean }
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
const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--fg)', backgroundColor: 'var(--editor-bg)' },
  '.cm-content': { caretColor: 'var(--accent)', fontFamily: 'var(--mono)', padding: '4px 0' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.55', fontSize: 'var(--editor-fs, 13px)' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--sel) !important' },
  '.cm-activeLine': { backgroundColor: 'var(--line-hl)' }, '.cm-activeLineGutter': { backgroundColor: 'var(--line-hl)', color: 'var(--fg)' },
  '.cm-gutters': { backgroundColor: 'var(--editor-bg)', color: 'var(--fg-dim)', border: 'none' },
  '.cm-selectionMatch': { backgroundColor: 'var(--match)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--match)', outline: '1px solid var(--accent)' },
  '.cm-tooltip': { backgroundColor: 'var(--panel)', border: '1px solid var(--border)', color: 'var(--fg)', borderRadius: '6px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--sel)', color: 'var(--fg)' },
  '.cm-panels': { backgroundColor: 'var(--panel)', color: 'var(--fg)', borderColor: 'var(--border)' },
  '.cm-searchMatch': { backgroundColor: 'var(--match)' }, '.cm-searchMatch-selected': { backgroundColor: 'var(--accent-soft)' },
  '.cm-panel input, .cm-panel button': { font: 'inherit' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--hover)', border: 'none', color: 'var(--fg-dim)' },
});

let view: EditorView; let host: HTMLElement; let tabBar: HTMLElement; let holder: HTMLElement; let empty: HTMLElement;
const sched = debounce(() => { if (autosave.on && active?.dirty) void save(active); }, 1000);

function extensions(lang: Compartment): Extension[] {
  return [
    lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(), drawSelection(), dropCursor(),
    EditorState.allowMultipleSelections.of(true), indentOnInput(), syntaxHighlighting(hl), bracketMatching(), closeBrackets(),
    autocompletion({ activateOnTyping: true }), EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]),
    rectangularSelection(), crosshairCursor(), highlightActiveLine(), highlightSelectionMatches(), indentUnit.of('  '),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, indentWithTab,
      { key: 'Mod-s', preventDefault: true, run: () => { if (active) void save(active); return true; } }]),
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
  tabBar = h('div', { class: 'tabs', role: 'tablist' });
  holder = h('div', { class: 'cm-holder' });
  empty = h('div', { class: 'empty-editor' }, h('div', { class: 'logo' }, icon('term', 40)), h('div', null, 'Ouvrez un fichier depuis l\'explorateur'),
    h('div', { class: 'hint' }, 'Ctrl+P ouvrir · Ctrl+Shift+P commandes · Ctrl+Entrée exécuter · Ctrl+` terminal'));
  host = h('div', { class: 'editor-host' }, holder, empty);
  root.append(tabBar, host);
  view = new EditorView({ parent: holder, state: EditorState.create({ doc: '', extensions: [] }) });
  tabBar.addEventListener('dblclick', (e) => { if (e.target === tabBar) { /* noop */ } });
  window.addEventListener('beforeunload', (e) => { if (tabs.some((x) => x.dirty)) { e.preventDefault(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && autosave.on) for (const x of tabs) if (x.dirty) void save(x); else void 0; });
  renderTabs();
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
  if (tab?.kind === 'file') { view.setState(tab.state!); view.focus(); view.requestMeasure(); }
  renderTabs(); persist(); fire('active'); fire('cursor');
}
export function activateTab(id: string): void { const t0 = tabs.find((x) => x.id === id); if (t0 && t0 !== active) activate(t0); }

export async function openFile(path: string, line?: number): Promise<void> {
  let tab = tabs.find((x) => x.kind === 'file' && x.path === path);
  if (!tab) {
    let text: string;
    try { text = await api.read(path); } catch (e) { toast(e instanceof ApiError && e.status === 413 ? 'Fichier trop volumineux (> 5 Mo)' : `Ouverture impossible : ${(e as Error).message}`, 'err'); return; }
    if (text.includes('\0')) { toast('Fichier binaire : ouverture refusée', 'err'); return; }
    const lang = new Compartment(); const state = EditorState.create({ doc: text, extensions: extensions(lang) });
    tab = { id: 'f:' + path, kind: 'file', path, title: basename(path), dirty: false, state, saved: state.doc, lang };
    tabs.push(tab); fire('tabs');
    void loadLanguage(path).then((ext) => {
      if (!ext || !tabs.includes(tab!)) return;
      const eff = tab!.lang.reconfigure(ext);
      if (active === tab) view.dispatch({ effects: eff }); else tab!.state = tab!.state!.update({ effects: eff }).state;
    });
  }
  if (active !== tab) activate(tab);
  if (line) { const d = view.state.doc; const ln = d.line(Math.min(Math.max(line, 1), d.lines)); view.dispatch({ selection: { anchor: ln.from }, effects: EditorView.scrollIntoView(ln.from, { y: 'center' }) }); view.focus(); }
}
export function openPreview(url: string): void {
  let tab = tabs.find((x) => x.kind === 'preview');
  if (!tab) {
    const preview = createPreview(); host.append(preview.el);
    tab = { id: 'preview', kind: 'preview', path: '', title: 'Preview', dirty: false, preview, lang: new Compartment() };
    tabs.push(tab); fire('tabs');
  }
  tab.preview!.load(url); activate(tab);
}
export async function save(tab: Tab | null = active): Promise<boolean> {
  if (!tab || tab.kind !== 'file') return true;
  const doc = tab === active ? view.state.doc : tab.state!.doc;
  try { await api.write(tab.path, doc.toString()); } catch (e) { toast(`Échec sauvegarde ${tab.title} : ${(e as Error).message}`, 'err'); return false; }
  tab.saved = doc; tab.dirty = tab === active ? !view.state.doc.eq(doc) : false; renderTabs(); fire('saved'); return true;
}
export async function saveAll(): Promise<void> { for (const x of tabs) if (x.dirty) await save(x); }

export async function closeTab(tab: Tab, force = false): Promise<void> {
  if (tab.dirty && !force) {
    const { confirmDlg } = await import('./util');
    if (!await confirmDlg(`${tab.title} a des modifications non enregistrées. Fermer sans sauvegarder ?`, 'Fermer', true)) return;
  }
  const i = tabs.indexOf(tab); if (i < 0) return;
  tabs.splice(i, 1); tab.preview?.dispose(); tab.preview?.el.remove();
  if (active === tab) { active = null; activate(tabs[Math.min(i, tabs.length - 1)] ?? null); } else { renderTabs(); persist(); }
  fire('tabs');
}
export function closeActive(): void { if (active) void closeTab(active); }
export function closePath(path: string): void { for (const x of [...tabs]) if (x.kind === 'file' && (x.path === path || x.path.startsWith(path + '/'))) void closeTab(x, true); }
export function renamePath(from: string, to: string): void {
  for (const x of tabs) if (x.kind === 'file' && (x.path === from || x.path.startsWith(from + '/'))) {
    x.path = to + x.path.slice(from.length); x.title = basename(x.path); x.id = 'f:' + x.path;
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
    const el = h('div', { class: 'tab' + (tb === active ? ' active' : '') + (tb.dirty ? ' dirty' : ''), role: 'tab', 'aria-selected': tb === active ? 'true' : 'false', draggable: 'true', tabindex: '0', title: tb.path || 'Preview',
      onClick: () => activate(tb),
      onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') activate(tb); },
      onAuxclick: (e: MouseEvent) => { if (e.button === 1) { e.preventDefault(); void closeTab(tb); } },
      onMousedown: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
      onContextmenu: (e: MouseEvent) => { e.preventDefault(); contextMenu(e.clientX, e.clientY, [
        { label: 'Fermer', run: () => void closeTab(tb) },
        { label: 'Fermer les autres', run: () => { for (const o of tabs.filter((x) => x !== tb)) void closeTab(o); } },
        { label: 'Tout fermer', run: () => { for (const o of [...tabs]) void closeTab(o); } }]); },
      onDragstart: (e: DragEvent) => { dragId = tb.id; e.dataTransfer?.setData('text/x-tab', tb.id); },
      onDragover: (e: DragEvent) => { if (dragId) e.preventDefault(); },
      onDrop: (e: DragEvent) => { if (!dragId || dragId === tb.id) return; e.preventDefault(); const from = tabs.findIndex((x) => x.id === dragId), to = tabs.indexOf(tb);
        const [m] = tabs.splice(from, 1); tabs.splice(to, 0, m); dragId = ''; renderTabs(); persist(); },
      onDragend: () => { dragId = ''; },
    }, tb.kind === 'file' ? fileBadge(tb.title) : icon('globe', 13), h('span', { class: 'tt' }, tb.title),
      h('button', { class: 'tx', 'aria-label': 'Fermer', tabindex: '-1', onClick: (e: Event) => { e.stopPropagation(); void closeTab(tb); } }, h('span', { class: 'dot' }), icon('x', 12)));
    return el;
  }));
  tabBar.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  fire('tabs');
}
