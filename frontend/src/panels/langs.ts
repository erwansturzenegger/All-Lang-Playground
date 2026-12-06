import { api, wsUrl, errText, type LangInfo } from '../api';
import { t } from '../i18n';
import { state, on, refreshLangs, langDesc } from '../state';
import { h, fmtMB, toast, confirmDlg, iconBtn, icon } from '../util';
import { showPanel } from '../layout';

interface Card { el: HTMLElement; upd(l: LangInfo): void; log: HTMLPreElement; ws?: WebSocket }
const cards = new Map<string, Card>(); let list: HTMLElement;
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g; const dec = new TextDecoder();
const busy = new Set<string>();

export function install(id: string): void {
  const c = cards.get(id); if (!c) return; showPanel('langs');
  c.ws?.close(); c.log.textContent = ''; c.log.classList.remove('hidden', 'fail');
  api.install(id).then(({ jobId }) => {
    const ws = c.ws = new WebSocket(wsUrl(`/_/ws/jobs/${jobId}`)); ws.binaryType = 'arraybuffer'; let done = false;
    const add = (t: string) => { c.log.append(t.replace(ANSI, '')); if (c.log.textContent!.length > 300000) c.log.textContent = c.log.textContent!.slice(-200000); c.log.scrollTop = c.log.scrollHeight; };
    ws.onmessage = (e) => {
      const s = typeof e.data === 'string' ? e.data : dec.decode(e.data as ArrayBuffer);
      if (typeof e.data === 'string' && s.startsWith('{"type"')) { try { const m = JSON.parse(s) as { type: string; ok: boolean }; if (m.type === 'done') { done = true; toast(t(m.ok ? 'toast.installed' : 'toast.installFailed', { id }), m.ok ? 'ok' : 'err'); c.log.classList.toggle('fail', !m.ok); void refreshLangs(); return; } } catch { /* plain text */ } }
      add(s);
    };
    ws.onclose = () => { if (!done) void refreshLangs(); if (c.ws === ws) c.ws = undefined; };
  }).catch((e: unknown) => toast(errText(e), 'err'));
}
export async function offerInstall(id: string): Promise<void> {
  const l = state.langs.find((x) => x.id === id);
  if (await confirmDlg(t('confirm.installNow', { name: l?.name ?? id }), t('lang.install'))) { showPanel('langs'); install(id); }
}
async function act(id: string, label: string, fn: () => Promise<unknown>): Promise<void> {
  if (busy.has(id)) return; busy.add(id);
  try { await fn(); } catch (e) { toast(`${label} : ${errText(e)}`, 'err'); } finally { busy.delete(id); await refreshLangs(); }
}
function mk(l: LangInfo): Card {
  const ic = h('span', { class: 'lc-ic' }), name = h('span', { class: 'lc-name' }), ver = h('span', { class: 'lc-ver' }), badge = h('span', { class: 'badge' });
  const desc = h('div', { class: 'lc-desc' }), stat = h('div', { class: 'lc-stat' }), bar = h('div', { class: 'gauge' }, h('i'));
  const log = h('pre', { class: 'lc-log hidden', 'aria-label': t('lang.buildLogs') });
  const mem = h('input', { type: 'number', min: '64', step: '64', class: 'lc-mem', 'aria-label': t('lang.memLimit') });
  const bIn = h('button', { class: 'primary', onClick: () => install(l.id) }, t('lang.install'));
  const bUn = h('button', { class: 'danger', onClick: async () => { if (await confirmDlg(t('confirm.uninstall', { name: cur.name }), t('lang.uninstall'), true)) void act(l.id, t('lang.uninstalling'), () => api.uninstall(l.id)); } }, t('lang.uninstall'));
  const bSt = h('button', { onClick: () => void act(l.id, cur.running ? t('lang.stopping') : t('lang.starting'), () => cur.running ? api.stopLang(l.id) : api.startLang(l.id)) });
  mem.addEventListener('change', () => { const v = parseInt(mem.value, 10); if (v > 0) void act(l.id, t('lang.limit'), () => api.langConfig(l.id, v)).then(() => toast(t('toast.limitSaved'), 'ok')); });
  let cur = l;
  const el = h('div', { class: 'lcard' }, h('div', { class: 'lc-head' }, ic, name, ver, h('span', { class: 'grow' }), badge), desc, stat, bar,
    h('div', { class: 'lc-act' }, bIn, bSt, bUn, h('label', { class: 'lc-ml' }, t('lang.memMax') + ' ', mem, ' ' + t('unit.mb'))), log);
  return { el, log, upd(n) {
    cur = n; ic.textContent = n.icon || '▣'; name.textContent = n.name; ver.textContent = n.version || ''; desc.textContent = langDesc(n);
    const bl = n.building; badge.textContent = bl ? t('lang.building') : n.running ? t('lang.active') : n.installed ? t('lang.installed') : t('lang.notInstalled'); badge.className = 'badge ' + (bl ? 'b-warn' : n.running ? 'b-ok' : n.installed ? 'b-dim' : 'b-off');
    const used = n.memUsedBytes; stat.textContent = `${n.imageSizeMB ? `${t('lang.image')} ${n.imageSizeMB} ${t('unit.mb')} · ` : ''}${n.running ? `RAM ${fmtMB(used)}${n.memLimitMB ? ' / ' + n.memLimitMB + ' ' + t('unit.mb') : ''}` : t('lang.stopped')}`;
    const pct = n.running && n.memLimitMB ? Math.min(100, used / (n.memLimitMB * 1048576) * 100) : 0; const g = bar.firstElementChild as HTMLElement; g.style.width = pct + '%'; g.className = pct > 90 ? 'hi' : pct > 70 ? 'mid' : '';
    bar.classList.toggle('hidden', !n.running);
    const core = n.id === 'core'; bIn.classList.toggle('hidden', n.installed || core); bIn.toggleAttribute('disabled', bl);
    bUn.classList.toggle('hidden', !n.installed || core); bSt.classList.toggle('hidden', !n.installed || core); bSt.textContent = n.running ? t('lang.stop') : t('lang.start');
    if (document.activeElement !== mem) mem.value = n.memLimitMB ? String(n.memLimitMB) : '';
    mem.parentElement!.classList.toggle('hidden', core && !n.memLimitMB);
    if (bl && !log.textContent) { log.classList.remove('hidden'); log.textContent = t('lang.buildRunning') + '\n'; }
  } };
}
function render(): void {
  const ids = new Set(state.langs.map((l) => l.id));
  for (const [id, c] of cards) if (!ids.has(id)) { c.ws?.close(); c.el.remove(); cards.delete(id); }
  for (const l of state.langs) { let c = cards.get(l.id); if (!c) { c = mk(l); cards.set(l.id, c); list.append(c.el); } c.upd(l); }
}
export function mountLangs(el: HTMLElement): void {
  list = h('div', { class: 'lcards' });
  el.append(h('div', { class: 'ph' }, h('span', null, t('panel.langs').toUpperCase()), iconBtn('refresh', t('common.refresh'), () => void refreshLangs())), list);
  on('langs', render); render();
  void icon;
}
