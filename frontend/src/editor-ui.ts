// Menus and popovers of the editor area, loaded on first use: tab context menu, tab list, notifications, indentation.
import { defineDict, lang, t } from './i18n';
import { h, icon, dirname, toast, contextMenu, confirmDlg, SEP, type MenuItem } from './util';
import { commandLabel, runCommand } from './commands';
import { setPref, prefs } from './prefs';
import { tabs, active, activateTab, closeTab, closeOthers, closeAll, closeRight, type Tab } from './editor';
import { notifications, onNotifications, clearNotifications, markNotificationsSeen } from './notifications';
import css from './editor-ui.xcss';

const L = defineDict({
  closeRight: 'Close Tabs to the Right', copyPath: 'Copy Path', modified: 'Modified',
  revertTitle: 'Revert File', revert: 'Revert', revertMsg: 'Revert “{name}” to the version on disk? Your unsaved changes will be lost.',
  indent: 'Indent Using Spaces', notif: 'Notifications', clear: 'Clear', none: 'No notifications', spaces: '{n} spaces',
}, {
  closeRight: 'Fermer les onglets à droite', copyPath: 'Copier le chemin', modified: 'Modifié',
  revertTitle: 'Rétablir le fichier', revert: 'Rétablir', revertMsg: 'Rétablir « {name} » depuis la version sur le disque ? Vos modifications non enregistrées seront perdues.',
  indent: 'Indenter avec des espaces', notif: 'Notifications', clear: 'Effacer', none: 'Aucune notification', spaces: '{n} espaces',
});

export const confirmRevert = (name: string): Promise<boolean> => confirmDlg(L('revertMsg', { name }), L('revert'), true, L('revertTitle'));

const copy = (text: string) => { void navigator.clipboard?.writeText(text).then(() => toast(t('toast.copied'), 'ok', 1500), () => undefined); };

export function tabMenu(tb: Tab, x: number, y: number): void {
  const i = tabs.indexOf(tb);
  contextMenu(x, y, [
    { label: commandLabel('file.closeTab'), run: () => void closeTab(tb) },
    ...(tabs.length > 1 ? [{ label: commandLabel('file.closeOthers'), run: () => void closeOthers(tb) }] : []),
    ...(i < tabs.length - 1 ? [{ label: L('closeRight'), run: () => void closeRight(tb) }] : []),
    { label: commandLabel('file.closeAll'), run: () => void closeAll() },
    ...(tb.kind === 'file' ? [SEP, { label: L('copyPath'), run: () => copy(tb.path) },
      { label: commandLabel('go.reveal'), run: () => { activateTab(tb.id); runCommand('go.reveal', tb.path); } }] : []),
  ]);
}

/** The chevron at the end of the tab strip: every open tab, the active one checked. */
export function tabsMenu(anchor: HTMLElement): void {
  const r = anchor.getBoundingClientRect();
  contextMenu(r.right, r.bottom + 2, tabs.map<MenuItem>((tb) => ({ label: tb.title, hint: tb.dirty ? L('modified') : dirname(tb.path), checked: tb === active, run: () => activateTab(tb.id) })));
}

// ---- popovers anchored above a status bar item ----
let styled = false; let current: { anchor: HTMLElement; close: () => void } | null = null;
/** Opens a popover above its anchor; false when the click only closed the one that was open. */
function popover(anchor: HTMLElement, el: HTMLElement, onClose?: () => void): boolean {
  if (current) { const same = current.anchor === anchor; current.close(); if (same) return false; }
  if (!styled) { styled = true; document.head.append(h('style', null, css)); }
  el.classList.add('ed-pop', 'material'); document.body.append(el);
  const place = () => { const r = anchor.getBoundingClientRect(); el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, r.right - el.offsetWidth)) + 'px'; el.style.bottom = innerHeight - r.top + 6 + 'px'; };
  place(); anchor.setAttribute('aria-expanded', 'true');
  const close = () => {
    removeEventListener('mousedown', away, true); removeEventListener('keydown', key, true); removeEventListener('blur', close); removeEventListener('resize', close);
    anchor.setAttribute('aria-expanded', 'false'); onClose?.(); el.classList.add('out'); setTimeout(() => el.remove(), 80); if (current?.close === close) current = null;
  };
  const away = (e: Event) => { const n = e.target as Node; if (!el.contains(n) && !anchor.contains(n)) close(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); } };
  addEventListener('mousedown', away, true); addEventListener('keydown', key, true); addEventListener('blur', close); addEventListener('resize', close);
  current = { anchor, close }; return true;
}

/** Status bar "Spaces: N": quick choice of the indentation width. */
export function openTabSize(anchor: HTMLElement): void {
  const sizes = [...new Set([2, 4, 8, prefs.tabSize])].sort((a, b) => a - b);
  const pop = h('div', { role: 'dialog', 'aria-label': L('indent') }, h('div', { class: 'hd' }, L('indent')),
    h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': L('indent') }, sizes.map((n) =>
      h('button', { type: 'button', role: 'radio', 'aria-checked': String(n === prefs.tabSize), title: L('spaces', { n }), onClick: () => { setPref('tabSize', n); current?.close(); anchor.focus(); } }, String(n)))));
  popover(anchor, pop); pop.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
}

const fmtTime = (at: number) => new Date(at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
const KIND_ICON = { info: 'info', ok: 'okc', err: 'error' } as const;
/** Status bar bell: the session's toasts, newest first. */
export function openNotifications(anchor: HTMLElement): void {
  const list = h('div');
  const render = () => {
    const items = notifications();
    list.replaceChildren(items.length ? h('ul', null, items.map((n) => h('li', { class: n.kind }, h('span', { class: 'ni' }, icon(KIND_ICON[n.kind], 16)), h('div', { class: 'nm' }, n.msg), h('time', { datetime: new Date(n.at).toISOString() }, fmtTime(n.at)))))
      : h('div', { class: 'none' }, L('none')));
    clear.disabled = !items.length;
  };
  const clear = h('button', { class: 'btn sm quiet', type: 'button', onClick: () => clearNotifications() }, L('clear'));
  const pop = h('div', { class: 'np', role: 'dialog', 'aria-label': L('notif') }, h('div', { class: 'hd' }, h('span', null, L('notif')), clear), list);
  render(); markNotificationsSeen();
  let off: (() => void) | undefined;
  if (popover(anchor, pop, () => off?.())) off = onNotifications(() => { markNotificationsSeen(); render(); });
}
