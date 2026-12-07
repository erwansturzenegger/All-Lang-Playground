// Context menu of the code editor. Loaded on first right-click.
import { EditorSelection, type ChangeSpec } from '@codemirror/state';
import type { EditorView, Command } from '@codemirror/view';
import { undo, redo, selectAll, toggleComment, toggleBlockComment, copyLineDown, copyLineUp, moveLineUp, moveLineDown, deleteLine,
  insertBlankLine, indentMore, indentLess, selectLine, selectParentSyntax, cursorMatchingBracket, undoDepth, redoDepth } from '@codemirror/commands';
import { openSearchPanel, gotoLine, selectNextOccurrence, selectSelectionMatches } from '@codemirror/search';
import { foldCode, unfoldCode, foldAll, unfoldAll } from '@codemirror/language';
import { startCompletion } from '@codemirror/autocomplete';
import { tx } from './i18n-x';
import { contextMenu, toast, SEP, type MenuItem } from './util';
import { editorActions, setWrap, wrapPref, zoomEditor } from './editor';

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
/** CodeMirror key name -> label shown in the menu ("Mod-Shift-k" -> "Ctrl+Shift+K" or "⇧⌘K"). */
function key(k: string): string {
  const parts = k.split('-'); const last = parts.pop()!; const base = last.length === 1 ? last.toUpperCase() : last.replace('Arrow', '').replace('Enter', '↵');
  const arrows: Record<string, string> = { Up: '↑', Down: '↓' };
  const b = arrows[base] ?? base;
  if (mac) return parts.map((p) => ({ Mod: '⌘', Ctrl: '⌃', Shift: '⇧', Alt: '⌥' })[p] ?? p).sort((a, c) => '⌃⌥⇧⌘'.indexOf(a) - '⌃⌥⇧⌘'.indexOf(c)).join('') + b;
  return [...parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)), b].join('+');
}

/** Replaces each selection (or the current line when empty) by f(text). */
function mapSel(view: EditorView, f: (s: string) => string, wholeLines = false): void {
  const st = view.state;
  view.dispatch(st.changeByRange((r) => {
    let from = r.from, to = r.to;
    if (wholeLines || r.empty) { from = st.doc.lineAt(r.from).from; to = st.doc.lineAt(r.to).to; }
    const out = f(st.sliceDoc(from, to));
    return { changes: { from, to, insert: out }, range: EditorSelection.range(from, from + out.length) };
  }), { scrollIntoView: true, userEvent: 'input' });
  view.focus();
}
const lines = (f: (ls: string[]) => string[]) => (s: string) => f(s.split('\n')).join('\n');
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s_-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

function selectedText(view: EditorView): { text: string; lineMode: boolean } {
  const st = view.state;
  if (st.selection.ranges.every((r) => r.empty)) {
    const ls = [...new Set(st.selection.ranges.map((r) => st.doc.lineAt(r.head).number))].map((n) => st.doc.line(n).text);
    return { text: ls.join('\n') + '\n', lineMode: true };
  }
  return { text: st.selection.ranges.filter((r) => !r.empty).map((r) => st.sliceDoc(r.from, r.to)).join(st.lineBreak), lineMode: false };
}
async function copy(view: EditorView, cut: boolean): Promise<void> {
  const { text, lineMode } = selectedText(view);
  try { await navigator.clipboard.writeText(text); } catch { toast(tx('ed.clipDenied', { key: key(cut ? 'Mod-x' : 'Mod-c') }), 'err'); return; }
  if (!cut) return;
  if (lineMode) deleteLine(view); else view.dispatch(view.state.replaceSelection(''), { userEvent: 'delete.cut' });
  view.focus();
}
async function paste(view: EditorView): Promise<void> {
  let text: string;
  try { text = await navigator.clipboard.readText(); } catch { toast(tx('ed.clipDenied', { key: key('Mod-v') }), 'err'); return; }
  view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.paste', scrollIntoView: true }); view.focus();
}
const insertLineAbove: Command = (view) => {
  const st = view.state;
  view.dispatch(st.changeByRange((r) => {
    const l = st.doc.lineAt(r.head); const ind = /^\s*/.exec(l.text)![0];
    const ch: ChangeSpec = { from: l.from, insert: ind + st.lineBreak };
    return { changes: ch, range: EditorSelection.cursor(l.from + ind.length) };
  }), { scrollIntoView: true, userEvent: 'input' });
  return true;
};
const trimTrailing: Command = (view) => {
  const changes: ChangeSpec[] = [];
  for (let i = 1; i <= view.state.doc.lines; i++) { const l = view.state.doc.line(i); const m = /[ \t]+$/.exec(l.text); if (m) changes.push({ from: l.from + m.index, to: l.to }); }
  if (changes.length) view.dispatch({ changes, userEvent: 'input' });
  return true;
};
const joinLines = (s: string) => s.split('\n').map((l, i) => (i ? l.trim() : l.replace(/\s+$/, ''))).filter((l, i) => i === 0 || l).join(' ');

