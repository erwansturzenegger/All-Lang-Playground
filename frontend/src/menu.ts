// Context menus (with submenus), loaded on the first right-click.
import { h, type MenuItem } from './util';
import css from './menu.xcss';

let styled = false;

/** Context menu; items with `sub` open a nested menu (hover, click or ArrowRight). */
export function openMenu(x: number, y: number, items: MenuItem[]): void {
  if (!styled) { styled = true; document.head.append(h('style', null, css)); }
  document.querySelectorAll('.ctx').forEach((n) => n.remove());
  const menus: HTMLElement[] = [];
  const closeFrom = (lvl: number) => { for (const m of menus.splice(lvl)) m.remove(); };
  const close = () => { closeFrom(0); removeEventListener('mousedown', away, true); removeEventListener('blur', close); removeEventListener('keydown', key, true); };
  const place = (m: HTMLElement, px: number, py: number, alt?: number) => {
    const r = m.getBoundingClientRect();
    const over = px + r.width > innerWidth - 4;
    m.style.left = Math.max(4, !over ? px : alt !== undefined ? alt - r.width : innerWidth - r.width - 4) + 'px';
    m.style.top = Math.max(4, Math.min(py, innerHeight - r.height - 4)) + 'px';
  };
  const build = (list0: MenuItem[], lvl: number, px: number, py: number, alt?: number): HTMLElement => {
    // no separator at the edges or twice in a row
    const list = list0.filter((it, i, a) => !it.sep || (i > 0 && i < a.length - 1 && !a[i - 1].sep && a.slice(i + 1).some((n) => !n.sep)));
    const m = h('div', { class: 'ctx', role: 'menu' });
    let timer = 0;
    const openSub = (b: HTMLElement, it: MenuItem, focus: boolean) => {
      if (menus[lvl + 1]?.dataset.of === it.label) { if (focus) menus[lvl + 1].querySelector<HTMLButtonElement>('button:not([disabled])')?.focus(); return; }
      closeFrom(lvl + 1); const r = b.getBoundingClientRect();
      const sm = build(it.sub!, lvl + 1, r.right + 2, r.top - 5, r.left - 2); sm.dataset.of = it.label;
      m.querySelectorAll('.open').forEach((n) => n.classList.remove('open')); b.classList.add('open');
      if (focus) sm.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
    };
    for (const it of list) {
      if (it.sep) { m.append(h('div', { class: 'sep', role: 'separator' })); continue; }
      const b: HTMLButtonElement = h('button', { class: (it.danger ? 'danger' : '') + (it.sub ? ' has-sub' : ''), role: it.checked === undefined ? 'menuitem' : 'menuitemcheckbox',
        'aria-checked': it.checked === undefined ? null : String(it.checked), 'aria-haspopup': it.sub ? 'menu' : null, disabled: it.disabled,
        onClick: () => { if (it.sub) openSub(b, it, true); else { close(); it.run(); } },
        onMouseenter: () => { clearTimeout(timer); if (it.disabled) return; timer = window.setTimeout(() => { if (it.sub) openSub(b, it, false); else { closeFrom(lvl + 1); m.querySelectorAll('.open').forEach((n) => n.classList.remove('open')); } }, it.sub ? 60 : 120); },
      }, h('span', { class: 'ck' }, it.checked ? '✓' : ''), h('span', { class: 'ml' }, it.label), it.hint ? h('span', { class: 'mk' }, it.hint) : null, it.sub ? h('span', { class: 'sa' }, '›') : null);
      m.append(b);
      if (it.sub) b.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); openSub(b, it, true); } });
    }
    m.addEventListener('keydown', (e) => {
      const bs = [...m.querySelectorAll<HTMLButtonElement>(':scope>button:not([disabled])')]; const i = bs.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus(); }
      else if (e.key === 'ArrowLeft' && lvl > 0) { e.preventDefault(); closeFrom(lvl); menus[lvl - 1]?.querySelector<HTMLButtonElement>('.open')?.focus(); }
    });
    m.addEventListener('mouseleave', () => clearTimeout(timer));
    document.body.append(m); menus[lvl] = m; place(m, px, py, alt);
    return m;
  };
  const away = (e: Event) => { if (!menus.some((m) => m.contains(e.target as Node))) close(); };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return; e.stopPropagation();
    if (menus.length > 1) { const l = menus.length - 1; closeFrom(l); menus[l - 1].querySelector<HTMLButtonElement>('.open')?.focus(); } else close();
  };
  build(items, 0, x, y);
  addEventListener('mousedown', away, true); addEventListener('blur', close); addEventListener('keydown', key, true);
}
