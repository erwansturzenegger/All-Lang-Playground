import { api, ApiError, errText, type SessionInfo } from '../api';
import { t } from '../i18n';
import { state, on, refreshSessions, langName } from '../state';
import type { SessionTerm } from '../terminal';
import { h, icon, fmtMB, toast, store, confirmDlg, contextMenu, SEP, type MenuItem } from '../util';
import { commandKeys, commandLabel } from '../commands';
import { keyLabel } from '../platform';
import { ibtn, tip } from './ui';

interface V { info: SessionInfo; term: SessionTerm | null; conn: boolean; done?: boolean }
const views = new Map<string, V>();
let root: HTMLElement, tabsEl: HTMLElement, body: HTMLElement, infoEl: HTMLElement, actions: HTMLElement;
let activeId: string | null = store.get('bottom.active', null);
let collapsed = store.get('bottom.collapsed', true);
let maximized = store.get('bottom.max', false); let maxBtn: HTMLButtonElement; let emptyEl: HTMLElement;
let known = new Set<string>(store.get<string[]>('bottom.open', []));
let first = true;
let onLayout: () => void = () => undefined;

const dotOf = (s: SessionInfo) => s.state === 'running' ? 'running' : s.state === 'exited' && s.exitCode === 0 ? 'ok' : 'bad';
const stateText = (s: SessionInfo) => s.state === 'running' ? t('sess.running') : s.state === 'exited' ? t('sess.exited', { code: s.exitCode }) : s.state === 'killed' ? t('sess.killed') : s.state === 'oom' ? t('sess.oom') : t('sess.error');

export const isCollapsed = () => collapsed;
export function setCollapsed(c: boolean): void {
  collapsed = c; store.set('bottom.collapsed', c); document.getElementById('app')?.classList.toggle('bottom-collapsed', c);
  syncVisible(); onLayout();
  if (!c) views.get(activeId ?? '')?.term?.focus();
}
export const toggleBottom = () => setCollapsed(!collapsed);
export const isMaximized = () => maximized;
export function setMaximized(m: boolean): void {
  maximized = m; store.set('bottom.max', m); document.getElementById('app')?.classList.toggle('bottom-max', m); syncMax();
  if (m && collapsed) setCollapsed(false); else onLayout();
}
function syncMax(): void {
  if (!maxBtn) return; const l = t(maximized ? 'pn.restore' : 'pn.maximize'); maxBtn.title = l; maxBtn.setAttribute('aria-label', l); maxBtn.setAttribute('aria-pressed', String(maximized));
}
function syncVisible(): void { for (const [id, v] of views) v.term?.setVisible(!collapsed && id === activeId); }

function syncEmpty(): void { emptyEl?.classList.toggle('hidden', views.size > 0); }
function persist(): void { store.set('bottom.open', [...views.keys()]); store.set('bottom.active', activeId); }

export function openSession(info: SessionInfo, focus = true): void {
  let v = views.get(info.id);
  if (!v) {
    const nv: V = v = { info, term: null, conn: false }; views.set(info.id, nv);
    void import('../terminal').then(({ SessionTerm }) => {
      if (views.get(info.id) !== nv) return;
      const term = new SessionTerm(info.id, info.cwd, () => void refreshSessions(), (ok) => { nv.conn = ok; renderInfo(); });
      term.el.classList.toggle('hidden', info.id !== activeId); body.append(term.el); nv.term = term; if (nv.done) term.markDone(); syncVisible();
      if (info.id === activeId && !collapsed) term.focus();
    });
  } else v.info = info;
  known.add(info.id); syncEmpty();
  if (focus) { activeId = info.id; setCollapsed(false); }
  select(activeId ?? info.id, false); persist();
}
function select(id: string, f = true): void {
  activeId = id;
  for (const [k, v] of views) v.term?.el.classList.toggle('hidden', k !== id);
  syncVisible(); renderTabs(); renderInfo(); persist(); if (f && !collapsed) views.get(id)?.term?.focus();
}
export function closeSessionView(id: string, forget = true): void {
  const v = views.get(id); if (!v) return;
  v.term?.dispose(); views.delete(id); known.delete(id);
  if (forget) void api.forget(id).catch(() => undefined);
  if (activeId === id) activeId = [...views.keys()].pop() ?? null;
  syncEmpty(); if (activeId) select(activeId); else { renderTabs(); renderInfo(); persist(); }
}
export async function newTerminal(lang = 'core', cwd = '', version?: string): Promise<void> {
  try { const s = await api.createSession({ kind: 'term', lang, cwd, version, cols: 100, rows: 24 }); openSession(s); await refreshSessions(); }
  catch (e) { handleSessionErr(e, lang, version); }
}
export function handleSessionErr(e: unknown, lang: string, version?: string): void {
  if (e instanceof ApiError && e.status === 409) { toast(t('toast.notInstalled', { name: langName(lang) + (version ? ' ' + version : '') }), 'err'); void import('./langs').then((m) => m.offerInstall(lang, version)); }
  else toast(errText(e), 'err');
}
/** Terminal > New Terminal With: installed languages and versions, flat. */
export function terminalItems(dir = ''): MenuItem[] {
  const out: MenuItem[] = [{ label: t('pn.termCore'), run: () => void newTerminal('core', dir) }];
  for (const l of state.langs) {
    if (l.id === 'core') continue;
    if (l.versions) for (const v of l.versions) { if (v.installed) out.push({ label: t('pn.langVersion', { name: l.name, version: v.version }), run: () => void newTerminal(l.id, dir, v.version) }); }
    else if (l.installed) out.push({ label: l.name, run: () => void newTerminal(l.id, dir) });
  }
  return out;
}
function langMenu(btn: HTMLElement): void { const r = btn.getBoundingClientRect(); contextMenu(r.left, r.bottom + 2, terminalItems('')); }
function rename(v: V, label: HTMLElement): void {
  const inp = h('input', { class: 'tren', value: v.info.title || '', spellcheck: 'false', 'aria-label': t('tab.rename'), onClick: (e: Event) => e.stopPropagation(), onDblclick: (e: Event) => e.stopPropagation() });
  let done = false; const end = (ok: boolean) => { if (done) return; done = true; const n = inp.value.trim();
    if (ok && n && n !== v.info.title) void api.renameSession(v.info.id, n).then((s) => { v.info = s; renderTabs(); void refreshSessions(); }).catch((e: unknown) => { toast(errText(e), 'err'); renderTabs(); }); else renderTabs(); };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
  inp.addEventListener('blur', () => end(true)); label.replaceWith(inp); inp.focus(); inp.select();
}

