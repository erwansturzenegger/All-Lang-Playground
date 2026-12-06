import { api, ApiError, errText, type SessionInfo } from '../api';
import { t } from '../i18n';
import { state, on, refreshSessions, langName } from '../state';
import type { SessionTerm } from '../terminal';
import { h, icon, iconBtn, fmtMB, toast, store, confirmDlg } from '../util';

interface V { info: SessionInfo; term: SessionTerm | null; conn: boolean; done?: boolean }
const views = new Map<string, V>();
let root: HTMLElement, tabsEl: HTMLElement, body: HTMLElement, infoEl: HTMLElement, actions: HTMLElement;
let activeId: string | null = store.get('bottom.active', null);
let collapsed = store.get('bottom.collapsed', true);
let known = new Set<string>(store.get<string[]>('bottom.open', []));
let first = true;
let onLayout: () => void = () => undefined;

const glyph = (s: SessionInfo) => s.state === 'running' ? ['●', 'run'] : s.state === 'exited' ? (s.exitCode === 0 ? ['✓', 'ok'] : ['✗', 'bad']) : s.state === 'oom' ? ['OOM', 'bad'] : s.state === 'killed' ? ['✗', 'bad'] : ['!', 'bad'];
const stateText = (s: SessionInfo) => s.state === 'running' ? t('sess.running') : s.state === 'exited' ? t('sess.exited', { code: s.exitCode }) : s.state === 'killed' ? t('sess.killed') : s.state === 'oom' ? t('sess.oom') : t('sess.error');

export const isCollapsed = () => collapsed;
export function setCollapsed(c: boolean): void {
  collapsed = c; store.set('bottom.collapsed', c); document.getElementById('app')?.classList.toggle('bottom-collapsed', c);
  syncVisible(); onLayout();
  if (!c) views.get(activeId ?? '')?.term?.focus();
}
export const toggleBottom = () => setCollapsed(!collapsed);
function syncVisible(): void { for (const [id, v] of views) v.term?.setVisible(!collapsed && id === activeId); }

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
  known.add(info.id);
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
  if (activeId) select(activeId); else { renderTabs(); renderInfo(); persist(); }
}
export async function newTerminal(lang = 'core', cwd = '', version?: string): Promise<void> {
  try { const s = await api.createSession({ kind: 'term', lang, cwd, version, cols: 100, rows: 24 }); openSession(s); await refreshSessions(); }
  catch (e) { handleSessionErr(e, lang, version); }
}
export function handleSessionErr(e: unknown, lang: string, version?: string): void {
  if (e instanceof ApiError && e.status === 409) { toast(t('toast.notInstalled', { name: langName(lang) + (version ? ' ' + version : '') }), 'err'); void import('./langs').then((m) => m.offerInstall(lang, version)); }
  else toast(errText(e), 'err');
}
function termMenu(ev: MouseEvent): void {
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); void import('./termmenu').then((m) => m.terminalHere(r.left, r.bottom + 2, ''));
}
function rename(v: V, label: HTMLElement): void {
  const inp = h('input', { class: 'tren', value: v.info.title || '', spellcheck: 'false', 'aria-label': t('tab.rename'), onClick: (e: Event) => e.stopPropagation(), onDblclick: (e: Event) => e.stopPropagation() });
  let done = false; const end = (ok: boolean) => { if (done) return; done = true; const n = inp.value.trim();
    if (ok && n && n !== v.info.title) void api.renameSession(v.info.id, n).then((s) => { v.info = s; renderTabs(); void refreshSessions(); }).catch((e: unknown) => { toast(errText(e), 'err'); renderTabs(); }); else renderTabs(); };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') end(false); });
  inp.addEventListener('blur', () => end(true)); label.replaceWith(inp); inp.focus(); inp.select();
}

function tlabel(v: V): HTMLElement { const l = h('span', { class: 'tl', onDblclick: (e: Event) => { e.stopPropagation(); rename(v, l); } }, v.info.title || v.info.command || v.info.id); return l; }
function renderTabs(): void {
  tabsEl.replaceChildren(...[...views.values()].map((v) => {
    const [g, c] = glyph(v.info);
    return h('div', { class: 'btab' + (v.info.id === activeId ? ' active' : ''), role: 'tab', tabindex: '0', 'aria-selected': String(v.info.id === activeId), title: `${v.info.command || t('sess.shell')} (${v.info.id}) · ${t('tab.rename')}`,
      onClick: () => { select(v.info.id); if (collapsed) setCollapsed(false); },
      onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') select(v.info.id); },
      onAuxclick: (e: MouseEvent) => { if (e.button === 1) closeSessionView(v.info.id); } },
    h('span', { class: 'sg ' + c }, g), tlabel(v), h('span', { class: 'tver' }, `${v.info.lang}${v.info.version ? '@' + v.info.version : ''}`),
    h('button', { class: 'tx', 'aria-label': t('common.close'), tabindex: '-1', onClick: (e: Event) => { e.stopPropagation(); closeSessionView(v.info.id); } }, icon('x', 12)));
  }));
}
function renderInfo(): void {
  const v = views.get(activeId ?? '');
  if (!v) { infoEl.textContent = t('sess.none'); actions.replaceChildren(); return; }
  const s = v.info; const lim = s.memLimitMB ? ` / ${s.memLimitMB} ${t('unit.mb')}` : '';
  infoEl.textContent = `${langName(s.lang)} · ${stateText(s)}${s.state === 'running' ? ` · ${fmtMB(s.rssBytes)}${lim} · ${s.cpuPct.toFixed(0)}%` : s.peakRssBytes ? ` · ${t('sess.peak')} ${fmtMB(s.peakRssBytes)}` : ''}${v.conn || s.state !== 'running' ? '' : ` · ${t('sess.wsDown')}`}`;
  actions.replaceChildren(
    ...(s.state === 'running' ? [iconBtn('stop', t('sess.kill'), () => void api.kill(s.id).then(refreshSessions).catch((e: unknown) => toast(errText(e), 'err')), 'danger')] : []),
    iconBtn('restart', t('sess.restart'), () => void restart(s)), iconBtn('x', t('sess.close'), () => void closeSess(s)));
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
  tabsEl = h('div', { class: 'btabs', role: 'tablist' }); infoEl = h('div', { class: 'binfo' }); actions = h('div', { class: 'bact' });
  body = h('div', { class: 'bbody' });
  root.append(h('div', { class: 'bhead' }, tabsEl, h('button', { class: 'newterm', onClick: termMenu, title: t('term.new') }, icon('plus', 13), ' ' + t('term.label')),
    h('div', { class: 'grow' }), infoEl, actions, iconBtn('down', t('bottom.collapse'), () => toggleBottom())), body);
  document.getElementById('app')?.classList.toggle('bottom-collapsed', collapsed);
  root.querySelector('.bhead')?.addEventListener('dblclick', (e) => { if (e.target === e.currentTarget) toggleBottom(); });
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
