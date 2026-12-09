// Extensions panel: registry status, search/filters, details, install / update / uninstall.
import { useExtCss } from '../ext-css';
import { errText } from '../api';
import { px, type Plugin, type PluginsResp } from '../api-x';
import { lang, t } from '../i18n';
import { tx, type XKey } from '../i18n-x';
import { ps } from './strings';
import { refreshLangs } from '../state';
import { h, icon, openDialog, store, toast } from '../util';
import { ibtn, panelHead } from './ui';
import { track, getJob, isRunning, onJob, type Job } from './jobs';

useExtCss();
type Filter = 'all' | 'installed' | 'updates';
let el: HTMLElement; let body: HTMLElement; let refreshBtn: HTMLElement;
let data: PluginsResp | null = null; let err = ''; let loading = false;
let filter = store.get<Filter>('ext.filter', 'all'); let bundle = store.get('ext.bundle', ''); let query = ''; let sel: string | null = null;
const picks = new Map<string, Set<string>>(); let logEl: HTMLPreElement | null = null; let logKey = '';
const BUNDLES = ['web', 'systems', 'jvm', 'dotnet', 'data', 'logic', 'scripting', 'mobile', 'legacy'];
const jk = (id: string) => 'plugin:' + id;
const desc = (p: Plugin) => (lang === 'fr' && p.description.fr) || p.description.en || '';
const installed = (p: Plugin) => p.installedVersion != null;

