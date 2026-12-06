import { h, iconBtn } from '../util';
import { t } from '../i18n';

export interface Preview { el: HTMLElement; load(url: string): void; dispose(): void }
export function createPreview(): Preview {
  const frame = h('iframe', { class: 'pv-frame', title: t('preview.title'), sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads' });
  const url = h('input', { class: 'pv-url', spellcheck: 'false', 'aria-label': t('preview.url'), placeholder: '/8080/' });
  const go = () => { let v = url.value.trim(); if (/^\d{2,5}$/.test(v)) v = `/${v}/`; if (v && !/^(https?:)?\/\//.test(v) && !v.startsWith('/')) v = '/' + v; url.value = v; frame.src = v; };
  url.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  frame.addEventListener('load', () => { try { const p = frame.contentWindow?.location.pathname; if (p && p !== 'blank') url.value = p + (frame.contentWindow!.location.search ?? ''); } catch { /* cross-origin */ } });
  const el = h('div', { class: 'preview' },
    h('div', { class: 'pv-bar' }, iconBtn('refresh', t('preview.reload'), () => { try { frame.contentWindow?.location.reload(); } catch { frame.src = frame.src; } }), url,
      iconBtn('ext', t('preview.newTab'), () => window.open(url.value || '/', '_blank', 'noopener'))), frame);
  return { el, load(u) { url.value = u; go(); }, dispose() { frame.src = 'about:blank'; frame.remove(); } };
}
