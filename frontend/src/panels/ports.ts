import { useExtCss } from '../ext-css';
import { state, on } from '../state';
import { t } from '../i18n';
import { h, iconBtn, toast } from '../util';
import { openPreview } from '../editor';

let list: HTMLElement;
function render(): void {
  if (!list) return;
  list.replaceChildren(...(state.ports.length ? state.ports.map((p) => h('div', { class: 'prow' },
    h('div', { class: 'pr-main' }, h('b', null, ':' + p.port), h('span', { class: 'dim' }, ` ${p.comm}${p.session ? ' · ' + p.session : ''} · pid ${p.pid}`)),
    h('div', { class: 'pr-act' }, h('a', { href: p.url || `/${p.port}/`, target: '_blank', rel: 'noopener', class: 'btn' }, t('ports.open')),
      h('button', { onClick: () => openPreview(p.url || `/${p.port}/`) }, t('ports.preview'))))) : [h('div', { class: 'empty' }, t('ports.none'))]));
}
export function mountPorts(el: HTMLElement): void {
  useExtCss();
  const inp = h('input', { placeholder: t('ports.placeholder'), inputmode: 'numeric', 'aria-label': t('ports.manual') });
  const port = () => { const n = parseInt(inp.value, 10); if (!(n >= 1 && n <= 65535)) { toast(t('ports.invalid'), 'err'); return 0; } return n; };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const n = port(); if (n) openPreview(`/${n}/`); } });
  list = h('div', { class: 'plist' });
  el.append(h('div', { class: 'ph' }, h('span', null, 'PORTS')),
    h('div', { class: 'p-manual' }, inp, h('button', { onClick: () => { const n = port(); if (n) openPreview(`/${n}/`); } }, t('ports.preview')),
      h('button', { onClick: () => { const n = port(); if (n) window.open(`/${n}/`, '_blank', 'noopener'); } }, t('ports.open'))), list);
  on('ports', render); render(); void iconBtn;
}
