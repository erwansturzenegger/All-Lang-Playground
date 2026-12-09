import { t, lang } from './i18n';
import { recordNote } from './notifications';

type Child = Node | string | null | undefined | false;
type Props = { [k: string]: unknown };
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === 'style') el.setAttribute('style', String(v));
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c as Node | string);
  return el;
}
export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null;

const P: Record<string, string> = {
  files: 'M13 3H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7zM13 3v4h4M4 7v12a2 2 0 0 0 2 2h9',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  cpu: 'M7 7h10v10H7zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  plug: 'M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3',
  play: 'M7 4l13 8-13 8z', stop: 'M6 6h12v12H6z',
  restart: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
  plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
  chev: 'M9 6l6 6-6 6', refresh: 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14', upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  newfile: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11v6M9 14h6',
  newfolder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v6M9 13h6',
  uploadfolder: 'M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 16v-6M9 12.5l3-3 3 3',
  term: 'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  puzzle: 'M10 4a2 2 0 0 1 4 0v1h4v4h1a2 2 0 0 1 0 4h-1v5h-5v-1a2 2 0 0 0-4 0v1H4v-5h1a2 2 0 0 0 0-4H4V5h6z', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  check: 'M5 12l5 5 9-10', back: 'M15 6l-6 6 6 6',
  collapse: 'M7 4l5 5 5-5M7 20l5-5 5 5', format: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  bug: 'M9 7a3 3 0 0 1 6 0M7 9h10v5a5 5 0 0 1-10 0zM12 11v8M3 13h4M17 13h4M4 8l3 2M20 8l-3 2M4 19l3-2M20 19l-3-2',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z', stepover: 'M4 12a7 7 0 0 1 14-2M18 4v6h-6M11 19a1.5 1.5 0 1 0 0 .01',
  stepin: 'M12 3v11M7 9l5 5 5-5M12 20a1.5 1.5 0 1 0 0 .01', stepout: 'M12 15V4M7 9l5-5 5 5M12 20a1.5 1.5 0 1 0 0 .01',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  more: 'M5 12h.01M12 12h.01M19 12h.01', chevdown: 'M7 10l5 5 5-5', chevup: 'M7 14l5-5 5 5', chevleft: 'M15 6l-6 6 6 6',
  sidebar: 'M4 5h16v14H4zM9 5v14', panel: 'M4 5h16v14H4zM4 14h16', bell: 'M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01',
  error: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6', okc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
  keyboard: 'M3 7h18v10H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10', book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4', copy: 'M9 9h10v10H9zM5 15V5h10', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  filter: 'M4 5h16l-6 7v6l-4 2v-8z', home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5', minus: 'M5 12h14', dup: 'M8 8h11v11H8zM5 16V5h11',
  configs: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 5v4M7 15v4', layout: 'M4 5h16v14H4zM4 9h16M10 9v10', fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  logo: 'M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14', record: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  skull: 'M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14zM9 12h.01M15 12h.01',
};
export function icon(name: string, size = 16): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size));
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', P[name] ?? P.file);
  if (name === 'play' || name === 'stop' || name === 'pause') p.setAttribute('fill', 'currentColor');
  s.append(p); return s;
}
export function iconBtn(name: string, title: string, onClick: (e: MouseEvent) => void, cls = ''): HTMLButtonElement {
  return h('button', { class: 'ib ' + cls, title, 'aria-label': title, type: 'button', onClick }, icon(name, 15));
}

const num = (n: number, digits: number) => n.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
export function fmtBytes(n: number): string {
  if (!n) return '0'; const u = [t('unit.b'), t('unit.kb'), t('unit.mb'), t('unit.gb')]; let i = 0;
  while (n >= 1024 && i < 3) { n /= 1024; i++; }
  return num(n, n >= 100 || i === 0 ? 0 : 1) + ' ' + u[i];
}
export const fmtMB = (b: number) => b >= 1 << 30 ? num(b / (1 << 30), 2) + ' ' + t('unit.gb') : Math.round(b / 1048576) + ' ' + t('unit.mb');
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let t: number | undefined; return (...a: A) => { clearTimeout(t); t = window.setTimeout(() => fn(...a), ms); };
}
/** The URL resolved against the page when it is http(s), else null: never navigate to javascript:, data: or similar. */
export const safeUrl = (v: string): string | null => { try { const u = new URL(v, location.href); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; } catch { return null; } };
export const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const dirname = (p: string) => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
export const join = (a: string, b: string) => a ? a + '/' + b : b;
export const ext = (p: string) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i).toLowerCase() : ''; };

