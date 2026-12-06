// First-run wizard: "core only" (default) or a selection of bundles / single plugins.
import { useExtCss } from '../ext-css';
import { errText } from '../api';
import { px, type Plugin, type PluginsResp } from '../api-x';
import { lang, t } from '../i18n';
import { tx, type XKey } from '../i18n-x';
import { refreshLangs } from '../state';
import { showPanel } from '../layout';
import { h, toast } from '../util';
import { track } from './jobs';

useExtCss();
const BUNDLES = ['web', 'systems', 'jvm', 'dotnet', 'data', 'logic', 'scripting', 'mobile', 'legacy'];
const mb = (n: number) => n >= 1024 ? `${(n / 1024).toFixed(1)} ${t('unit.gb')}` : `${Math.round(n)} ${t('unit.mb')}`;
const sizeOf = (ps: Plugin[]) => { const k = ps.filter((p) => p.sizeMB); return k.length ? '~' + mb(k.reduce((a, p) => a + (p.sizeMB ?? 0), 0)) : tx('wz.unknownSize'); };
const desc = (p: Plugin) => (lang === 'fr' && p.description.fr) || p.description.en || '';

export async function maybeFirstRun(): Promise<void> {
  try { const r = await px.plugins(); if (r.firstRun) open(r); } catch { /* the wizard is optional */ }
}
function open(r: PluginsResp): void {
  const avail = r.plugins.filter((p) => (p.type === 'language' || !p.type) && p.installedVersion == null && p.compatible);
  const byId = new Map(avail.map((p) => [p.id, p])); const chosen = new Set<string>(); let mode: 'core' | 'bundles' = 'core'; let fine = false; let busy = false;
  const members = (b: string) => avail.filter((p) => p.bundles?.includes(b));
  const body = h('div', { class: 'wz-body' }); const foot = h('div', { class: 'wz-foot' });
  const back = h('div', { class: 'modal-back wiz-back' }, h('div', { class: 'modal wiz', role: 'dialog', 'aria-modal': 'true', 'aria-label': tx('wz.title') },
    h('div', { class: 'wz-head' }, h('div', { class: 'wz-logo' }, '{ }'), h('h2', null, tx('wz.title')), h('p', { class: 'dim' }, tx('wz.intro'))), body, foot));
  const toggle = (ids: string[], on: boolean) => { for (const id of ids) if (on) chosen.add(id); else chosen.delete(id); paint(); };
  const opt = (m: 'core' | 'bundles', title: string, sub: string) => h('label', { class: 'wz-opt' + (mode === m ? ' on' : '') },
    h('input', { type: 'radio', name: 'wzm', checked: mode === m, onChange: () => { mode = m; paint(); } }), h('div', null, h('b', null, title), h('div', { class: 'dim' }, sub)));
  function paint(): void {
    const sel = [...chosen].map((id) => byId.get(id)!).filter(Boolean);
    const bl = BUNDLES.filter((b) => members(b).length);
    const kids: (HTMLElement | null)[] = [opt('core', tx('wz.coreOnly') + ' · ' + tx('wz.default'), tx('wz.coreOnlyDesc')), opt('bundles', tx('wz.bundles'), tx('wz.bundlesDesc')),
      !r.registry.ok && r.registry.error ? h('div', { class: 'xwarn' }, tx('wz.offline')) : null];
    if (mode === 'bundles') {
      if (!avail.length) kids.push(h('div', { class: 'empty' }, tx('wz.none')));
      else {
        kids.push(h('div', { class: 'wz-grid' }, ...bl.map((b) => {
          const ms = members(b); const n = ms.filter((p) => chosen.has(p.id)).length; const cb = h('input', { type: 'checkbox', checked: n === ms.length, 'aria-label': tx(('bundle.' + b) as XKey) });
          cb.indeterminate = n > 0 && n < ms.length; cb.addEventListener('change', () => toggle(ms.map((p) => p.id), cb.checked));
          return h('label', { class: 'wz-b' + (n ? ' on' : '') }, cb, h('div', { class: 'wz-bt' }, h('div', { class: 'wz-bn' }, h('b', null, tx(('bundle.' + b) as XKey)), h('span', { class: 'dim' }, sizeOf(ms))),
            h('div', { class: 'dim wz-bl' }, ms.map((p) => p.name).join(', '))));
        })));
        kids.push(h('button', { class: 'wz-fine', onClick: () => { fine = !fine; paint(); }, 'aria-expanded': String(fine) }, (fine ? '▾ ' : '▸ ') + tx('wz.fine')));
        if (fine) kids.push(h('div', { class: 'wz-list' }, ...[...avail].sort((a, b) => (a.tiobe ?? 999) - (b.tiobe ?? 999) || a.name.localeCompare(b.name)).map((p) => h('label', { class: 'wz-p', title: desc(p) },
          h('input', { type: 'checkbox', checked: chosen.has(p.id), onChange: (e: Event) => toggle([p.id], (e.target as HTMLInputElement).checked) }), h('span', { class: 'xic' }, p.icon), h('span', null, p.name), h('span', { class: 'grow' }),
          h('span', { class: 'dim' }, p.sizeMB ? mb(p.sizeMB) : '')))));
      }
    }
    body.replaceChildren(...kids.filter((k): k is HTMLElement => !!k));
    const n = mode === 'bundles' ? sel.length : 0;
    const go = h('button', { class: 'primary', disabled: busy, onClick: () => void submit(mode === 'bundles' ? [...chosen] : []) }, busy ? tx('wz.working') : n ? tx('wz.installN', { n }) : tx('wz.startCore'));
    foot.replaceChildren(h('div', { class: 'dim wz-note' }, n ? tx('wz.total', { size: sizeOf(sel) }) : tx('wz.later')), go);
  }
  async function submit(ids: string[]): Promise<void> {
    busy = true; paint();
    try {
      const { jobIds } = await px.firstRun(ids);
      jobIds.forEach((id, i) => track(`firstrun:${i}`, jobIds.length === ids.length ? byId.get(ids[i])?.name ?? id : 'setup', id));
      back.remove(); void refreshLangs(); if (jobIds.length) showPanel('langs');
    } catch (e) { busy = false; paint(); toast(errText(e), 'err'); }
  }
  paint(); document.body.append(back); (foot.querySelector('button.primary') as HTMLElement | null)?.focus();
}
