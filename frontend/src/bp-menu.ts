// Context menu of the breakpoint gutter (conditions, hit counts, logpoints). Loaded on first right-click.
import type { EditorView } from '@codemirror/view';
import { tx } from './i18n-x';
import { contextMenu, promptDlg, SEP } from './util';
import { edit, listOf, toggleBreakpoint } from './breakpoints';

async function askEdit(view: EditorView, line: number, kind: 'condition' | 'logMessage' | 'hitCondition'): Promise<void> {
  const cur = listOf(view.state).find((b) => b.line === line);
  const label = kind === 'condition' ? tx('dbg.askCond') : kind === 'logMessage' ? tx('dbg.askLog') : tx('dbg.askHit');
  const v = await promptDlg(label, cur?.[kind] ?? ''); if (v == null) return;
  edit(view, line, (b) => ({ ...(b ?? { line }), [kind]: v.trim() || undefined }));
}
export function gutterMenu(view: EditorView, line: number, e: MouseEvent): void {
  const cur = listOf(view.state).find((b) => b.line === line);
  contextMenu(e.clientX, e.clientY, [
    cur ? { label: tx('dbg.removeBp'), run: () => toggleBreakpoint(view, line) } : { label: tx('dbg.addBp'), run: () => toggleBreakpoint(view, line) },
    { label: tx(cur?.condition ? 'dbg.editCond' : 'dbg.addCond'), run: () => void askEdit(view, line, 'condition') },
    { label: tx('dbg.addHit'), run: () => void askEdit(view, line, 'hitCondition') },
    { label: tx(cur?.logMessage ? 'dbg.editLog' : 'dbg.addLog'), run: () => void askEdit(view, line, 'logMessage') },
    ...(cur ? [SEP, { label: tx(cur.disabled ? 'dbg.enableBp' : 'dbg.disableBp'), run: () => edit(view, line, (b) => ({ ...b!, disabled: !b!.disabled || undefined })) }] : []),
  ]);
}