const EXT: Record<string, [string, string]> = {
  '.js': ['#e5c07b', 'JS'], '.mjs': ['#e5c07b', 'JS'], '.jsx': ['#61dafb', 'JSX'], '.ts': ['#4f8cff', 'TS'], '.tsx': ['#4f8cff', 'TSX'],
  '.py': ['#5aa9e6', 'PY'], '.java': ['#e76f51', 'JV'], '.kt': ['#a97bff', 'KT'], '.scala': ['#e05d5d', 'SC'], '.c': ['#6c8ebf', 'C'], '.h': ['#6c8ebf', 'H'],
  '.cpp': ['#6c8ebf', 'C+'], '.cc': ['#6c8ebf', 'C+'], '.hpp': ['#6c8ebf', 'H+'], '.rs': ['#e0875a', 'RS'], '.go': ['#4cc9d9', 'GO'], '.php': ['#8e8ed0', 'PH'],
  '.rb': ['#e0556b', 'RB'], '.cs': ['#7bc47f', 'C#'], '.lua': ['#4f8cff', 'LU'], '.sh': ['#7bc47f', 'SH'], '.html': ['#e8734a', 'HT'], '.css': ['#56a0e0', 'CS'],
  '.json': ['#e5c07b', '{}'], '.md': ['#9aa5b1', 'MD'], '.sql': ['#d19a66', 'SQ'], '.xml': ['#e8734a', 'XM'], '.yml': ['#cb6b8f', 'YM'], '.yaml': ['#cb6b8f', 'YM'],
  '.toml': ['#9aa5b1', 'TM'], '.dockerfile': ['#4f8cff', 'DK'],
};
export function fileBadge(name: string): HTMLElement {
  const e = name.toLowerCase() === 'dockerfile' ? '.dockerfile' : ext(name); const [c, t] = EXT[e] ?? ['#8a94a3', ''];
  return h('span', { class: 'fb', style: `color:${c}` }, t || '·');
}

const TOAST_ICON = { info: 'info', ok: 'okc', err: 'error' } as const;
/** Shows a toast element in the stack (bottom right): slides in, pauses its timer on hover, slides out. Returns its dismiss function. */
function showToast(kind: 'info' | 'ok' | 'err', body: Node[], ms: number): { el: HTMLElement; dismiss(): void } {
  let box = document.getElementById('toasts'); if (!box) { box = h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const el = h('div', { class: 'toast material ' + kind, role: kind === 'err' ? 'alert' : 'status' }, h('span', { class: 'ti' }, icon(TOAST_ICON[kind], 18)), h('div', { class: 'tb' }, body));
  while (box.children.length >= 4) box.firstElementChild?.remove();
  box.append(el);
  let left = ms, from = 0, timer = 0;
  const dismiss = () => { clearTimeout(timer); if (el.classList.contains('out')) return; el.classList.add('out'); setTimeout(() => el.remove(), 120); };
  const start = () => { if (ms <= 0) return; from = Date.now(); timer = window.setTimeout(dismiss, left); };
  const stop = () => { clearTimeout(timer); left -= Date.now() - from; };
  el.addEventListener('mouseenter', stop); el.addEventListener('mouseleave', start); el.addEventListener('focusin', stop); el.addEventListener('focusout', start);
  start(); return { el, dismiss };
}
/** Toast with an optional action button; every toast is also kept in the notification history. */
export function toast(msg: string, kind: 'info' | 'ok' | 'err' = 'info', ms = 3500, action?: { label: string; run: () => void }): void {
  recordNote(kind, msg);
  const { el, dismiss } = showToast(kind, [h('div', { class: 'tm' }, msg)], action ? Math.max(ms, 6000) : ms);
  if (action) el.querySelector('.tb')!.append(h('button', { class: 'btn sm quiet', type: 'button', onClick: () => { dismiss(); action.run(); } }, action.label));
}

/** Dialogs live in dialog.ts (native <dialog>); re-exported here for existing callers. */
export { confirmDlg, promptDlg, alertDlg, openDialog } from './dialog';

/** `id` = command id: label, shortcut, enabled and checked state come from the registry unless set explicitly. */
export interface MenuItem { label: string; run: () => void; danger?: boolean; sep?: boolean; hint?: string; disabled?: boolean; checked?: boolean; sub?: MenuItem[]; id?: string; icon?: string }
export const SEP: MenuItem = { label: '', sep: true, run: () => undefined };
export interface MenuOpts { anchor?: DOMRect; showKeys?: boolean; onClose?: () => void; onNavigate?: (dir: -1 | 1) => void }
/** Context menu (no shortcuts shown, per HIG); items with `sub` open a nested menu. The implementation is loaded on first use. */
export function contextMenu(x: number, y: number, items: MenuItem[], opts?: MenuOpts): void { void import('./menu').then((m) => m.openMenu(x, y, items, opts)); }
/** Make a splitter: drags and calls onMove(delta from start). */
export function dragger(el: HTMLElement, onStart: () => number, onMove: (start: number, dx: number, dy: number) => void, onEnd?: () => void): void {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); const s = onStart(), x0 = e.clientX, y0 = e.clientY;
    document.body.classList.add('dragging');
    const mv = (m: PointerEvent) => onMove(s, m.clientX - x0, m.clientY - y0);
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); document.body.classList.remove('dragging'); onEnd?.(); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
  });
}
export const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('pg.' + k); return v == null ? d : JSON.parse(v) as T; } catch { return d; } },
  set(k: string, v: unknown): void { try { localStorage.setItem('pg.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
};
export const visible = () => document.visibilityState === 'visible';

export function progressToast(msg: string): { set(msg: string, pct: number): void; close(delay?: number): void } {
  const bar = h('i'); const txt = h('div', { class: 'tm' }, msg); const { dismiss } = showToast('info', [txt, h('div', { class: 'gauge' }, bar)], 0);
  return { set(m, p) { txt.textContent = m; bar.style.width = Math.round(p * 100) + '%'; }, close(d = 1200) { recordNote('info', txt.textContent ?? msg); setTimeout(dismiss, d); } };
}
