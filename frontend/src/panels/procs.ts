import { useExtCss } from '../ext-css';
import { api, errText, type ProcInfo } from '../api';
import { t } from '../i18n';
import { state, on, refreshProcs } from '../state';
import { h, fmtMB, toast, visible, contextMenu } from '../util';

type Key = 'pid' | 'cmd' | 'lang' | 'session' | 'rss' | 'cpu';
let sortKey: Key = 'rss', sortDir = -1, filter = ''; let tbody: HTMLElement; let panel: HTMLElement; let timer: number | undefined; let off: (() => void) | null = null;
const val = (p: ProcInfo, k: Key): string | number => k === 'pid' ? p.pid : k === 'cmd' ? (p.cmdline || p.comm) : k === 'lang' ? (p.lang || 'core') : k === 'session' ? p.session : k === 'rss' ? p.rss : p.cpuPct;

function render(): void {
  if (!tbody) return; const f = filter.toLowerCase();
  const rows = state.procs.filter((p) => !f || `${p.pid} ${p.cmdline} ${p.comm} ${p.lang} ${p.session}`.toLowerCase().includes(f))
    .sort((a, b) => { const x = val(a, sortKey), y = val(b, sortKey); return (x < y ? -1 : x > y ? 1 : 0) * sortDir; });
  tbody.replaceChildren(...rows.map((p) => {
    const tr = h('tr', { tabindex: '0', onContextmenu: (e: MouseEvent) => { e.preventDefault(); menu(e.clientX, e.clientY, p); } },
      h('td', null, String(p.pid)), h('td', { class: 'cmd', title: p.cmdline }, p.cmdline || p.comm), h('td', { title: p.session ? t('procs.session') + ' ' + p.session : '' }, (p.lang || 'core') + (p.session ? ' · ' + p.session : '')),
      h('td', { class: 'num' }, fmtMB(p.rss)), h('td', { class: 'num' }, p.cpuPct.toFixed(1)),
      h('td', { class: 'act' }, h('button', { title: 'SIGTERM', onClick: () => kill(p, 'TERM') }, 'TERM'), h('button', { class: 'danger', title: 'SIGKILL', onClick: () => kill(p, 'KILL') }, 'KILL')));
    return tr;
  }));
}
function kill(p: ProcInfo, s: 'TERM' | 'KILL'): void { api.killPid(p.pid, s).then(() => { toast(`SIG${s} → ${p.pid}`, 'ok'); setTimeout(() => void refreshProcs(), 400); }).catch((e: unknown) => toast(errText(e), 'err')); }
function menu(x: number, y: number, p: ProcInfo): void { contextMenu(x, y, [{ label: 'Kill (TERM)', run: () => kill(p, 'TERM') }, { label: 'Kill -9 (KILL)', danger: true, run: () => kill(p, 'KILL') }]); }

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
  panel = el; const fi = h('input', { placeholder: t('procs.filter'), 'aria-label': t('procs.filterAria'), onInput: (e: Event) => { filter = (e.target as HTMLInputElement).value; render(); } });
  const th = (k: Key, t: string) => h('th', { tabindex: '0', role: 'columnheader', onClick: () => { sortDir = sortKey === k ? -sortDir : (k === 'cmd' || k === 'lang' || k === 'session' ? 1 : -1); sortKey = k; render(); head(); } }, t);
  const thead = h('thead'); const head = () => { thead.replaceChildren(h('tr', null, th('pid', 'PID'), th('cmd', t('procs.command')), th('lang', t('procs.langSession')), th('rss', 'RSS'), th('cpu', 'CPU%'), h('th'))); (thead.querySelectorAll('th')[['pid', 'cmd', 'lang', 'rss', 'cpu'].indexOf(sortKey === 'session' ? 'lang' : sortKey)] as HTMLElement).dataset.sort = sortDir > 0 ? '▲' : '▼'; };
  head(); tbody = h('tbody');
  panel.append(h('div', { class: 'ph' }, h('span', null, t('panel.procs').toUpperCase())), h('div', { class: 'p-manual' }, fi), h('div', { class: 'ptable-wrap' }, h('table', { class: 'ptable' }, thead, tbody)));
  on('procs', render);
}