function tlabel(v: V): HTMLElement { const l = h('span', { class: 'tl', onDblclick: (e: Event) => { e.stopPropagation(); rename(v, l); } }, v.info.title || v.info.command || v.info.id); return l; }
const stop = (id: string) => void api.kill(id).then(refreshSessions).catch((e: unknown) => toast(errText(e), 'err'));
function tabMenu(e: MouseEvent, v: V): void {
  e.preventDefault(); const s = v.info; const run = s.state === 'running';
  contextMenu(e.clientX, e.clientY, [{ label: commandLabel('term.rename'), run: () => { select(s.id); const l = tabsEl.querySelector<HTMLElement>('.btab.active .tl'); if (l) rename(v, l); } },
    { label: commandLabel('term.restart'), run: () => void restart(s) }, { label: t('sess.close'), run: () => void closeSess(s) },
    ...(run ? [SEP, { label: commandLabel('term.kill'), danger: true, run: () => stop(s.id) }] : [])]);
}
function renderTabs(): void {
  tabsEl.replaceChildren(...[...views.values()].map((v) => {
    const s = v.info; const on = s.id === activeId;
    return h('div', { class: 'btab' + (on ? ' active' : ''), role: 'tab', tabindex: on ? '0' : '-1', 'aria-selected': String(on), title: `${s.command || t('sess.shell')} (${s.id}) · ${t('tab.rename')}`,
      onClick: () => { select(s.id); if (collapsed) setCollapsed(false); },
      onKeydown: (e: KeyboardEvent) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter') select(s.id); else if (e.key === 'F2') { const l = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('.tl'); if (l) rename(v, l); } else if (e.key === 'Delete') void closeSess(s); },
      onAuxclick: (e: MouseEvent) => { if (e.button === 1) { e.preventDefault(); void closeSess(s); } }, onContextmenu: (e: MouseEvent) => tabMenu(e, v) },
    h('span', { class: 'state-dot ' + dotOf(s), title: stateText(s) }), tlabel(v), h('span', { class: 'tver' }, `${s.lang}${s.version ? '@' + s.version : ''}`),
    h('button', { class: 'icon-btn sm btab-x', type: 'button', title: t('sess.close'), 'aria-label': t('sess.close'), tabindex: '-1', onClick: (e: Event) => { e.stopPropagation(); void closeSess(s); } }, icon('x', 12)));
  }));
}
function renderInfo(): void {
  const v = views.get(activeId ?? '');
  if (!v) { infoEl.textContent = t('sess.none'); actions.replaceChildren(); return; }
  const s = v.info; const lim = s.memLimitMB ? ` / ${s.memLimitMB} ${t('unit.mb')}` : '';
  infoEl.textContent = `${langName(s.lang)} · ${stateText(s)}${s.state === 'running' ? ` · ${fmtMB(s.rssBytes)}${lim} · ${s.cpuPct.toFixed(0)}%` : s.peakRssBytes ? ` · ${t('sess.peak')} ${fmtMB(s.peakRssBytes)}` : ''}${v.conn || s.state !== 'running' ? '' : ` · ${t('sess.wsDown')}`}`;
  actions.replaceChildren(
    ...(s.state === 'running' ? [ibtn('stop', tip('term.kill'), () => stop(s.id), 'danger')] : []),
    ibtn('restart', tip('term.restart'), () => void restart(s)), ibtn('format', tip('term.clear'), () => clearActive()));
}
export const activeSession = (): SessionInfo | null => views.get(activeId ?? '')?.info ?? null;
export const clearActive = () => views.get(activeId ?? '')?.term?.clear();
export function killActive(): void { const s = activeSession(); if (s?.state === 'running') stop(s.id); }
export function restartActive(): void { const s = activeSession(); if (s) void restart(s); }
export function renameActive(): void {
  if (!activeSession()) return; if (collapsed) setCollapsed(false);
  const v = views.get(activeId!); const l = tabsEl.querySelector<HTMLElement>('.btab.active .tl'); if (v && l) rename(v, l);
}
async function closeSess(s: SessionInfo): Promise<void> {
  if (s.state === 'running' && !await confirmDlg(t('confirm.killSession'), t('sess.killClose'), true)) return;
  closeSessionView(s.id);
}
export async function restart(s: SessionInfo): Promise<SessionInfo | null> {
  try { const n = await api.restart(s.id); closeSessionView(s.id, false); openSession(n); await refreshSessions(); return n; } catch (e) { toast(errText(e), 'err'); return null; }
}
const runMap = new Map<string, string>();
export const setRun = (p: string, id: string) => { runMap.set(p, id); };
export function sessionForRun(path: string): SessionInfo | undefined { const id = runMap.get(path); return state.sessions.find((s) => s.id === id && s.state === 'running'); }

