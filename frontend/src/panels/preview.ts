import { h, icon, safeUrl } from '../util';
import { t } from '../i18n';

export interface Preview { el: HTMLElement; load(url: string): void; dispose(): void }
const btn = (name: string, title: string, onClick: () => void) => h('button', { class: 'icon-btn sm', type: 'button', title, 'aria-label': title, onClick }, icon(name, 15));
export function createPreview(): Preview {
  const frame = h('iframe', { class: 'pv-frame', title: t('preview.title'), sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads' });
  const url = h('input', { class: 'pv-url sm', spellcheck: 'false', 'aria-label': t('preview.url'), placeholder: '/8080/' });
  const go = () => { let v = url.value.trim(); if (/^\d{2,5}$/.test(v)) v = `/${v}/`; if (v && !/^(https?:)?\/\//.test(v) && !v.startsWith('/')) v = '/' + v; url.value = v; const s = safeUrl(v); if (s) frame.src = s; };
  url.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  frame.addEventListener('load', () => { try { const p = frame.contentWindow?.location.pathname; if (p && p !== 'blank') url.value = p + (frame.contentWindow!.location.search ?? ''); } catch { /* cross-origin */ } });
  const el = h('div', { class: 'preview' },
    h('div', { class: 'pv-bar' }, btn('refresh', t('preview.reload'), () => { try { frame.contentWindow?.location.reload(); } catch { frame.src = frame.src; } }), url,
      btn('ext', t('preview.newTab'), () => { const s = safeUrl(url.value || '/'); if (s) window.open(s, '_blank', 'noopener'); })), frame);
  return { el, load(u) { url.value = u; go(); }, dispose() { frame.src = 'about:blank'; frame.remove(); } };
}
