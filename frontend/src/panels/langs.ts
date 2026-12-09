import { useExtCss } from '../ext-css';
import { errText, type LangInfo, type LangVersion } from '../api';
import { px, type Plugin } from '../api-x';
import { t } from '../i18n';
import { tx } from '../i18n-x';
import { state, on, refreshLangs, langDesc } from '../state';
import { h, icon, fmtMB, toast, confirmDlg } from '../util';
import { ibtn, panelHead } from './ui';
import { ps } from './strings';
import { showPanel } from '../layout';
import { track, getJob, onJob, type Job } from './jobs';

useExtCss();
const sigs = new Map<string, string>(); const cards = new Map<string, HTMLElement>();
const adding = new Set<string>(); const busy = new Set<string>(); const logs = new Map<string, HTMLPreElement>();
let list: HTMLElement; let pluginsCache: Promise<Plugin[]> | null = null;
const jkey = (id: string, v: string) => `lang:${id}:${v}`;

/** Install one more version of an installed language, or the whole plugin when the language is not installed yet. */
export async function installLang(id: string, version: string | undefined, name: string): Promise<void> {
  try {
    const l = state.langs.find((x) => x.id === id);
    if (l?.versions) { const v = version ?? l.defaultVersion ?? ''; const { jobId } = await px.langInstall(id, v); track(jkey(id, v), name, jobId); void refreshLangs(); }
    else {
      const p = (await px.plugins()).plugins.find((x) => x.language?.id === id || x.id === 'lang-' + id);
      if (!p) { toast(t('toast.notInstalled', { name }), 'err'); return; }
      const { jobId } = await px.install(p.id, version ? [version] : undefined); track('plugin:' + p.id, p.name, jobId);
    }
  } catch (e) { toast(errText(e), 'err'); }
}
/** Prompt used when a run/terminal needs a language (or version) that is not installed. */
export async function offerInstall(id: string, version?: string): Promise<void> {
  const l = state.langs.find((x) => x.id === id); const name = (l?.name ?? id) + (version ? ' ' + version : '');
  if (!await confirmDlg(t('confirm.installNow', { name }), t('lang.install'))) return;
  showPanel(l ? 'langs' : 'plugins'); await installLang(id, version, name);
}
async function act(id: string, label: string, fn: () => Promise<unknown>): Promise<void> {
  if (busy.has(id)) return; busy.add(id);
  try { await fn(); } catch (e) { toast(`${label} : ${errText(e)}`, 'err'); } finally { busy.delete(id); await refreshLangs(); }
}
const availableLines = async (l: LangInfo): Promise<{ version: string; label?: string }[]> => {
  pluginsCache ??= px.plugins().then((r) => r.plugins);
  const p = (await pluginsCache).find((x) => x.id === l.pluginId || x.language?.id === l.id);
  const have = new Set((l.versions ?? []).filter((v) => v.installed || v.building).map((v) => v.version));
  return (p?.language?.versions ?? []).filter((v) => !have.has(v.version)).map((v) => ({ version: v.version, label: v.label }));
};

