import { api, errText, type GrepHit } from '../api';
import { t } from '../i18n';
import { h, debounce, basename, dirname, fileBadge, toast } from '../util';
import { openFile } from '../editor';

let inp: HTMLInputElement, res: HTMLElement; let mode: 'name' | 'grep' = 'grep'; let seq = 0; let modeBtns: HTMLElement[] = [];
async function run(): Promise<void> {
  const q = inp.value.trim(); const my = ++seq; if (!q) { res.replaceChildren(); return; }
  res.replaceChildren(h('div', { class: 'empty' }, t('search.searching')));
  try {
    if (mode === 'name') { const r = await api.search(q, 200); if (my !== seq) return;
      res.replaceChildren(...(r.length ? r.map((p) => h('div', { class: 'srow', tabindex: '0', onClick: () => void openFile(p), onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') void openFile(p); } }, fileBadge(basename(p)), h('span', null, basename(p)), h('span', { class: 'dim' }, ' ' + dirname(p)))) : [h('div', { class: 'empty' }, t('common.noResults'))]));
    } else { const r = await api.grep(q, 500); if (my !== seq) return; const by = new Map<string, GrepHit[]>(); r.forEach((x) => { const a = by.get(x.path); if (a) a.push(x); else by.set(x.path, [x]); });
      const out: HTMLElement[] = [];
      for (const [p, hits] of by) { out.push(h('div', { class: 'sfile' }, fileBadge(basename(p)), h('b', null, basename(p)), h('span', { class: 'dim' }, ' ' + dirname(p) + ` (${hits.length})`)));
        for (const x of hits) out.push(h('div', { class: 'srow hit', tabindex: '0', onClick: () => void openFile(x.path, x.line), onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') void openFile(x.path, x.line); } }, h('span', { class: 'ln' }, String(x.line)), h('span', { class: 'tx' }, x.text.trim().slice(0, 200)))); }
      res.replaceChildren(...(out.length ? out : [h('div', { class: 'empty' }, t('common.noResults'))])); }
  } catch (e) { if (my === seq) { res.replaceChildren(); toast(errText(e), 'err'); } }
}
function setMode(m: 'name' | 'grep'): void { mode = m; modeBtns[0].classList.toggle('on', m === 'name'); modeBtns[1].classList.toggle('on', m === 'grep'); void run(); }
export function focusSearch(m: 'name' | 'grep' = 'grep'): void { setMode(m); inp.focus(); inp.select(); }
export function mountSearch(el: HTMLElement): void {
  inp = h('input', { placeholder: t('search.placeholder'), 'aria-label': t('panel.search'), spellcheck: 'false' }); inp.addEventListener('input', debounce(() => void run(), 250));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') void run(); });
  modeBtns = [h('button', { onClick: () => setMode('name') }, t('search.names')), h('button', { class: 'on', onClick: () => setMode('grep') }, t('search.content'))];
  res = h('div', { class: 'sres' });
  el.append(h('div', { class: 'ph' }, h('span', null, t('panel.search').toUpperCase())), h('div', { class: 'p-manual' }, inp), h('div', { class: 'seg' }, ...modeBtns), res);
}
