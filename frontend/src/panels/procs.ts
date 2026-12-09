import { useExtCss } from '../ext-css';
import { api, errText, type ProcInfo } from '../api';
import { t } from '../i18n';
import { ps } from './strings';
import { state, on, refreshProcs } from '../state';
import { h, icon, fmtMB, toast, visible, contextMenu, SEP } from '../util';
import { ibtn, panelHead } from './ui';

type Key = 'pid' | 'cmd' | 'rss' | 'cpu';
let sortKey: Key = 'rss', sortDir = -1, filter = ''; let tbody: HTMLElement; let thead: HTMLElement; let emptyEl: HTMLElement; let timer: number | undefined; let off: (() => void) | null = null; let picked = 0;
const val = (p: ProcInfo, k: Key): string | number => k === 'pid' ? p.pid : k === 'cmd' ? (p.cmdline || p.comm) : k === 'rss' ? p.rss : p.cpuPct;
const COLS: { k: Key; label: () => string; num: boolean }[] = [{ k: 'pid', label: () => ps('pr.pid'), num: true }, { k: 'cmd', label: () => t('procs.command'), num: false }, { k: 'rss', label: () => ps('pr.mem'), num: true }, { k: 'cpu', label: () => ps('pr.cpu'), num: true }];

function render(): void {
  if (!tbody) return; const f = filter.toLowerCase();
  const rows = state.procs.filter((p) => !f || `${p.pid} ${p.cmdline} ${p.comm} ${p.lang} ${p.session}`.toLowerCase().includes(f))
    .sort((a, b) => { const x = val(a, sortKey), y = val(b, sortKey); return (x < y ? -1 : x > y ? 1 : 0) * sortDir || a.pid - b.pid; });
  emptyEl.textContent = state.procs.length ? ps('pr.noMatch') : ps('pr.empty'); emptyEl.classList.toggle('hidden', rows.length > 0);
  tbody.replaceChildren(...rows.map((p) => {
    const where = (p.lang || 'core') + (p.session ? ' · ' + p.session : '');
    return h('tr', { class: p.pid === picked ? 'sel' : null, tabindex: '0', 'data-pid': String(p.pid), title: `${p.cmdline || p.comm}\n${where}`,
      onClick: () => { picked = p.pid; render(); },
      onKeydown: (e: KeyboardEvent) => { if (e.key === 'Delete') kill(p, e.shiftKey ? 'KILL' : 'TERM'); },
      onContextmenu: (e: MouseEvent) => { e.preventDefault(); picked = p.pid; render(); menu(e.clientX, e.clientY, p); } },
    h('td', { class: 'num' }, String(p.pid)), h('td', { class: 'cmd' }, h('span', null, p.cmdline || p.comm), h('span', { class: 'dim sub' }, where)),
    h('td', { class: 'num' }, fmtMB(p.rss)), h('td', { class: 'num' }, p.cpuPct.toFixed(1) + '%'),
    h('td', { class: 'act' }, ibtn('stop', ps('pr.kill'), (e) => { e.stopPropagation(); kill(p, 'TERM'); }, 'danger')));
  }));
}
function head(): void {
  thead.replaceChildren(h('tr', null, ...COLS.map((c) => h('th', { class: c.num ? 'num' : '', 'aria-sort': c.k === sortKey ? (sortDir > 0 ? 'ascending' : 'descending') : 'none' },
    h('button', { type: 'button', class: 'th-b', onClick: () => { sortDir = sortKey === c.k ? -sortDir : (c.k === 'cmd' ? 1 : -1); sortKey = c.k; head(); render(); } }, c.label(), c.k === sortKey ? icon(sortDir > 0 ? 'chevup' : 'chevdown', 10) : null))), h('th', { class: 'act' })));
}
function kill(p: ProcInfo, s: 'TERM' | 'KILL'): void { api.killPid(p.pid, s).then(() => { toast(ps('pr.sent', { pid: p.pid }), 'ok'); setTimeout(() => void refreshProcs(), 400); }).catch((e: unknown) => toast(errText(e), 'err')); }
function menu(x: number, y: number, p: ProcInfo): void { contextMenu(x, y, [{ label: ps('pr.kill'), run: () => kill(p, 'TERM') }, SEP, { label: ps('pr.force'), danger: true, run: () => kill(p, 'KILL') }]); }

/** Polling only while the panel is shown and the tab is visible. */
export function setProcsActive(active: boolean): void {
  clearInterval(timer); timer = undefined; off?.(); off = null;
  if (!active) return;
  const tick = () => { if (visible()) void refreshProcs(); };
  tick(); timer = window.setInterval(tick, 2000);
  const vis = () => { if (visible()) tick(); }; document.addEventListener('visibilitychange', vis);
  const o = on('sessions', () => { if (visible() && !timer) tick(); });
  off = () => { document.removeEventListener('visibilitychange', vis); o(); };
}
export function mountProcs(el: HTMLElement): void {
  useExtCss();
  const fi = h('input', { type: 'search', placeholder: t('procs.filter'), 'aria-label': t('procs.filterAria'), spellcheck: 'false', onInput: (e: Event) => { filter = (e.target as HTMLInputElement).value; render(); } });
  thead = h('thead'); tbody = h('tbody'); emptyEl = h('div', { class: 'empty hidden' }); head();
  el.append(panelHead(t('panel.procs'), ibtn('refresh', ps('pr.refresh'), () => void refreshProcs())), h('div', { class: 'pfield' }, fi),
    h('div', { class: 'ptable-wrap' }, h('table', { class: 'ptable', 'aria-label': t('panel.procs') }, thead, tbody), emptyEl));
  on('procs', render); render();
}
