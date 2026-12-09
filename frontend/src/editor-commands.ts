// Editor-area commands (file.*, edit.*, sel.*, go.*, view.wordWrap / zoom). Owner: editor area.
// Editing commands act on the focused text field when there is one (find box, rename field…) and on the code editor otherwise.
import type { EditorView, Command } from '@codemirror/view';
import { undo, redo, selectAll, toggleComment, toggleBlockComment, copyLineDown, copyLineUp, moveLineUp, moveLineDown, selectLine, selectParentSyntax,
  cursorMatchingBracket, undoDepth, redoDepth, deleteLine } from '@codemirror/commands';
import { bindCommands } from './commands';
import { prefs, setPref, prefDefault } from './prefs';
import { toast } from './util';
import { defineDict } from './i18n';
import { keyLabel } from './platform';
import { active, tabs, getView, save, saveAll, closeTab, closeOthers, closeAll, nextTab, reloadFromDisk, loadExtras } from './editor';
import { canFormat, formatPaths } from './format';

const L = defineDict({ denied: 'Clipboard access was denied by the browser: use {key} instead.' }, { denied: 'Le navigateur a refusé l’accès au presse-papiers : utilisez {key}.' });
const hasFile = () => active?.kind === 'file';
const text = (e: Element | null): e is HTMLInputElement | HTMLTextAreaElement => (e instanceof HTMLInputElement && /^(text|search|url|email|tel|password|number)$/.test(e.type)) || e instanceof HTMLTextAreaElement;

// Menus take the focus away from the field or editor the user was in: remember where the caret was.
let last: HTMLElement | null = null;
document.addEventListener('focusin', (e) => {
  const n = e.target as HTMLElement;
  if (text(n) || n.closest?.('.cm-content,.xterm')) last = n; else if (!n.closest?.('button,[role=menu],[role=menuitem],[role=dialog],dialog')) last = null;
}, true);
type Target = { field: HTMLInputElement | HTMLTextAreaElement } | { view: EditorView } | null;
function target(): Target {
  const a = document.activeElement as HTMLElement | null;
  const n: HTMLElement | null = a && (text(a) || a.closest('.cm-content,.xterm')) ? a : last?.isConnected ? last : null;
  if (n?.closest('.xterm')) return null;
  if (n && text(n)) return { field: n };
  return hasFile() ? { view: getView() } : null;
}
const inView = (f: (v: EditorView) => unknown) => () => { const v = hasFile() ? getView() : null; if (v) { f(v); v.focus(); } };
const cm = (c: Command) => inView((v) => c(v));
const lazy = (f: (m: Awaited<ReturnType<typeof loadExtras>>, v: EditorView) => unknown) => inView((v) => { void loadExtras().then((m) => { f(m, v); v.focus(); }); });

async function clip(v: EditorView, cut: boolean): Promise<void> {
  const st = v.state; const lineMode = st.selection.ranges.every((r) => r.empty);
  const out = lineMode ? [...new Set(st.selection.ranges.map((r) => st.doc.lineAt(r.head).number))].map((n) => st.doc.line(n).text).join('\n') + '\n'
    : st.selection.ranges.filter((r) => !r.empty).map((r) => st.sliceDoc(r.from, r.to)).join(st.lineBreak);
  try { await navigator.clipboard.writeText(out); } catch { toast(L('denied', { key: keyLabel(cut ? 'Mod+X' : 'Mod+C') }), 'err'); return; }
  if (cut) { if (lineMode) deleteLine(v); else v.dispatch(v.state.replaceSelection(''), { userEvent: 'delete.cut' }); }
  v.focus();
}
async function pasteInto(t: NonNullable<Target>): Promise<void> {
  let s: string; try { s = await navigator.clipboard.readText(); } catch { toast(L('denied', { key: keyLabel('Mod+V') }), 'err'); return; }
  if ('field' in t) { t.field.focus(); document.execCommand('insertText', false, s); }
  else { t.view.dispatch(t.view.state.replaceSelection(s), { userEvent: 'input.paste', scrollIntoView: true }); t.view.focus(); }
}
/** Undo, redo, cut, copy, select all: native behaviour of the focused field, or the editor's own commands. */
const native = (cmd: 'undo' | 'redo' | 'cut' | 'copy' | 'selectAll', cmView: (v: EditorView) => unknown) => () => {
  const t = target(); if (!t) return;
  if ('field' in t) { t.field.focus(); document.execCommand(cmd); } else cmView(t.view);
};
const zoom = (d: number) => () => setPref('editorFontSize', d === 0 ? prefDefault('editorFontSize') : Math.min(32, Math.max(9, prefs.editorFontSize + d)));
const sel = (c: Command) => ({ run: cm(c), enabled: hasFile });
const file = { enabled: hasFile };

