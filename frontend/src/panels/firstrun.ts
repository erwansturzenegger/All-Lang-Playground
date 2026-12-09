// First-run wizard: "core only" (default) or a selection of bundles / single plugins.
import { errText } from '../api';
import { px, type Plugin, type PluginsResp } from '../api-x';
import { openDialog } from '../dialog';
import { lang, t } from '../i18n';
import { tx, type XKey } from '../i18n-x';
import { refreshLangs } from '../state';
import { showPanel } from '../layout';
import { h, icon, toast } from '../util';
import { useCss } from '../screen-css';
import { track } from './jobs';
import css from './firstrun.xcss';

const BUNDLES = ['web', 'systems', 'jvm', 'dotnet', 'data', 'logic', 'scripting', 'mobile', 'legacy'];
const mb = (n: number) => n >= 1024 ? `${(n / 1024).toFixed(1)} ${t('unit.gb')}` : `${Math.round(n)} ${t('unit.mb')}`;
const sizeOf = (ps: Plugin[]) => { const k = ps.filter((p) => p.sizeMB); return k.length ? '~' + mb(k.reduce((a, p) => a + (p.sizeMB ?? 0), 0)) : tx('wz.unknownSize'); };
const desc = (p: Plugin) => (lang === 'fr' && p.description.fr) || p.description.en || '';

export async function maybeFirstRun(): Promise<void> {
  try { const r = await px.plugins(); if (r.firstRun) open(r); } catch { /* the wizard is optional */ }
}
function open(r: PluginsResp): void {
  useCss('firstrun', css);
  const avail = r.plugins.filter((p) => (p.type === 'language' || !p.type) && p.installedVersion == null && p.compatible);
  const byId = new Map(avail.map((p) => [p.id, p])); const chosen = new Set<string>(); let mode: 'core' | 'bundles' = 'core'; let fine = false;
  const members = (b: string) => avail.filter((p) => p.bundles?.includes(b));
  const body = h('div', { class: 'wz-body' }); const note = h('div', { class: 'wz-note' });
  const head = h('div', { class: 'wz-head' }, h('div', { class: 'wz-logo' }, icon('logo', 22)), h('div', null, h('h3', null, tx('wz.title')), h('p', null, tx('wz.intro'))));
  const wrap = h('div', { class: 'wz' }, head, body);
  const toggle = (ids: string[], on: boolean) => { for (const id of ids) if (on) chosen.add(id); else chosen.delete(id); paint(); };
  const opt = (m: 'core' | 'bundles', title: string, sub: string) => h('label', { class: 'wz-opt' + (mode === m ? ' on' : '') },
    h('input', { type: 'radio', name: 'wzm', 'data-k': 'm:' + m, checked: mode === m, onChange: () => { mode = m; paint(); } }), h('div', null, h('b', null, title), h('div', { class: 'wz-sub' }, sub)));
  function paint(): void {
    const scroller = d.el.querySelector<HTMLElement>('.dlg-body')!; const top = scroller.scrollTop; const k = (document.activeElement as HTMLElement | null)?.dataset.k;
    const sel = [...chosen].map((id) => byId.get(id)!).filter(Boolean);
    const bl = BUNDLES.filter((b) => members(b).length);
    const kids: (HTMLElement | null)[] = [opt('core', tx('wz.coreOnly') + ' · ' + tx('wz.default'), tx('wz.coreOnlyDesc')), opt('bundles', tx('wz.bundles'), tx('wz.bundlesDesc')),
      !r.registry.ok && r.registry.error ? h('div', { class: 'wz-warn', role: 'status' }, icon('warn', 14), tx('wz.offline')) : null];
    if (mode === 'bundles') {
      if (!avail.length) kids.push(h('div', { class: 'wz-empty' }, tx('wz.none')));
      else {
        kids.push(h('div', { class: 'wz-grid' }, ...bl.map((b) => {
          const ms = members(b); const n = ms.filter((p) => chosen.has(p.id)).length; const cb = h('input', { type: 'checkbox', 'data-k': 'b:' + b, checked: n === ms.length, 'aria-label': tx(('bundle.' + b) as XKey) });
          cb.indeterminate = n > 0 && n < ms.length; cb.addEventListener('change', () => toggle(ms.map((p) => p.id), cb.checked));
          return h('label', { class: 'wz-b' + (n ? ' on' : '') }, cb, h('div', { class: 'wz-bt' }, h('div', { class: 'wz-bn' }, h('b', null, tx(('bundle.' + b) as XKey)), h('span', null, sizeOf(ms))),
            h('div', { class: 'wz-bl' }, ms.map((p) => p.name).join(', '))));
        })));
        kids.push(h('button', { type: 'button', class: 'wz-fine', 'data-k': 'fine', onClick: () => { fine = !fine; paint(); }, 'aria-expanded': String(fine) }, icon(fine ? 'chevdown' : 'chev', 14), tx('wz.fine')));
        if (fine) kids.push(h('div', { class: 'wz-list' }, ...[...avail].sort((a, b) => (a.tiobe ?? 999) - (b.tiobe ?? 999) || a.name.localeCompare(b.name)).map((p) => h('label', { class: 'wz-p', title: desc(p) },
          h('input', { type: 'checkbox', 'data-k': 'p:' + p.id, checked: chosen.has(p.id), onChange: (e: Event) => toggle([p.id], (e.target as HTMLInputElement).checked) }), h('span', { class: 'wz-ic' }, p.icon), h('span', { class: 'wz-pn' }, p.name),
          h('span', { class: 'wz-sub' }, p.sizeMB ? mb(p.sizeMB) : '')))));
      }
    }
    body.replaceChildren(...kids.filter((x): x is HTMLElement => !!x));
    scroller.scrollTop = top; if (k) body.querySelector<HTMLElement>(`[data-k="${k}"]`)?.focus();
    const n = mode === 'bundles' ? sel.length : 0;
    go.textContent = n ? tx('wz.installN', { n }) : tx('wz.startCore');
    note.textContent = n ? tx('wz.total', { size: sizeOf(sel) }) : tx('wz.later');
  }
  // closing without a choice keeps the default: the core only
  const d = openDialog<'go' | 'skip'>({ window: true, size: 'lg', title: tx('wz.title'), className: 'dlg-wizard', cancel: 'skip', body: wrap,
    buttons: [{ label: tx('wz.startCore'), value: 'go', role: 'default' }],
    beforeClose: async () => {
      d.setBusy(true); go.textContent = tx('wz.working');
      try {
        const ids = mode === 'bundles' ? [...chosen] : []; const { jobIds } = await px.firstRun(ids);
        jobIds.forEach((id, i) => track(`firstrun:${i}`, jobIds.length === ids.length ? byId.get(ids[i])?.name ?? id : 'setup', id));
        void refreshLangs(); if (jobIds.length) showPanel('langs'); return true;
      } catch (e) { d.setBusy(false); paint(); toast(errText(e), 'err'); return false; }
    } });
  const go = d.el.querySelector<HTMLElement>('.dlg-foot .btn.primary')!;
  d.el.querySelector('.dlg-foot')!.prepend(note);
  void d.result.then((v) => { if (v === 'skip') void px.firstRun([]).catch(() => undefined); });
  paint(); body.querySelector<HTMLElement>('input:checked')?.focus();
}