export function mountBottom(el: HTMLElement, layout: () => void): void {
  onLayout = layout; root = el; root.classList.add('bottom');
  tabsEl = h('div', { class: 'btabs', role: 'tablist', 'aria-label': t('pn.sessions') }); infoEl = h('div', { class: 'binfo' }); actions = h('div', { class: 'bact' });
  emptyEl = h('div', { class: 'bempty' }, h('div', { class: 'es-t' }, t('pn.noTerm')), h('div', { class: 'es-h' }, t('pn.noTermHint')),
    h('button', { class: 'btn', type: 'button', onClick: () => void newTerminal() }, icon('term', 14), commandLabel('term.new')));
  body = h('div', { class: 'bbody' }, emptyEl);
  const plus = ibtn('plus', tip('term.new'), () => void newTerminal()); const chev = ibtn('chevdown', t('pn.newTermWith'), () => langMenu(chev), 'bchev'); chev.setAttribute('aria-haspopup', 'menu');
  maxBtn = ibtn('fullscreen', t('pn.maximize'), () => setMaximized(!maximized));
  const hide = ibtn('down', t('pn.hide') + (commandKeys('view.panel') ? ` (${keyLabel(commandKeys('view.panel'))})` : ''), () => toggleBottom());
  const head = h('div', { class: 'bhead' }, tabsEl, plus, chev, h('div', { class: 'grow' }), infoEl, actions, maxBtn, hide);
  root.append(head, body); syncMax(); syncEmpty();
  const app = document.getElementById('app'); app?.classList.toggle('bottom-collapsed', collapsed); app?.classList.toggle('bottom-max', maximized);
  head.addEventListener('dblclick', (e) => { if (e.target === e.currentTarget) toggleBottom(); });
  on('sessions', sync); on('langs', renderInfo); renderTabs(); renderInfo();
}
function sync(): void {
  const byId = new Map(state.sessions.map((s) => [s.id, s]));
  if (first) { // initial adoption: reopen what was open + running sessions
    first = false;
    const order = [...known]; const idx = (id: string) => { const i = order.indexOf(id); return i < 0 ? 1e9 : i; };
    for (const s of [...state.sessions].sort((a, b) => idx(a.id) - idx(b.id))) if (known.has(s.id) || s.state === 'running') openSession(s, false);
    if (activeId && !views.has(activeId)) activeId = views.keys().next().value ?? null;
    if (activeId) select(activeId, false);
  }
  let sig = false;
  for (const [id, v] of [...views]) {
    const s = byId.get(id);
    if (!s) { closeSessionView(id, false); continue; }
    if (s.state !== v.info.state || s.title !== v.info.title || s.exitCode !== v.info.exitCode) sig = true;
    v.info = s; if (s.state !== 'running') { v.done = true; v.term?.markDone(); }
  }
  if (sig) renderTabs(); renderInfo();
}
export const sessionCount = () => views.size;