export function editorMenu(view: EditorView, x: number, y: number, path: string): void {
  const st = view.state; const hasSel = st.selection.ranges.some((r) => !r.empty);
  const c = (cmd: Command) => () => { cmd(view); view.focus(); };
  const line = st.doc.lineAt(st.selection.main.head).number;
  const act = (k: keyof typeof editorActions) => editorActions[k];
  const items: MenuItem[] = [
    { label: tx('ed.undo'), hint: key('Mod-z'), disabled: !undoDepth(st), run: c(undo) },
    { label: tx('ed.redo'), hint: key(mac ? 'Mod-Shift-z' : 'Mod-y'), disabled: !redoDepth(st), run: c(redo) },
    SEP,
    { label: tx('ed.cut'), hint: key('Mod-x'), run: () => void copy(view, true) },
    { label: tx('ed.copy'), hint: key('Mod-c'), run: () => void copy(view, false) },
    { label: tx('ed.paste'), hint: key('Mod-v'), disabled: !navigator.clipboard?.readText, run: () => void paste(view) },
    { label: tx('ed.selectAll'), hint: key('Mod-a'), run: c(selectAll) },
    SEP,
    { label: tx('ed.find'), hint: key('Mod-f'), run: c(openSearchPanel) },
    { label: tx('ed.gotoLine'), hint: key('Mod-Alt-g'), run: c(gotoLine) },
    { label: tx('ed.complete'), hint: key('Ctrl-Space'), run: c(startCompletion) },
    { label: tx('ed.selection'), run: () => undefined, sub: [
      { label: tx('ed.nextOcc'), hint: key('Mod-d'), run: c(selectNextOccurrence) },
      { label: tx('ed.allOcc'), hint: key('Mod-Shift-l'), disabled: !hasSel, run: c(selectSelectionMatches) },
      { label: tx('ed.selectLine'), hint: key('Alt-l'), run: c(selectLine) },
      { label: tx('ed.expand'), hint: key('Mod-i'), run: c(selectParentSyntax) },
      { label: tx('ed.bracket'), hint: key('Mod-Shift-\\'), run: c(cursorMatchingBracket) },
    ] },
    SEP,
    { label: tx('ed.comment'), hint: key('Mod-/'), run: c(toggleComment) },
    { label: tx('ed.blockComment'), hint: key('Shift-Alt-a'), run: c(toggleBlockComment) },
    { label: tx('ed.line'), run: () => undefined, sub: [
      { label: tx('ed.dupDown'), hint: key('Shift-Alt-ArrowDown'), run: c(copyLineDown) },
      { label: tx('ed.dupUp'), hint: key('Shift-Alt-ArrowUp'), run: c(copyLineUp) },
      { label: tx('ed.moveUp'), hint: key('Alt-ArrowUp'), run: c(moveLineUp) },
      { label: tx('ed.moveDown'), hint: key('Alt-ArrowDown'), run: c(moveLineDown) },
      SEP,
      { label: tx('ed.insertAbove'), run: c(insertLineAbove) },
      { label: tx('ed.insertBelow'), run: c(insertBlankLine) },
      { label: tx('ed.join'), run: () => mapSel(view, joinLines, true) },
      SEP,
      { label: tx('ed.indent'), hint: key('Mod-]'), run: c(indentMore) },
      { label: tx('ed.outdent'), hint: key('Mod-['), run: c(indentLess) },
      SEP,
      { label: tx('ed.deleteLine'), hint: key('Mod-Shift-k'), danger: true, run: c(deleteLine) },
    ] },
    { label: tx('ed.transform'), run: () => undefined, sub: [
      { label: tx('ed.upper'), run: () => mapSel(view, (s) => s.toUpperCase()) },
      { label: tx('ed.lower'), run: () => mapSel(view, (s) => s.toLowerCase()) },
      { label: tx('ed.title'), run: () => mapSel(view, titleCase) },
      SEP,
      { label: tx('ed.sortAsc'), run: () => mapSel(view, lines((ls) => [...ls].sort((a, b) => a.localeCompare(b))), true) },
      { label: tx('ed.sortDesc'), run: () => mapSel(view, lines((ls) => [...ls].sort((a, b) => b.localeCompare(a))), true) },
      { label: tx('ed.dedupe'), run: () => mapSel(view, lines((ls) => [...new Set(ls)]), true) },
      { label: tx('ed.trim'), run: c(trimTrailing) },
    ] },
    { label: tx('ed.folding'), run: () => undefined, sub: [
      { label: tx('ed.fold'), hint: key('Ctrl-Shift-['), run: c(foldCode) },
      { label: tx('ed.unfold'), hint: key('Ctrl-Shift-]'), run: c(unfoldCode) },
      { label: tx('ed.foldAll'), hint: key('Ctrl-Alt-['), run: c(foldAll) },
      { label: tx('ed.unfoldAll'), hint: key('Ctrl-Alt-]'), run: c(unfoldAll) },
    ] },
    SEP,
    { label: tx('ed.run'), hint: key('Mod-Enter'), disabled: !act('run'), run: () => act('run')?.() },
    { label: tx('ed.debug'), hint: 'F5', disabled: !act('debug'), run: () => act('debug')?.() },
    { label: tx('ed.toggleBp'), hint: 'F9', disabled: !act('toggleBp'), run: () => act('toggleBp')?.() },
    { label: tx('ed.format'), hint: key('Shift-Alt-f'), disabled: !act('format'), run: () => act('format')?.() },
    SEP,
    { label: tx('ed.view'), run: () => undefined, sub: [
      { label: tx('ed.wrap'), hint: key('Alt-z'), checked: wrapPref.on, run: () => setWrap(!wrapPref.on) },
      SEP,
      { label: tx('ed.zoomIn'), hint: key('Mod-='), run: () => zoomEditor(1) },
      { label: tx('ed.zoomOut'), hint: key('Mod--'), run: () => zoomEditor(-1) },
      { label: tx('ed.zoomReset'), hint: key('Mod-0'), run: () => zoomEditor(0) },
    ] },
    { label: tx('ed.copyPath'), disabled: !path, run: () => void navigator.clipboard?.writeText(path) },
    { label: tx('ed.copyRef'), disabled: !path, run: () => void navigator.clipboard?.writeText(`${path}:${line}`) },
    SEP,
    { label: tx('ed.palette'), hint: 'F1', disabled: !act('palette'), run: () => act('palette')?.() },
  ];
  contextMenu(x, y, items);
}