async function load(force = false): Promise<void> {
  loading = true; refreshBtn.classList.add('spin'); renderBody();
  try { data = await (force ? px.refresh() : px.plugins()); err = ''; } catch (e) { err = errText(e); if (force) toast(tx('ext.loadFail', { err }), 'err'); }
  loading = false; refreshBtn.classList.remove('spin'); renderBody();
}
const BCLS: Record<string, string> = { 'b-ok': 'ok', 'b-warn': 'warn', 'b-bad': 'danger', 'b-dim': '' };
const badge = (txt: string, cls: string, title?: string) => h('span', { class: ('badge ' + (BCLS[cls] ?? cls)).trim(), title }, txt);
function badges(p: Plugin, full = true): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (isRunning(jk(p.id))) out.push(badge(tx('ext.b.installing'), 'b-warn'));
  if (installed(p)) out.push(badge(tx('ext.b.installed'), 'b-ok'));
  if (p.updateAvailable) out.push(badge(tx('ext.b.update'), 'b-warn'));
  if (!p.compatible) out.push(badge(tx('ext.b.incompat'), 'b-bad', tx('ext.incompatTip')));
  if (p.source === 'bundled') out.push(badge(tx('ext.b.bundled'), 'b-dim'));
  if (p.tiobe && full) out.push(badge(tx('ext.tiobe', { n: p.tiobe }), 'b-dim'));
  return out;
}
function visible(): Plugin[] {
  const q = query.trim().toLowerCase();
  return (data?.plugins ?? []).filter((p) => p.type === 'language' || !p.type)
    .filter((p) => filter === 'all' || (filter === 'installed' ? installed(p) : p.updateAvailable))
    .filter((p) => !bundle || p.bundles?.includes(bundle))
    .filter((p) => !q || [p.name, p.id, desc(p), ...(p.tags ?? [])].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => (a.tiobe ?? 999) - (b.tiobe ?? 999) || a.name.localeCompare(b.name));
}
function registryBar(): HTMLElement {
  const r = data?.registry; if (!r) return h('div');
  const off = !r.ok && !r.error; const st = r.ok ? tx('ext.regOk') : off ? tx('ext.regOff') : tx('ext.regErr', { err: r.error ?? '' });
  const when = r.fetchedAt ? new Date(r.fetchedAt).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' }) : '';
  return h('div', { class: 'xreg' + (r.ok ? '' : ' bad') },
    h('div', { class: 'xreg-l' }, h('span', { class: 'state-dot ' + (r.ok ? 'ok' : off ? '' : 'bad'), 'aria-hidden': 'true' }), h('span', { class: 'xreg-st', title: st }, st)),
    h('div', { class: 'xreg-m dim', title: r.url }, r.url),
    h('div', { class: 'xreg-b' }, ...(r.release ? [badge(tx('ext.release', { v: r.release }), 'b-dim')] : []), ...(r.ok ? [badge(r.verified ? tx('ext.verified') : r.signed ? tx('ext.signed') : tx('ext.unsigned'), r.verified ? 'b-ok' : 'b-dim')] : []),
      ...(data?.coreVersion ? [badge(tx('ext.core', { v: data.coreVersion }), 'b-dim')] : []), ...(when ? [h('span', { class: 'dim xreg-t' }, tx('ext.fetched', { time: when }))] : [])),
    r.ok ? null : h('div', { class: 'xreg-w' }, tx('ext.regOffline')));
}
async function doInstall(p: Plugin, versions?: string[]): Promise<void> {
  try { const { jobId } = await px.install(p.id, versions); track(jk(p.id), p.name, jobId); renderBody(); } catch (e) { toast(errText(e), 'err'); }
}
async function doUpdate(p: Plugin): Promise<void> {
  try { const { jobId } = await px.update(p.id); track(jk(p.id), p.name, jobId); renderBody(); } catch (e) { toast(errText(e), 'err'); }
}
async function doUninstall(p: Plugin): Promise<void> {
  const rm = h('input', { type: 'checkbox', checked: true });
  const r = await openDialog<boolean | null>({ title: tx('ext.uninstallConfirm', { name: p.name }), cancel: null,
    body: h('label', { class: 'chk' }, rm, ' ', tx('ext.removeImages')),
    buttons: [{ label: t('common.cancel'), value: null, role: 'cancel' }, { label: tx('ext.uninstall'), value: true, role: 'destructive' }] }).result.then((v) => (v === null ? null : rm.checked));
  if (r === null) return;
  try { await px.uninstall(p.id, r); toast(tx('ext.uninstalled', { name: p.name }), 'ok'); } catch (e) { toast(errText(e), 'err'); }
  await Promise.all([load(), refreshLangs()]);
}
function quick(p: Plugin): HTMLElement | null {
  if (isRunning(jk(p.id)) || !p.compatible) return null;
  if (p.updateAvailable) return h('button', { class: 'btn sm primary xq', type: 'button', onClick: (e: Event) => { e.stopPropagation(); void doUpdate(p); } }, tx('ext.update'));
  if (!installed(p)) return h('button', { class: 'btn sm primary xq', type: 'button', onClick: (e: Event) => { e.stopPropagation(); void doInstall(p); } }, tx('ext.install'));
  return null;
}
function row(p: Plugin): HTMLElement {
  return h('div', { class: 'xrow', role: 'button', tabindex: '0', onClick: () => { sel = p.id; renderBody(); }, onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { sel = p.id; renderBody(); } } },
    h('span', { class: 'xic' }, p.icon || icon('puzzle', 18)),
    h('div', { class: 'xmain' }, h('div', { class: 'xhead' }, h('span', { class: 'xname' }, p.name), h('span', { class: 'dim xver' }, p.installedVersion ?? p.latestVersion), h('span', { class: 'grow' }), p.tiobe ? h('span', { class: 'dim xrank', title: tx('ext.tiobe', { n: p.tiobe }) }, '#' + p.tiobe) : null, quick(p)),
      h('div', { class: 'xbadges' }, ...badges(p, false)), h('div', { class: 'xdesc' }, desc(p)),
      p.tags?.length ? h('div', { class: 'xtags' }, ...p.tags.slice(0, 5).map((x) => h('span', { class: 'xtag' }, x))) : null));
}
function listView(): HTMLElement[] {
  const bs = BUNDLES.filter((b) => data?.plugins.some((p) => p.bundles?.includes(b)));
  const search = h('input', { type: 'search', class: 'xsearch', placeholder: tx('ext.search'), 'aria-label': tx('ext.searchAria'), value: query, spellcheck: 'false' });
  const seg = h('div', { class: 'segmented xseg', role: 'radiogroup', 'aria-label': ps('ex.filter') }, ...(['all', 'installed', 'updates'] as Filter[]).map((f) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(filter === f), onClick: () => { filter = f; store.set('ext.filter', f); renderBody(); } },
    tx(('ext.f.' + f) as XKey) + (f === 'updates' && data ? ` (${data.plugins.filter((p) => p.updateAvailable).length})` : ''))));
  const sb = h('select', { class: 'xbundle', 'aria-label': tx('ext.f.bundle') }, h('option', { value: '' }, tx('ext.f.allBundles')), ...bs.map((b) => h('option', { value: b, selected: b === bundle }, tx(('bundle.' + b) as XKey))));
  sb.addEventListener('change', () => { bundle = sb.value; store.set('ext.bundle', bundle); renderList(); });
  const out = h('div', { class: 'xlist' }); const fill = () => { const v = visible(); out.replaceChildren(...(v.length ? v.map(row) : [h('div', { class: 'empty' }, loading && !data ? tx('ext.loading') : tx('ext.empty'))])); };
  renderList = fill; search.addEventListener('input', () => { query = search.value; fill(); }); fill();
  return [h('div', { class: 'xctl' }, search, seg, sb), out];
}
let renderList: () => void = () => undefined;
function detail(p: Plugin): HTMLElement[] {
  const vs = p.language?.versions ?? []; const run = isRunning(jk(p.id)); const set = picks.get(p.id) ?? new Set<string>();
  if (!picks.has(p.id)) { if (!installed(p) && p.language?.defaultVersion) set.add(p.language.defaultVersion); picks.set(p.id, set); }
  const btnInstall = h('button', { class: 'btn primary', type: 'button' }, ''); const sync = () => { const n = [...set].filter((v) => vs.some((x) => x.version === v && !x.installed)).length; btnInstall.textContent = n > 1 ? `${tx('ext.installSel')} (${n})` : installed(p) ? tx('ext.installSel') : tx('ext.install'); btnInstall.toggleAttribute('disabled', run || !p.compatible || (vs.length > 0 && !n)); };
  btnInstall.addEventListener('click', () => void doInstall(p, [...set].filter((v) => vs.some((x) => x.version === v && !x.installed))));
  const rows = vs.map((v) => {
    const cb = h('input', { type: 'checkbox', checked: v.installed || set.has(v.version), disabled: v.installed || run || !p.compatible, 'aria-label': v.version });
    cb.addEventListener('change', () => { if (cb.checked) set.add(v.version); else set.delete(v.version); sync(); });
    return h('label', { class: 'xver-row' + (v.installed ? ' on' : '') }, cb, h('b', null, v.version), h('span', { class: 'dim xver-l' }, v.label && v.label !== v.version ? v.label : ''), h('span', { class: 'grow' }),
      v.lts ? badge(tx('ext.lts'), 'b-ok') : null, v.installed ? h('span', { class: 'xchk', title: tx('ext.b.installed') }, icon('check', 13)) : v.prebuilt === false ? h('span', { class: 'dim xver-s' }, tx('ext.localBuild')) : null);
  });
  sync(); logKey = jk(p.id); const j = getJob(logKey);
  logEl = h('pre', { class: 'lc-log' + (j ? '' : ' hidden') + (j?.state === 'fail' ? ' fail' : ''), 'aria-label': tx('ext.log') }, j?.log ?? '');
  const meta = [installed(p) ? tx('ext.installedVersion', { v: p.installedVersion! }) : '', tx('ext.latestVersion', { v: p.latestVersion }), p.sizeMB ? tx('ext.size', { n: p.sizeMB }) : '', p.source === 'bundled' ? tx('ext.b.bundled') : tx('ext.b.registry')].filter(Boolean);
  return [h('div', { class: 'xback' }, h('button', { class: 'btn quiet sm', type: 'button', onClick: () => { sel = null; renderBody(); } }, icon('back', 13), tx('ext.back'))),
    h('div', { class: 'xdet' },
      h('div', { class: 'xdet-h' }, h('span', { class: 'xic big' }, p.icon || icon('puzzle', 28)), h('div', { class: 'xdet-t' }, h('div', { class: 'xname big' }, p.name), h('div', { class: 'xbadges' }, ...badges(p)))),
      h('p', { class: 'xdet-d' }, desc(p)), h('div', { class: 'dim xdet-m' }, meta.join(' · ')),
      p.tags?.length ? h('div', { class: 'xtags' }, ...p.tags.map((x) => h('span', { class: 'xtag' }, x))) : null,
      !p.compatible ? h('div', { class: 'xwarn' }, tx('ext.incompatTip')) : null,
      vs.length ? h('div', { class: 'xvers' }, h('div', { class: 'xsec' }, installed(p) ? tx('ext.versions') : tx('ext.pickVersions')), ...rows) : null,
      h('div', { class: 'xact' }, btnInstall, p.updateAvailable ? h('button', { class: 'btn primary', type: 'button', disabled: run || !p.compatible, onClick: () => void doUpdate(p) }, `${tx('ext.update')} → ${p.latestVersion}`) : null,
        installed(p) ? h('button', { class: 'btn destructive', type: 'button', disabled: run, onClick: () => void doUninstall(p) }, tx('ext.uninstall')) : null), logEl)];
}
function renderBody(): void {
  const active = document.activeElement; const keep = active instanceof HTMLInputElement && body.contains(active) && active.classList.contains('xsearch');
  const p = sel ? data?.plugins.find((x) => x.id === sel) : null; if (sel && !p) sel = null;
  if (keep) { // typing in the search box: do not recreate it
    renderList(); return;
  }
  body.replaceChildren(...(err && !data ? [h('div', { class: 'xwarn' }, tx('ext.loadFail', { err }))] : [
    registryBar(), ...(p ? detail(p) : data ? listView() : [h('div', { class: 'empty' }, tx('ext.loading'))])]));
}
function onJobUpdate(j: Job): void {
  if (logEl?.isConnected && j.key === logKey) { logEl.classList.remove('hidden'); logEl.classList.toggle('fail', j.state === 'fail'); logEl.textContent = j.log; logEl.scrollTop = logEl.scrollHeight; }
  if (j.key.startsWith('plugin:') && j.state !== 'run') { picks.delete(j.key.slice(7)); void load(); } else if (j.log === '' ) renderBody();
}
export function mountPlugins(root: HTMLElement): void {
  el = root; refreshBtn = ibtn('refresh', tx('ext.refreshTip'), () => void load(true));
  el.append(panelHead(t('panel.plugins'), refreshBtn), body = h('div', { class: 'xbody' }));
  onJob(onJobUpdate); void load();
}
