// Breakpoints and the current execution line, as CodeMirror extensions. Kept small: it ships in the
// initial bundle because the gutter must exist before any debug session; the debugger itself is lazy.
import { StateField, StateEffect, Facet, RangeSet, type Extension, type EditorState } from '@codemirror/state';
import { gutter, GutterMarker, EditorView, Decoration, hoverTooltip, type DecorationSet } from '@codemirror/view';
import { t } from './i18n';
import { store } from './util';

export interface Bp { line: number; condition?: string; hitCondition?: string; logMessage?: string; disabled?: boolean; verified?: boolean }

const all = new Map<string, Bp[]>(Object.entries(store.get<Record<string, Bp[]>>('bp', {})));
const subs = new Set<(path: string) => void>();
/** Called with the file path whenever its breakpoints change (added, moved by an edit, removed…). */
export const onBreakpoints = (f: (path: string) => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const breakpointsOf = (path: string): Bp[] => all.get(path) ?? [];
export const breakpointFiles = () => [...all.keys()].sort();

const same = (a: Bp[], b: Bp[]) => a.length === b.length && a.every((x, i) => { const y = b[i];
  return x.line === y.line && x.condition === y.condition && x.hitCondition === y.hitCondition && x.logMessage === y.logMessage && !!x.disabled === !!y.disabled && x.verified === y.verified; });
function persist(): void {
  const o: Record<string, Bp[]> = {};
  for (const [p, l] of all) o[p] = l.map(({ verified: _v, ...b }) => b);
  store.set('bp', o);
}
function setFile(path: string, list: Bp[], notify = true): void {
  const old = all.get(path) ?? [];
  list = [...list].sort((a, b) => a.line - b.line);
  if (same(old, list)) return;
  if (list.length) all.set(path, list); else all.delete(path);
  persist(); if (notify) subs.forEach((f) => f(path));
}

/** Path of the file shown in an editor state (set per tab; a Compartment lets a rename update it). */
export const filePath = Facet.define<string, string>({ combine: (v) => v[0] ?? '' });

class BpMarker extends GutterMarker {
  constructor(readonly bp: Bp) { super(); }
  eq(o: BpMarker) { return o.bp.condition === this.bp.condition && o.bp.logMessage === this.bp.logMessage && o.bp.hitCondition === this.bp.hitCondition
    && !!o.bp.disabled === !!this.bp.disabled && o.bp.verified === this.bp.verified; }
  toDOM() {
    const s = document.createElement('span');
    const b = this.bp; const kind = b.logMessage ? 'log' : b.condition || b.hitCondition ? 'cond' : '';
    s.className = 'cm-bp' + (kind ? ' ' + kind : '') + (b.disabled ? ' off' : '') + (b.verified === false ? ' unverified' : '');
    s.title = b.logMessage ? t('dbg.bpLog', { msg: b.logMessage }) : b.condition ? t('dbg.bpCond', { cond: b.condition }) : b.hitCondition ? t('dbg.bpHit', { n: b.hitCondition }) : t('dbg.bp');
    return s;
  }
}
class ExecMarker extends GutterMarker { toDOM() { const s = document.createElement('span'); s.className = 'cm-exec-arrow'; return s; } }
const execMarker = new ExecMarker();

const setBps = StateEffect.define<Bp[]>();
const build = (st: EditorState, list: Bp[]) => RangeSet.of(list.filter((b) => b.line >= 1 && b.line <= st.doc.lines)
  .map((b) => new BpMarker(b).range(st.doc.line(b.line).from)), true);
const bpField = StateField.define<RangeSet<BpMarker>>({
  create: (st) => build(st, breakpointsOf(st.facet(filePath))),
  update(set, tr) {
    for (const e of tr.effects) if (e.is(setBps)) return build(tr.state, e.value);
    return tr.docChanged ? set.map(tr.changes) : set;
  },
});
/** Breakpoints as they sit in a state (lines follow the edits). */
export function listOf(st: EditorState): Bp[] {
  const out: Bp[] = []; const seen = new Set<number>();
  for (let c = st.field(bpField).iter(); c.value; c.next()) {
    const line = st.doc.lineAt(c.from).number; if (seen.has(line)) continue; seen.add(line); out.push({ ...c.value.bp, line });
  }
  return out;
}

interface Exec { line: number | null; deco: DecorationSet; mark: RangeSet<GutterMarker> }
const setExec = StateEffect.define<number | null>();
const execLine = Decoration.line({ class: 'cm-exec-line' });
const noExec: Exec = { line: null, deco: Decoration.none, mark: RangeSet.empty };
const execField = StateField.define<Exec>({
  create: () => noExec,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setExec)) {
      const n = e.value; if (n == null || n < 1 || n > tr.state.doc.lines) return noExec;
      const from = tr.state.doc.line(n).from;
      return { line: n, deco: Decoration.set([execLine.range(from)]), mark: RangeSet.of([execMarker.range(from)]) };
    }
    if (!tr.docChanged || v.line == null) return v;
    const deco = v.deco.map(tr.changes), mark = v.mark.map(tr.changes);
    const it = deco.iter(); return it.value ? { line: tr.state.doc.lineAt(it.from).number, deco, mark } : noExec;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
});

