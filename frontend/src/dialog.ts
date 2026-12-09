// Dialogs on the native <dialog> element: focus moves inside and is trapped, Escape cancels, focus returns
// to the opener. Button order follows the visitor's OS (default button last on macOS/Linux, first on Windows).
import { h, icon } from './util';
import { primaryLast } from './platform';
import { t } from './i18n';

export interface DialogButton<T> {
  label: string; value: T;
  /** 'default' = primary (Enter), 'cancel' = Escape value, 'destructive' = red primary, 'plain' = secondary */
  role?: 'default' | 'cancel' | 'destructive' | 'plain';
  /** kept on the leading edge, apart from the others (e.g. "Don't Save", "Reset") */
  leading?: boolean;
}
export interface DialogOpts<T> {
  title?: string; message?: string; body?: Node | null;
  buttons?: DialogButton<T>[];
  /** sm 360px alert, md 480px, lg 720px, xl 920px (master-detail windows) */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** value when dismissed with Escape or the close button */
  cancel: T;
  className?: string;
  /** element to focus first (defaults to the first field, else the default button) */
  focus?: HTMLElement | null;
  /** a window-style dialog: title bar with a close button instead of an alert layout */
  window?: boolean;
  /** called before closing with a button value; return false to keep the dialog open */
  beforeClose?: (v: T) => boolean | Promise<boolean>;
}
export interface DialogHandle<T> { el: HTMLDialogElement; close: (v: T) => void; result: Promise<T>; setBusy: (busy: boolean) => void }

/** Opens a dialog; `result` resolves with the chosen value. Only one dialog at a time: a new one replaces the open one. */
/** Drops the open dialog at once: its node is removed and its result resolves with its cancel value. */
let replaceOpen: (() => void) | null = null;

export function openDialog<T>(o: DialogOpts<T>): DialogHandle<T> {
  replaceOpen?.();
  const prev = document.activeElement as HTMLElement | null;
  let resolve!: (v: T) => void; const result = new Promise<T>((r) => { resolve = r; });
  let done = false;
  const dlg = h('dialog', { class: `dlg dlg-${o.size ?? 'sm'}${o.window ? ' dlg-window' : ' dlg-alert'} ${o.className ?? ''}`, 'aria-modal': 'true' }) as HTMLDialogElement;
  const titleId = 'dlg-t-' + Math.random().toString(36).slice(2, 8);
  const finish = (v: T) => {
    if (done) return; done = true;
    dlg.classList.add('closing');
    const end = () => { if (replaceOpen === drop) replaceOpen = null; dlg.close(); dlg.remove(); if (prev?.isConnected) prev.focus(); resolve(v); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) end(); else setTimeout(end, 80);
  };
  const close = async (v: T) => { if (done) return; if (o.beforeClose && v !== o.cancel && !(await o.beforeClose(v))) return; finish(v); };
  const btns = (o.buttons ?? []).map((b) => h('button', {
    type: 'button', class: 'btn' + (b.role === 'default' ? ' primary' : b.role === 'destructive' ? ' destructive' : ''),
    'data-role': b.role ?? 'plain', onClick: () => void close(b.value),
  }, b.label));
  const lead = btns.filter((_, i) => o.buttons![i].leading);
  const rest = btns.filter((_, i) => !o.buttons![i].leading);
  // order the trailing group: default button last (macOS, Linux) or first (Windows)
  const isDef = (b: HTMLElement) => b.dataset.role === 'default' || b.dataset.role === 'destructive';
  rest.sort((a, b) => (isDef(a) === isDef(b) ? 0 : (isDef(a) ? 1 : -1) * (primaryLast ? 1 : -1)));
  const foot = btns.length ? h('div', { class: 'dlg-foot' }, ...lead, h('div', { class: 'grow' }), ...rest) : null;
  if (o.window) {
    dlg.append(h('header', { class: 'dlg-head' }, h('h2', { id: titleId }, o.title ?? ''),
      h('button', { type: 'button', class: 'icon-btn sm dlg-x', 'aria-label': t('common.close'), onClick: () => finish(o.cancel) }, icon('x', 14))),
    h('div', { class: 'dlg-body' }, o.message ? h('p', { class: 'dlg-msg' }, o.message) : null, o.body ?? null), ...(foot ? [foot] : []));
  } else {
    dlg.append(h('div', { class: 'dlg-body' }, o.title ? h('h2', { id: titleId }, o.title) : null, o.message ? h('p', { class: 'dlg-msg' }, o.message) : null, o.body ?? null), ...(foot ? [foot] : []));
  }
  if (o.title) dlg.setAttribute('aria-labelledby', titleId);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(o.cancel); });
  dlg.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.altKey) return;
    const tg = e.target as HTMLElement;
    if (tg.tagName === 'TEXTAREA' || tg.tagName === 'BUTTON' || tg.closest('[data-enter-ignore]')) return;
    const def = btns.find((b) => isDef(b) && !b.hasAttribute('disabled'));
    if (def) { e.preventDefault(); def.click(); }
  });
  // click on the backdrop dismisses alerts only (a window keeps its edits)
  dlg.addEventListener('mousedown', (e) => { if (e.target === dlg && !o.window) { const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) finish(o.cancel); } });
  // a newer dialog replaces this one: no animation and no focus restore (the new dialog takes focus)
  const drop = () => { if (replaceOpen === drop) replaceOpen = null; if (done) return; done = true; dlg.close(); dlg.remove(); resolve(o.cancel); };
  replaceOpen = drop;
  document.body.append(dlg); dlg.showModal();
  const first = o.focus ?? dlg.querySelector<HTMLElement>('.dlg-body input:not([type=hidden]):not([disabled]),.dlg-body select,.dlg-body textarea') ?? btns.find(isDef) ?? btns[0];
  first?.focus();
  return { el: dlg, close: (v) => void close(v), result, setBusy: (b) => { btns.forEach((x) => { x.toggleAttribute('disabled', b); }); dlg.classList.toggle('busy', b); } };
}

