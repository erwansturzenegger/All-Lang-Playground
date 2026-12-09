// Context menu of the code editor. Loaded on first right-click. No shortcut hints (they belong to the menu bar);
// unavailable items are hidden, except Cut / Copy / Paste.
import { EditorSelection, type ChangeSpec } from '@codemirror/state';
import type { EditorView, Command } from '@codemirror/view';
import { insertBlankLine, indentMore, indentLess, deleteLine } from '@codemirror/commands';
import { foldCode, unfoldCode, foldAll, unfoldAll } from '@codemirror/language';
import { startCompletion } from '@codemirror/autocomplete';
import { defineDict } from './i18n';
import { contextMenu, SEP, type MenuItem } from './util';
import { commandLabel, runCommand, isEnabled } from './commands';

const L = defineDict({
  complete: 'Trigger Suggestions', selection: 'Selection', line: 'Line', transform: 'Transform', folding: 'Folding',
  insertAbove: 'Insert Line Above', insertBelow: 'Insert Line Below', join: 'Join Lines', indent: 'Indent', outdent: 'Outdent', deleteLine: 'Delete Line',
  upper: 'Uppercase', lower: 'Lowercase', title: 'Title Case', sortAsc: 'Sort Lines Ascending', sortDesc: 'Sort Lines Descending', dedupe: 'Remove Duplicate Lines', trim: 'Trim Trailing Whitespace',
  fold: 'Fold', unfold: 'Unfold', foldAll: 'Fold All', unfoldAll: 'Unfold All',
}, {
  complete: 'Afficher les suggestions', selection: 'Sélection', line: 'Ligne', transform: 'Transformer', folding: 'Repli',
  insertAbove: 'Insérer une ligne au-dessus', insertBelow: 'Insérer une ligne en dessous', join: 'Joindre les lignes', indent: 'Indenter', outdent: 'Désindenter', deleteLine: 'Supprimer la ligne',
  upper: 'Majuscules', lower: 'Minuscules', title: 'Casse de titre', sortAsc: 'Trier les lignes (croissant)', sortDesc: 'Trier les lignes (décroissant)', dedupe: 'Supprimer les lignes en double', trim: 'Supprimer les espaces de fin',
  fold: 'Replier', unfold: 'Déplier', foldAll: 'Tout replier', unfoldAll: 'Tout déplier',
});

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

export function editorMenu(view: EditorView, x: number, y: number): void {
  const hasSel = view.state.selection.ranges.some((r) => !r.empty);
  const c = (cmd: Command) => () => { cmd(view); view.focus(); };
  const cmd = (id: string, o?: Partial<MenuItem>): MenuItem => ({ label: commandLabel(id), run: () => void runCommand(id), ...o });
  const when = (ok: boolean, ...items: MenuItem[]) => (ok ? items : []);
  const ids = (...l: string[]) => l.filter(isEnabled).map((id) => cmd(id));
  const run = ids('run.runFile', 'debug.start', 'debug.toggleBreakpoint');
  const items: MenuItem[] = [
    cmd('edit.cut', { disabled: !isEnabled('edit.cut') }), cmd('edit.copy', { disabled: !isEnabled('edit.copy') }), cmd('edit.paste', { disabled: !isEnabled('edit.paste') }),
    SEP,
    cmd('go.line'), cmd('edit.find'), ...when(hasSel, cmd('sel.allOccurrences')), { label: L('complete'), run: c(startCompletion) },
    cmd('edit.lineComment'), ...when(isEnabled('edit.format'), cmd('edit.format')),
    ...(run.length ? [SEP, ...run] : []),
    SEP,
    { label: L('selection'), run: () => undefined, sub: [cmd('edit.selectAll'), cmd('sel.nextOccurrence'), cmd('sel.line'), cmd('sel.expand'), cmd('go.bracket')] },
    { label: L('line'), run: () => undefined, sub: [
      cmd('sel.copyLineDown'), cmd('sel.copyLineUp'), cmd('sel.moveLineUp'), cmd('sel.moveLineDown'),
      SEP,
      { label: L('insertAbove'), run: c(insertLineAbove) }, { label: L('insertBelow'), run: c(insertBlankLine) }, { label: L('join'), run: () => mapSel(view, joinLines, true) },
      SEP,
      { label: L('indent'), run: c(indentMore) }, { label: L('outdent'), run: c(indentLess) },
      SEP,
      { label: L('deleteLine'), danger: true, run: c(deleteLine) },
    ] },
    { label: L('transform'), run: () => undefined, sub: [
      { label: L('upper'), run: () => mapSel(view, (s) => s.toUpperCase()) }, { label: L('lower'), run: () => mapSel(view, (s) => s.toLowerCase()) }, { label: L('title'), run: () => mapSel(view, titleCase) },
      SEP,
      { label: L('sortAsc'), run: () => mapSel(view, lines((ls) => [...ls].sort((a, b) => a.localeCompare(b))), true) },
      { label: L('sortDesc'), run: () => mapSel(view, lines((ls) => [...ls].sort((a, b) => b.localeCompare(a))), true) },
      { label: L('dedupe'), run: () => mapSel(view, lines((ls) => [...new Set(ls)]), true) },
      { label: L('trim'), run: c(trimTrailing) },
    ] },
    { label: L('folding'), run: () => undefined, sub: [
      { label: L('fold'), run: c(foldCode) }, { label: L('unfold'), run: c(unfoldCode) }, { label: L('foldAll'), run: c(foldAll) }, { label: L('unfoldAll'), run: c(unfoldAll) },
    ] },
  ];
  contextMenu(x, y, items);
}
