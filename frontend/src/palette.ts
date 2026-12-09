// Quick open (files), command palette and generic quick pick, on one small list engine.
import { api } from './api';
import { t, type Key } from './i18n';
import { h, icon, debounce, basename, dirname, fileBadge, store } from './util';
import { keyLabel } from './platform';
import { COMMANDS, commandKeys, commandLabel, isBound, isEnabled, runCommand, keyboardOwner } from './commands';
import { openFile, tabs, getView, active } from './editor';
import { recentFiles } from './recent';
import { EditorView } from '@codemirror/view';

export interface Cmd { id: string; label: string; keys?: string; run: () => void }
interface Row { key: string; label: string; match?: number[]; detail?: string; right?: string; badge?: string; icon?: string; checked?: boolean; run: () => void }
interface Cfg { placeholder: (v: string) => string; title?: string; value?: string; rows: (v: string) => Row[] | Promise<Row[]>; wait?: number; onClose?: (accepted: boolean) => void }
let closeCur: (() => void) | null = null;

/** Fuzzy subsequence match: matched indexes and a score (consecutive and word-start hits score higher), or null. */
function fuzzy(q: string, s: string): { idx: number[]; score: number } | null {
  q = q.toLowerCase().replace(/\s+/g, ''); if (!q) return { idx: [], score: 0 };
  const l = s.toLowerCase(); const sub = l.indexOf(q);
  if (sub >= 0) return { idx: [...q].map((_, i) => sub + i), score: 100 - sub + (sub === 0 || /\W/.test(l[sub - 1]) ? 20 : 0) };
  // each matched character continues the previous match or starts a word (camelCase counts),
  // so "run" finds "Run Current File" but not the scattered letters of "Playground"
  const start = (i: number) => i === 0 || /[\W_]/.test(l[i - 1]) || (s[i] !== l[i] && s[i - 1] === l[i - 1]);
  const idx: number[] = []; let p = 0, score = 0;
  for (const c of q) {
    let i = -1;
    if (idx.length && l[p] === c) i = p;
    else for (let k = l.indexOf(c, p); k >= 0; k = l.indexOf(c, k + 1)) if (start(k)) { i = k; break; }
    if (i < 0) return null;
    score += 1 + (idx.length && i === p ? 3 : 0) + (start(i) ? 4 : 0);
    idx.push(i); p = i + 1;
  }
  return { idx, score: score - idx[0] * 0.05 };
}
const hl = (text: string, idx: number[] = []): (Node | string)[] => {
  if (!idx.length) return [text]; const out: (Node | string)[] = []; const on = new Set(idx); let i = 0;
  while (i < text.length) { let j = i; const m = on.has(i); while (j < text.length && on.has(j) === m) j++; out.push(m ? h('b', { class: 'm' }, text.slice(i, j)) : text.slice(i, j)); i = j; }
  return out;
};

function show(cfg: Cfg): void {
  closeCur?.();
  const prev = document.activeElement as HTMLElement | null; const uid = 'pal' + Date.now();
  let rows: Row[] = []; let sel = 0; let seq = 0; let accepted = false; let query = false;
  const inp = h('input', { class: 'pal-in', spellcheck: 'false', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': uid, 'aria-autocomplete': 'list', 'aria-label': cfg.title ?? cfg.placeholder(cfg.value ?? '') });
  inp.value = cfg.value ?? ''; inp.placeholder = cfg.placeholder(inp.value);
  const list = h('div', { class: 'pal-list', role: 'listbox', id: uid });
  const box = h('div', { class: 'palette material' }, cfg.title ? h('div', { class: 'pal-title' }, cfg.title) : null, inp, list);
  const scrim = h('div', { class: 'pal-scrim', onMousedown: (e: Event) => { if (e.target === scrim) close(); } }, box);
  const close = () => {
    if (closeCur !== close) return; closeCur = null; keyboardOwner.busy = false; scrim.remove();
    if (prev?.isConnected) prev.focus({ preventScroll: true }); cfg.onClose?.(accepted);
  };
  const accept = (r: Row | undefined) => { if (!r) return; accepted = true; close(); r.run(); };
  const mark = () => {
    list.querySelector('.sel')?.classList.remove('sel'); const el = list.children[sel] as HTMLElement | undefined;
    el?.classList.add('sel'); inp.setAttribute('aria-activedescendant', el?.id ?? ''); el?.scrollIntoView({ block: 'nearest' });
  };
  const paint = () => {
    list.classList.toggle('q', query);
    list.replaceChildren(...rows.map((r, i) => h('div', { class: 'pi' + (i === sel ? ' sel' : ''), id: uid + '-' + i, role: 'option', 'aria-selected': String(i === sel),
      onMousedown: (e: Event) => { e.preventDefault(); accept(r); }, onMousemove: () => { if (sel !== i) { sel = i; mark(); } } },
    rows.some((x) => x.checked !== undefined) ? h('span', { class: 'pi-ck' }, r.checked ? icon('check', 12) : null) : null,
    r.badge ? fileBadge(r.badge) : r.icon ? h('span', { class: 'pi-ic' }, icon(r.icon, 14)) : null,
    h('span', { class: 'pi-t' }, hl(r.label, r.match)), r.detail ? h('span', { class: 'pi-d' }, r.detail) : null, r.right ? h('kbd', { class: 'pi-r' }, r.right) : null)));
    if (!rows.length) list.append(h('div', { class: 'pal-empty' }, t('common.noResults')));
    mark();
  };
  const upd = async () => {
    const v = inp.value; const my = ++seq; inp.placeholder = cfg.placeholder(v); query = !!v.replace(/^[>:]/, '').trim();
    let r: Row[]; try { r = await cfg.rows(v); } catch { r = []; }
    if (my !== seq) return; rows = r.slice(0, 100); sel = 0; paint();
  };
  const slow = debounce(() => void upd(), cfg.wait ?? 0);
  inp.addEventListener('input', () => { if (cfg.wait) slow(); else void upd(); });
  inp.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, rows.length - 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); mark(); }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); sel = Math.max(0, Math.min(rows.length - 1, sel + (e.key === 'PageDown' ? 8 : -8))); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); accept(rows[sel]); }
    else if (e.key === 'Tab') e.preventDefault();
  });
  inp.addEventListener('blur', () => setTimeout(close, 0));
  closeCur = close; keyboardOwner.busy = true;
  document.body.append(scrim); inp.focus(); void upd();
}

