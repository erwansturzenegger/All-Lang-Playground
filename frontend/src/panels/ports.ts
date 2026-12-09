import { useExtCss } from '../ext-css';
import { state, on } from '../state';
import { t } from '../i18n';
import { ps } from './strings';
import { h, icon, toast, safeUrl } from '../util';
import { openPreview } from '../editor';
import { ibtn, panelHead } from './ui';

let list: HTMLElement;
function render(): void {
  if (!list) return;
  list.replaceChildren(...(state.ports.length ? state.ports.map((p) => {
    const url = safeUrl(p.url || `/${p.port}/`) ?? `/${p.port}/`;
    return h('div', { class: 'prow' }, h('span', { class: 'state-dot ok', title: ps('po.forwarded') }),
      h('div', { class: 'pr-main' }, h('b', { class: 'mono' }, ':' + p.port), h('span', { class: 'dim pr-sub' }, `${p.comm}${p.session ? ' · ' + p.session : ''} · pid ${p.pid}`)),
      h('div', { class: 'pr-act' }, ibtn('ext', ps('po.openTab'), () => { window.open(url, '_blank', 'noopener'); }), ibtn('globe', ps('po.preview'), () => openPreview(url))));
  }) : [h('div', { class: 'empty-state' }, icon('plug', 22), h('div', { class: 'es-t' }, t('ports.none')), h('div', { class: 'es-h' }, ps('po.emptyHint')))]));
}
export function mountPorts(el: HTMLElement): void {
  useExtCss();
  const inp = h('input', { placeholder: t('ports.placeholder'), inputmode: 'numeric', 'aria-label': t('ports.manual') });
  const port = () => { const n = parseInt(inp.value, 10); if (!(n >= 1 && n <= 65535)) { toast(t('ports.invalid'), 'err'); return 0; } return n; };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const n = port(); if (n) openPreview(`/${n}/`); } });
  list = h('div', { class: 'plist' });
  el.append(panelHead(t('panel.ports')), h('div', { class: 'pfield' }, inp, h('button', { class: 'btn', type: 'button', onClick: () => { const n = port(); if (n) openPreview(`/${n}/`); } }, t('ports.preview')),
    h('button', { class: 'btn', type: 'button', onClick: () => { const n = port(); if (n) window.open(`/${n}/`, '_blank', 'noopener'); } }, t('ports.open'))), list);
  on('ports', render); render();
}
