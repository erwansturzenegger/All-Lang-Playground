import { api, errText, type GrepHit } from '../api';
import { t } from '../i18n';
import { ps } from './strings';
import { h, icon, debounce, basename, dirname, fileBadge, toast } from '../util';
import { openFile } from '../editor';
import { commandKeys } from '../commands';
import { keyLabel } from '../platform';
import { panelHead } from './ui';

let inp: HTMLInputElement, res: HTMLElement; let mode: 'name' | 'grep' = 'grep'; let seq = 0; let modeBtns: HTMLElement[] = [];
const hint = () => h('div', { class: 'empty-state' }, icon('search', 22), h('div', { class: 'es-h' }, ps(mode === 'grep' ? 'sr.hintContent' : 'sr.hintNames')),
  commandKeys('edit.findInFiles') ? h('div', { class: 'es-h es-k' }, ps('sr.shortcut', { keys: keyLabel(commandKeys('edit.findInFiles')) })) : null);
const go = (p: string, line?: number) => ({ onClick: () => void openFile(p, line), onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') void openFile(p, line); } });
/** Wraps the matches of q in <mark> (case-insensitive, plain text). */
function mark(text: string, q: string): (Node | string)[] {
  const i = text.toLowerCase().indexOf(q.toLowerCase()); if (i < 0 || !q) return [text];
  return [text.slice(0, i), h('mark', null, text.slice(i, i + q.length)), text.slice(i + q.length)];
}
async function run(): Promise<void> {
  const q = inp.value.trim(); const my = ++seq; if (!q) { res.replaceChildren(hint()); return; }
  res.replaceChildren(h('div', { class: 'empty' }, t('search.searching')));
  try {
    if (mode === 'name') { const r = await api.search(q, 200); if (my !== seq) return;
      res.replaceChildren(...(r.length ? r.map((p) => h('div', { class: 'srow', tabindex: '0', ...go(p) }, fileBadge(basename(p)), h('span', null, basename(p)), h('span', { class: 'dim' }, dirname(p)))) : [h('div', { class: 'empty' }, t('common.noResults'))]));
    } else { const r = await api.grep(q, 500); if (my !== seq) return; const by = new Map<string, GrepHit[]>(); r.forEach((x) => { const a = by.get(x.path); if (a) a.push(x); else by.set(x.path, [x]); });
      const out: HTMLElement[] = [];
      for (const [p, hits] of by) { out.push(h('div', { class: 'sfile' }, fileBadge(basename(p)), h('span', null, basename(p)), h('span', { class: 'dim' }, dirname(p)), h('span', { class: 'badge n' }, String(hits.length))));
        for (const x of hits) out.push(h('div', { class: 'srow hit', tabindex: '0', ...go(x.path, x.line) }, h('span', { class: 'ln' }, String(x.line)), h('span', { class: 'tx' }, ...mark(x.text.trim().slice(0, 200), q)))); }
      res.replaceChildren(...(out.length ? out : [h('div', { class: 'empty' }, t('common.noResults'))])); }
  } catch (e) { if (my === seq) { res.replaceChildren(); toast(errText(e), 'err'); } }
}
function setMode(m: 'name' | 'grep'): void { mode = m; modeBtns[0].setAttribute('aria-checked', String(m === 'name')); modeBtns[1].setAttribute('aria-checked', String(m === 'grep')); void run(); }
export function focusSearch(m: 'name' | 'grep' = 'grep'): void { setMode(m); inp.focus(); inp.select(); }
export function mountSearch(el: HTMLElement): void {
  inp = h('input', { type: 'search', placeholder: t('search.placeholder'), 'aria-label': t('panel.search'), spellcheck: 'false' }); inp.addEventListener('input', debounce(() => void run(), 250));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') void run(); });
  modeBtns = [h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', onClick: () => setMode('name') }, t('search.names')), h('button', { type: 'button', role: 'radio', 'aria-checked': 'true', onClick: () => setMode('grep') }, t('search.content'))];
  res = h('div', { class: 'sres' }, hint());
  el.append(panelHead(t('panel.search')), h('div', { class: 'pfield' }, inp), h('div', { class: 'pseg' }, h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': ps('sr.mode') }, ...modeBtns)), res);
}
