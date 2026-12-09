// Menu engine shared by the menu bar and every context menu (lazy: loaded on first use).
import { h, icon, type MenuItem, type MenuOpts } from './util';
import { commandLabel, commandKeys, isBound, isEnabled, isChecked, runCommand } from './commands';
import { keyLabel } from './platform';
import css from './menu.xcss';

export type { MenuOpts };
interface Opts extends Omit<MenuOpts, 'onClose'> { focusFirst?: boolean; onClose?: (selected: boolean) => void }
let styled = false;
let closeCurrent: (() => void) | null = null;
/** Closes the open menu, if any. */
export const closeMenu = (): void => closeCurrent?.();

/** Fills label, shortcut, enabled and checked state from the command registry for items that name a command. */
function resolve(it: MenuItem, showKeys: boolean): MenuItem {
  const id = it.id; const r = { ...it };
  if (id) {
    r.label = it.label || commandLabel(id);
    if (it.hint === undefined) r.hint = keyLabel(commandKeys(id));
    r.disabled = it.disabled ?? (!isBound(id) || !isEnabled(id));
    if (it.checked === undefined) r.checked = isChecked(id);
    if (!it.sub) r.run = () => { runCommand(id); };
  }
  if (r.sub && !r.sub.length) r.disabled = true;
  if (!showKeys) r.hint = undefined;
  return r;
}