function vrow(l: LangInfo, v: LangVersion): HTMLElement {
  const used = v.memUsedBytes;
  const mem = h('input', { type: 'number', min: '64', step: '64', class: 'sm lc-mem', 'aria-label': t('lang.memLimit'), title: t('lang.memLimit'), value: v.memLimitMB ? String(v.memLimitMB) : '' });
  mem.addEventListener('change', () => { const n = parseInt(mem.value, 10); if (n > 0) void act(l.id, t('lang.limit'), () => px.langConfig(l.id, { version: v.version, memLimitMB: n })).then(() => toast(t('toast.limitSaved'), 'ok')); });
  const radio = h('input', { type: 'radio', name: 'def-' + l.id, checked: v.isDefault, 'aria-label': tx('lv.setDefault'), title: v.isDefault ? tx('lv.default') : tx('lv.setDefault'),
    onChange: () => void act(l.id, tx('lv.default'), () => px.langConfig(l.id, { version: v.version, default: true })) });
  const pct = v.running && v.memLimitMB ? Math.min(100, used / (v.memLimitMB * 1048576) * 100) : 0;
  const log = h('pre', { class: 'lc-log' + (getJob(jkey(l.id, v.version)) ? '' : ' hidden') }, getJob(jkey(l.id, v.version))?.log ?? ''); logs.set(jkey(l.id, v.version), log);
  const stat = [v.imageSizeMB ? `${t('lang.image')} ${v.imageSizeMB} ${t('unit.mb')}` : '', v.running ? `${tx('lv.ram')} ${fmtMB(used)}${v.memLimitMB ? ' / ' + v.memLimitMB + ' ' + t('unit.mb') : ''}` : v.installed ? t('lang.stopped') : '', v.toolVersion ?? ''].filter(Boolean).join(' · ');
  return h('div', { class: 'vrow' },
    h('div', { class: 'vr-head' }, h('label', { class: 'vr-def' }, radio, h('b', null, v.version), v.label && v.label !== v.version ? h('span', { class: 'dim vr-lbl' }, v.label) : null),
      h('span', { class: 'grow' }), v.building ? h('span', { class: 'badge warn' }, t('lang.building')) : v.running ? h('span', { class: 'badge ok' }, tx('lv.running')) : null,
      v.installed ? h('button', { class: 'btn sm', type: 'button', onClick: () => void act(l.id, v.running ? t('lang.stopping') : t('lang.starting'), () => v.running ? px.langStop(l.id, v.version) : px.langStart(l.id, v.version)) }, v.running ? t('lang.stop') : t('lang.start')) : null,
      v.installed ? ibtn('trash', t('lang.uninstall'), () => void (async () => { if (await confirmDlg(tx('lv.confirmUninstall', { name: l.name, version: v.version }), t('lang.uninstall'), true)) void act(l.id, t('lang.uninstalling'), () => px.langUninstall(l.id, v.version)); })(), 'danger') : null),
    h('div', { class: 'vr-stat' }, h('span', null, stat), h('span', { class: 'grow' }), h('label', { class: 'lc-ml' }, t('lang.memMax'), mem, t('unit.mb'))),
    pct ? h('div', { class: 'gauge' }, h('i', { class: pct > 90 ? 'hi' : pct > 70 ? 'mid' : '', style: `width:${pct}%` })) : null, log);
}
function addPanel(l: LangInfo): HTMLElement {
  const box = h('div', { class: 'vadd' }, h('div', { class: 'dim' }, tx('lv.loading')));
  void availableLines(l).then((ls) => {
    box.replaceChildren(h('div', { class: 'dim vadd-t' }, tx('lv.release')), ...(ls.length ? ls.map((x) => h('button', { class: 'btn sm quiet vadd-b', type: 'button', onClick: () => { adding.delete(l.id); void installLang(l.id, x.version, `${l.name} ${x.version}`); render(true); } },
      h('b', null, x.version), x.label && x.label !== x.version ? h('span', { class: 'dim' }, ' ' + x.label) : null)) : [h('div', { class: 'dim' }, tx('lv.noMore'))]));
  }).catch((e: unknown) => box.replaceChildren(h('div', { class: 'dim' }, errText(e))));
  return box;
}
function card(l: LangInfo): HTMLElement {
  const core = l.id === 'core'; const vs = (l.versions ?? []).filter((v) => v.installed || v.building);
  const head = h('div', { class: 'lc-head' }, h('span', { class: 'lc-ic' }, l.icon || icon('box', 16)), h('span', { class: 'lc-name' }, l.name),
    l.defaultVersion ? h('span', { class: 'lc-ver' }, l.defaultVersion) : l.version && !vs.length ? h('span', { class: 'lc-ver' }, l.version) : null, h('span', { class: 'grow' }),
    !core && l.versions ? h('button', { class: 'btn sm quiet', type: 'button', 'aria-expanded': String(adding.has(l.id)), onClick: () => { if (adding.has(l.id)) adding.delete(l.id); else adding.add(l.id); render(true); } }, icon('plus', 13), ps('lg.addVersion')) : null,
    core ? h('span', { class: 'badge ' + (l.running ? 'ok' : ''), }, l.running ? t('lang.active') : t('lang.installed')) : null);
  const kids: (HTMLElement | null)[] = [head, h('div', { class: 'lc-desc' }, langDesc(l))];
  if (core) kids.push(h('div', { class: 'lc-stat' }, l.running ? `${tx('lv.ram')} ${fmtMB(l.memUsedBytes)}${l.memLimitMB ? ' / ' + l.memLimitMB + ' ' + t('unit.mb') : ''}` : t('lang.stopped')));
  for (const v of vs) kids.push(vrow(l, v));
  if (adding.has(l.id)) kids.push(addPanel(l));
  return h('div', { class: 'lang' }, ...kids);
}
function render(force = false): void {
  const ids = new Set(state.langs.map((l) => l.id));
  for (const [id, c] of cards) if (!ids.has(id)) { c.remove(); cards.delete(id); sigs.delete(id); }
  for (const l of state.langs) {
    const sg = JSON.stringify(l, (k, v: unknown) => k === 'memUsedBytes' ? Math.round((v as number) / 1048576) : v) + adding.has(l.id) + [...(l.versions ?? [])].map((v) => getJob(jkey(l.id, v.version))?.state).join();
    const old = cards.get(l.id);
    if (!force && old && sigs.get(l.id) === sg) continue;
    if (old && !force && old.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'number') continue;
    const c = card(l); sigs.set(l.id, sg); cards.set(l.id, c);
    if (old) old.replaceWith(c); else list.append(c);
  }
  // keep state order
  state.langs.forEach((l, i) => { const c = cards.get(l.id); if (c && list.children[i] !== c) list.insertBefore(c, list.children[i] ?? null); });
  empty.classList.toggle('hidden', state.langs.some((l) => l.id !== 'core'));
}
let empty: HTMLElement;
function onJobUpdate(j: Job): void {
  const pre = logs.get(j.key); if (!pre || !pre.isConnected) { if (j.state !== 'run') render(); return; }
  pre.classList.remove('hidden'); pre.classList.toggle('fail', j.state === 'fail'); pre.textContent = j.log; pre.scrollTop = pre.scrollHeight;
}
export function mountLangs(el: HTMLElement): void {
  list = h('div', { class: 'lglist' });
  empty = h('div', { class: 'empty-state hidden' }, icon('box', 22), h('div', { class: 'es-h' }, tx('lv.none')), h('button', { class: 'btn primary', type: 'button', onClick: () => showPanel('plugins') }, tx('lv.browse')));
  el.append(panelHead(t('panel.langs'), ibtn('refresh', t('common.refresh'), () => { pluginsCache = null; void refreshLangs(); })), h('div', { class: 'lbody' }, list, empty));
  on('langs', () => render()); onJob(onJobUpdate); render();
}