// ---- commands ----
const RECENT_KEY = 'cmd.recent';
const commandRows = (q: string): Row[] => {
  const rec = store.get<string[]>(RECENT_KEY, []);
  const defs = COMMANDS.filter((c) => c.id !== 'view.palette' && isBound(c.id) && isEnabled(c.id));
  const all = defs.map((c) => ({ c, name: `${t(('cat.' + c.cat) as Key)}: ${commandLabel(c.id)}`, r: rec.indexOf(c.id) }));
  const scored = all.map((x) => ({ ...x, m: fuzzy(q, x.name) })).filter((x) => x.m);
  scored.sort((a, b) => q.trim() ? b.m!.score - a.m!.score || (a.r < 0 ? 99 : a.r) - (b.r < 0 ? 99 : b.r) : (a.r < 0 ? 99 : a.r) - (b.r < 0 ? 99 : b.r));
  return scored.map(({ c, name, m }): Row => ({ key: c.id, label: name, match: m!.idx, right: keyLabel(commandKeys(c.id)) || undefined,
    run: () => { store.set(RECENT_KEY, [c.id, ...rec.filter((x) => x !== c.id)].slice(0, 8)); runCommand(c.id); } }));
};

// ---- files ----
const fileRow = (p: string, q = ''): Row => { const b = basename(p); return { key: p, label: b, match: q ? fuzzy(q, b)?.idx : undefined, detail: dirname(p), badge: b, run: () => void openFile(p) }; };
const openTabPaths = () => tabs.filter((x) => x.kind === 'file').map((x) => x.path);
async function fileRows(q: string): Promise<Row[]> {
  if (!q.trim()) { const open = openTabPaths(); return [...open, ...recentFiles().filter((p) => !open.includes(p))].map((p) => fileRow(p)); }
  return (await api.search(q, 100)).map((p) => fileRow(p, q));
}
function gotoLine(n: number): void {
  const v = getView(); if (!active || active.kind !== 'file') return;
  const line = v.state.doc.line(Math.max(1, Math.min(n, v.state.doc.lines)));
  v.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) }); v.focus();
}
const lineRows = (v: string): Row[] => {
  const n = parseInt(v.slice(1), 10);
  if (!active || active.kind !== 'file') return [{ key: 'l', label: t('qp.noEditor'), run: () => undefined }];
  return [{ key: 'l', label: Number.isFinite(n) ? t('qp.goLine', { n }) : t('qp.lineHint'), run: () => { if (Number.isFinite(n)) gotoLine(n); } }];
};

function open(value: string): void {
  show({ value, wait: 0, placeholder: (v) => v.startsWith('>') ? t('qp.cmds') : v.startsWith(':') ? t('qp.lineHint') : t('qp.files'),
    rows: (v) => v.startsWith('>') ? commandRows(v.slice(1)) : v.startsWith(':') ? lineRows(v) : fileRows(v) });
}
export const quickOpen = (): void => open('');
/** Command palette; the optional list is the legacy form (a plain pick list). */
export function commandPalette(cmds?: Cmd[]): void { if (cmds) pickFrom(cmds); else open('>'); }
export function pickFrom(cmds: Cmd[]): void {
  void quickPick(cmds.map((c) => ({ label: c.label, description: c.keys, value: c })), { placeholder: t('palette.placeholder') }).then((c) => c?.run());
}

export interface PickItem<T> { label: string; detail?: string; description?: string; value: T; icon?: string; checked?: boolean }
/** Generic list picker: resolves with the chosen value, or null when dismissed. */
export function quickPick<T>(items: PickItem<T>[], opts: { placeholder: string; title?: string }): Promise<T | null> {
  return new Promise((ok) => {
    let done = false; const fin = (v: T | null) => { if (!done) { done = true; ok(v); } };
    show({ placeholder: () => opts.placeholder, title: opts.title, onClose: () => fin(null),
      rows: (q) => items.map((it) => ({ it, m: fuzzy(q, it.label + (it.detail ? ' ' + it.detail : '')) })).filter((x) => x.m).sort((a, b) => b.m!.score - a.m!.score)
        .map(({ it, m }): Row => ({ key: it.label, label: it.label, match: m!.idx.filter((i) => i < it.label.length), detail: it.detail, right: it.description, icon: it.icon, checked: it.checked, run: () => fin(it.value) })) });
  });
}
