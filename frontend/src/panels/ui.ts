// Small building blocks shared by the side panels and the bottom panel.
import { h, icon } from '../util';
import { commandKeys, commandLabel } from '../commands';
import { keyLabel } from '../platform';

/** Small icon button with tooltip and accessible name (24px, HIG small control). */
export function ibtn(name: string, title: string, onClick: (e: MouseEvent) => void, cls = ''): HTMLButtonElement {
  return h('button', { class: 'icon-btn sm ' + cls, type: 'button', title, 'aria-label': title.replace(/\s*\([^)]*\)$/, ''), onClick }, icon(name, 15));
}
/** Tooltip text of a command: its label (no ellipsis) and shortcut. */
export function tip(id: string, label = commandLabel(id)): string {
  const k = keyLabel(commandKeys(id)); const l = label.replace(/…$/, '');
  return k ? `${l} (${k})` : l;
}
/** Panel header: title (uppercased by CSS) and trailing actions. */
export function panelHead(title: string, ...actions: (HTMLElement | null)[]): HTMLElement {
  return h('div', { class: 'ph' }, h('span', { class: 'ph-t' }, title), h('span', { class: 'grow' }), ...actions);
}
/** Collapsible section with a 24px header; `open` state is remembered under `key`. */
export function section(key: string, title: string, content: () => HTMLElement[], opts: { actions?: HTMLElement[]; open?: boolean; onToggle?: (open: boolean) => void } = {}): HTMLElement {
  const sk = 'sec.' + key; let open = readOpen(sk, opts.open ?? true);
  const body = h('div', { class: 'sec-b' }); const chev = h('span', { class: 'chev' + (open ? ' open' : '') }, icon('chev', 12));
  const head = h('div', { class: 'sec-h', role: 'button', tabindex: '0', 'aria-expanded': String(open) }, chev, h('span', { class: 'sec-t' }, title), h('span', { class: 'grow' }), ...(opts.actions ?? []));
  const fill = () => { body.replaceChildren(...(open ? content() : [])); body.classList.toggle('hidden', !open); };
  const toggle = () => { open = !open; writeOpen(sk, open); chev.classList.toggle('open', open); head.setAttribute('aria-expanded', String(open)); fill(); opts.onToggle?.(open); };
  head.addEventListener('click', (e) => { if (!(e.target as Element).closest('button')) toggle(); });
  head.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === head) { e.preventDefault(); toggle(); } });
  fill(); return h('div', { class: 'sec' }, head, body);
}
const readOpen = (k: string, d: boolean): boolean => { try { const v = localStorage.getItem('pg.' + k); return v == null ? d : v === '1'; } catch { return d; } };
const writeOpen = (k: string, v: boolean) => { try { localStorage.setItem('pg.' + k, v ? '1' : '0'); } catch { /* ignore */ } };