/** Informational alert with a single OK. */
export const alertDlg = (title: string, message?: string) =>
  openDialog({ title, message, cancel: undefined, buttons: [{ label: t('common.ok'), value: undefined, role: 'default' }] }).result;

/** Confirmation: resolves true when the action button is chosen. `destructive` paints it red (HIG: never default to OK for a destructive action). */
export const confirmDlg = (message: string, ok = t('common.ok'), destructive = false, title?: string) =>
  openDialog<boolean>({ title: title ?? message, message: title ? message : undefined, cancel: false,
    buttons: [{ label: t('common.cancel'), value: false, role: 'cancel' }, { label: ok, value: true, role: destructive ? 'destructive' : 'default' }] }).result;

/** Single-field prompt. Resolves the trimmed text, or null when cancelled. `validate` returns an error message or ''. */
export function promptDlg(message: string, value = '', opts: { title?: string; ok?: string; placeholder?: string; selectStem?: boolean; validate?: (v: string) => string } = {}): Promise<string | null> {
  const inp = h('input', { value, spellcheck: 'false', autocomplete: 'off', placeholder: opts.placeholder ?? '', 'aria-label': message });
  const err = h('div', { class: 'dlg-err', role: 'alert' });
  const check = () => { const m = opts.validate?.(inp.value.trim()) ?? ''; err.textContent = m; inp.setAttribute('aria-invalid', String(!!m)); return !m; };
  inp.addEventListener('input', () => { if (err.textContent) check(); });
  const d = openDialog<string | null>({ title: opts.title ?? message, message: opts.title ? message : undefined, cancel: null,
    body: h('div', { class: 'dlg-field' }, inp, err),
    buttons: [{ label: t('common.cancel'), value: null, role: 'cancel' }, { label: opts.ok ?? t('common.ok'), value: '', role: 'default' }],
    beforeClose: () => check() && !!inp.value.trim() });
  const dot = value.lastIndexOf('.'); inp.setSelectionRange(0, opts.selectStem !== false && dot > 0 ? dot : value.length);
  return d.result.then((v) => (v === null ? null : inp.value.trim()));
}