export function installEditorCommands(): void {
  bindCommands({
    'file.save': { run: () => void save(), ...file },
    'file.saveAll': { run: () => void saveAll(), enabled: () => tabs.some((x) => x.dirty) },
    'file.autoSave': { run: () => setPref('autoSave', !prefs.autoSave), checked: () => prefs.autoSave },
    'file.revert': { run: async () => {
      const tab = active; if (tab?.kind !== 'file') return;
      if (tab.dirty) { const { confirmRevert } = await import('./editor-ui'); if (!await confirmRevert(tab.title)) return; }
      await reloadFromDisk(tab.path, true);
    }, ...file },
    'file.closeTab': { run: () => { if (active) void closeTab(active); }, enabled: () => !!active },
    'file.closeOthers': { run: () => void closeOthers(), enabled: () => tabs.length > 1 },
    'file.closeAll': { run: () => void closeAll(), enabled: () => tabs.length > 0 },

    'edit.undo': { run: native('undo', (v) => { undo(v); v.focus(); }), enabled: () => { const t = target(); return !!t && ('field' in t || undoDepth(t.view.state) > 0); } },
    'edit.redo': { run: native('redo', (v) => { redo(v); v.focus(); }), enabled: () => { const t = target(); return !!t && ('field' in t || redoDepth(t.view.state) > 0); } },
    'edit.cut': { run: native('cut', (v) => void clip(v, true)), enabled: () => !!target() },
    'edit.copy': { run: native('copy', (v) => void clip(v, false)), enabled: () => !!target() },
    'edit.paste': { run: () => { const t = target(); if (t) void pasteInto(t); }, enabled: () => !!target() && !!navigator.clipboard?.readText },
    'edit.selectAll': { run: native('selectAll', (v) => { selectAll(v); v.focus(); }), enabled: () => !!target() },
    'edit.find': { run: lazy((m, v) => m.find(v)), ...file },
    'edit.replace': { run: lazy((m, v) => m.replace(v)), ...file },
    'edit.lineComment': sel(toggleComment), 'edit.blockComment': sel(toggleBlockComment),
    'edit.format': { run: () => { if (active?.kind === 'file') void formatPaths([active.path]); }, enabled: () => active?.kind === 'file' && canFormat([{ path: active.path, dir: false }]) },

    'sel.expand': sel(selectParentSyntax), 'sel.line': sel(selectLine),
    'sel.nextOccurrence': { run: lazy((m, v) => m.selectNextOccurrence(v)), ...file }, 'sel.allOccurrences': { run: lazy((m, v) => m.selectSelectionMatches(v)), ...file },
    'sel.copyLineUp': sel(copyLineUp), 'sel.copyLineDown': sel(copyLineDown), 'sel.moveLineUp': sel(moveLineUp), 'sel.moveLineDown': sel(moveLineDown),

    'go.line': { run: lazy((m, v) => m.gotoLine(v)), ...file }, 'go.bracket': sel(cursorMatchingBracket),
    'go.nextTab': { run: () => nextTab(1), enabled: () => tabs.length > 1 }, 'go.prevTab': { run: () => nextTab(-1), enabled: () => tabs.length > 1 },

    'view.wordWrap': { run: () => setPref('wordWrap', !prefs.wordWrap), checked: () => prefs.wordWrap },
    'view.zoomIn': zoom(1), 'view.zoomOut': zoom(-1), 'view.zoomReset': zoom(0),
  });
}