/** Opens a menu at (x, y), or under `anchor`; items with `sub` open a nested menu (hover, click or ArrowRight). */
export function openMenu(x: number, y: number, items: MenuItem[], o: Opts = {}): void {
  if (!styled) { styled = true; document.head.append(h('style', null, css)); }
  closeCurrent?.();
  const showKeys = !!o.showKeys; const prev = document.activeElement as HTMLElement | null;
  const menus: HTMLElement[] = [];
  const kill = (m: HTMLElement, fade: boolean) => { if (!fade) { m.remove(); return; } m.classList.add('out'); setTimeout(() => m.remove(), 80); };
  const closeFrom = (lvl: number, fade = true) => { for (const m of menus.splice(lvl)) kill(m, fade); };
  let closed = false;
  const close = (selected = false, fade = true) => {
    if (closed) return; closed = true; closeCurrent = null; closeFrom(0, fade);
    removeEventListener('mousedown', away, true); removeEventListener('blur', blur); removeEventListener('keydown', key, true);
    if (prev?.isConnected) prev.focus({ preventScroll: true });
    o.onClose?.(selected);
  };
  closeCurrent = () => close(false, false);
  const place = (m: HTMLElement, px: number, py: number, alt?: number) => {
    const r = m.getBoundingClientRect();
    const over = px + r.width > innerWidth - 4;
    m.style.left = Math.max(4, !over ? px : alt !== undefined ? alt - r.width : innerWidth - r.width - 4) + 'px';
    m.style.top = Math.max(4, Math.min(py, innerHeight - r.height - 4)) + 'px';
  };
  const first = (m: HTMLElement) => m.querySelector<HTMLButtonElement>(':scope>button:not([disabled])');
  const build = (list0: MenuItem[], lvl: number, px: number, py: number, alt?: number): HTMLElement => {
    const res = list0.map((it) => resolve(it, showKeys));
    // no separator at the edges or twice in a row
    const list = res.filter((it, i, a) => !it.sep || (i > 0 && i < a.length - 1 && !a[i - 1].sep && a.slice(i + 1).some((n) => !n.sep)));
    const hasCk = list.some((it) => it.checked !== undefined); const hasIc = list.some((it) => it.icon);
    const m = h('div', { class: 'ctx material', role: 'menu', tabindex: '-1' });
    let timer = 0;
    const clearOpen = () => m.querySelectorAll('.open').forEach((n) => n.classList.remove('open'));
    const openSub = (b: HTMLElement, it: MenuItem, focus: boolean) => {
      if (menus[lvl + 1]?.dataset.of === it.label) { if (focus) first(menus[lvl + 1])?.focus(); return; }
      closeFrom(lvl + 1); const r = b.getBoundingClientRect();
      const sm = build(it.sub!, lvl + 1, r.right + 2, r.top - 6, r.left - 2); sm.dataset.of = it.label;
      clearOpen(); b.classList.add('open');
      if (focus) first(sm)?.focus();
    };
    for (const it of list) {
      if (it.sep) { m.append(h('div', { class: 'sep', role: 'separator' })); continue; }
      const b: HTMLButtonElement = h('button', { type: 'button', class: (it.danger ? 'danger' : '') + (it.sub ? ' has-sub' : ''), role: it.checked === undefined ? 'menuitem' : 'menuitemcheckbox',
        'aria-checked': it.checked === undefined ? null : String(it.checked), 'aria-haspopup': it.sub ? 'menu' : null, disabled: it.disabled, tabindex: '-1',
        onClick: () => { if (it.sub) openSub(b, it, true); else { close(true); it.run(); } },
        onMouseenter: () => { clearTimeout(timer); if (it.disabled) return; b.focus({ preventScroll: true }); timer = window.setTimeout(() => { if (it.sub) openSub(b, it, false); else { closeFrom(lvl + 1); clearOpen(); } }, it.sub ? 60 : 120); },
      },
      hasCk ? h('span', { class: 'ck' }, it.checked ? icon('check', 12) : null) : null, hasIc ? h('span', { class: 'ic' }, it.icon ? icon(it.icon, 14) : null) : null,
      h('span', { class: 'ml' }, it.label), it.hint ? h('span', { class: 'mk' }, it.hint) : null, it.sub ? h('span', { class: 'sa' }, icon('chev', 12)) : null);
      m.append(b);
      if (it.sub) b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); openSub(b, it, true); } });
    }
    let buf = ''; let bufT = 0;
    m.addEventListener('keydown', (e) => {
      const bs = [...m.querySelectorAll<HTMLButtonElement>(':scope>button:not([disabled])')]; const i = bs.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); bs[i < 0 ? bs.length - 1 : (i - 1 + bs.length) % bs.length]?.focus(); }
      else if (e.key === 'Home') { e.preventDefault(); bs[0]?.focus(); }
      else if (e.key === 'End') { e.preventDefault(); bs[bs.length - 1]?.focus(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); if (lvl > 0) { closeFrom(lvl); menus[lvl - 1]?.querySelector<HTMLButtonElement>('.open')?.focus(); } else o.onNavigate?.(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); o.onNavigate?.(1); }
      else if (e.key === 'Tab') e.preventDefault();
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
        buf += e.key.toLowerCase(); clearTimeout(bufT); bufT = window.setTimeout(() => { buf = ''; }, 600);
        // a repeated single letter cycles through the items that start with it
        const q = buf.length > 1 && [...buf].every((c) => c === buf[0]) ? buf[0] : buf;
        const order = [...bs.slice(i + 1), ...bs.slice(0, i + 1)];
        (order.find((b2) => b2.textContent!.trim().toLowerCase().startsWith(q)))?.focus();
      }
    });
    m.addEventListener('mouseleave', () => clearTimeout(timer));
    document.body.append(m); menus[lvl] = m; place(m, px, py, alt);
    return m;
  };
  const away = (e: Event) => { if (!menus.some((m) => m.contains(e.target as Node))) close(); };
  const blur = () => close();
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return; e.stopPropagation();
    if (menus.length > 1) { const l = menus.length - 1; closeFrom(l); menus[l - 1].querySelector<HTMLButtonElement>('.open')?.focus(); } else close();
  };
  const root = build(items, 0, o.anchor ? o.anchor.left : x, o.anchor ? o.anchor.bottom + 3 : y, o.anchor?.right);
  root.focus({ preventScroll: true }); if (o.focusFirst) first(root)?.focus();
  addEventListener('mousedown', away, true); addEventListener('blur', blur); addEventListener('keydown', key, true);
}