let exec: { path: string; line: number } | null = null;

export function edit(view: EditorView, line: number, f: (b: Bp | undefined) => Bp | null): void {
  const list = listOf(view.state).filter((b) => b.line !== line);
  const cur = listOf(view.state).find((b) => b.line === line);
  const next = f(cur); if (next) list.push({ ...next, line, verified: undefined });
  view.dispatch({ effects: setBps.of(list) });
}
export function toggleBreakpoint(view: EditorView, line: number): void { edit(view, line, (b) => b ? null : { line }); }
/** F9 from the keyboard: toggles the breakpoint on the cursor line. */
export function toggleAtCursor(view: EditorView): void { toggleBreakpoint(view, view.state.doc.lineAt(view.state.selection.main.head).number); }

type Hover = (expr: string) => Promise<string | null>;
let hoverProvider: Hover | null = null;
/** The debugger registers how to evaluate an expression while paused (null when not paused). */
export const setHoverProvider = (f: Hover | null) => { hoverProvider = f; };
const hover = hoverTooltip(async (view, pos) => {
  if (!hoverProvider) return null;
  const w = view.state.wordAt(pos); if (!w) return null;
  // extend left over member access: obj.field, a.b.c
  let from = w.from; const line = view.state.doc.lineAt(pos);
  while (from - 2 >= line.from && view.state.sliceDoc(from - 1, from) === '.') {
    const prev = view.state.wordAt(from - 2); if (!prev || prev.to !== from - 1) break; from = prev.from;
  }
  const expr = view.state.sliceDoc(from, w.to); if (!/^[A-Za-z_$][\w$.]*$/.test(expr)) return null;
  const value = await hoverProvider(expr); if (value == null) return null;
  return { pos: from, end: w.to, above: true, create: () => { const d = document.createElement('div'); d.className = 'cm-dbg-hover';
    const k = document.createElement('b'); k.textContent = expr + ' = '; const v = document.createElement('span'); v.textContent = value; d.append(k, v); return { dom: d }; } };
}, { hoverTime: 350 });

const sync = EditorView.updateListener.of((u) => {
  const p = u.state.facet(filePath); if (!p) return;
  if (u.docChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(setBps)))) setFile(p, listOf(u.state));
});

/** Editor extension: breakpoint gutter, execution line, hover values. */
export const debugExtensions: Extension = [
  bpField, execField, sync, hover,
  gutter({
    class: 'cm-bp-gutter',
    markers: (v) => [v.state.field(bpField), v.state.field(execField).mark],
    initialSpacer: () => execMarker,
    domEventHandlers: {
      mousedown: (view, line, e) => { if ((e as MouseEvent).button !== 0) return false; toggleBreakpoint(view, view.state.doc.lineAt(line.from).number); return true; },
      contextmenu: (view, line, e) => { e.preventDefault(); const n = view.state.doc.lineAt(line.from).number, me = e as MouseEvent; void import('./bp-menu').then((m) => m.gutterMenu(view, n, me)); return true; },
    },
  }),
];

/** Brings a view in line with the shared model (call after switching the state of a view). */
export function syncView(view: EditorView): void {
  const p = view.state.facet(filePath); if (!p) return;
  const list = breakpointsOf(p); const effects: StateEffect<unknown>[] = [];
  if (!same(listOf(view.state), list)) effects.push(setBps.of(list));
  const want = exec && exec.path === p ? exec.line : null;
  if (view.state.field(execField).line !== want) effects.push(setExec.of(want));
  if (effects.length) view.dispatch({ effects });
}

let viewOf: () => EditorView | null = () => null;
/** The editor tells this module which view is on screen. */
export const setViewGetter = (f: () => EditorView | null) => { viewOf = f; };

/** Replaces the breakpoints of a file (debug panel: remove, enable, mark verified). */
export function setBreakpoints(path: string, list: Bp[], notify = true): void {
  setFile(path, list, notify);
  const v = viewOf(); if (v && v.state.facet(filePath) === path && !same(listOf(v.state), breakpointsOf(path))) v.dispatch({ effects: setBps.of(breakpointsOf(path)) });
}
/** Shows (or clears, with null) the line where the program is paused. */
export function showExec(path: string | null, line = 0): void {
  exec = path ? { path, line } : null;
  const v = viewOf(); if (v) syncView(v);
}
export function renameBreakpoints(from: string, to: string): void {
  for (const [p, l] of [...all]) if (p === from || p.startsWith(from + '/')) { all.delete(p); all.set(to + p.slice(from.length), l); }
  persist();
}
