// Menu bar: titles, hover switching, keyboard model (arrows, Alt access keys on Windows/Linux), collapse into a "more" menu.
import { h, icon, type MenuItem } from './util';
import { t } from './i18n';
import { isMac, normChord } from './platform';
import { commandsForChord } from './commands';
import { menuDefs, type MenuDef } from './menus';

const base = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** First letter of each title that no earlier title uses (the Alt access key). */
function accessKeys(titles: string[]): number[] {
  const used = new Set<string>();
  return titles.map((s) => { const i = [...s].findIndex((ch) => /\p{L}/u.test(ch) && !used.has(base(ch))); if (i >= 0) used.add(base([...s][i])); return i; });
}

export function mountMenubar(): HTMLElement {
  const defs: MenuDef[] = menuDefs();
  const bar = h('nav', { class: 'menubar', role: 'menubar', 'aria-label': t('m.menubar') });
  const titles = defs.map((d, i) => {
    const s = [...d.title()]; const k = accessKeys(defs.map((x) => x.title()))[i];
    const b = h('button', { type: 'button', class: 'mb-title' + (isMac && i === 0 ? ' app' : ''), role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false', tabindex: i ? '-1' : '0' },
      ...(k < 0 || isMac ? [s.join('')] : [s.slice(0, k).join(''), h('u', null, s[k]), s.slice(k + 1).join('')]));
    b.dataset.key = k >= 0 ? base(s[k]) : ''; return b;
  });
  const more = h('button', { type: 'button', class: 'mb-title more hidden', role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': t('tb.more'), title: t('tb.more') }, icon('more', 16));
  bar.append(...titles, more);
  const all: HTMLElement[] = [...titles, more];

  let cur = -1; let seq = 0; let closedBy = -1; let returnTo: HTMLElement | null = null; let escaped = false; let collapsed = false;
  (window.requestIdleCallback ?? setTimeout)(() => void import('./menu'));
  const setExpanded = (i: number) => all.forEach((b, j) => { b.setAttribute('aria-expanded', String(j === i)); b.classList.toggle('open', j === i); });
  const exitAlt = () => bar.classList.remove('alt');
  const itemsFor = (i: number): MenuItem[] => collapsed ? defs.map((d) => ({ label: d.title(), run: () => undefined, sub: d.items() })) : defs[i].items();
  const visible = (): HTMLElement[] => (collapsed ? [more] : titles);

  const open = (b: HTMLElement, focusFirst: boolean) => {
    const i = all.indexOf(b); const my = ++seq;
    if (cur < 0 && !bar.contains(document.activeElement)) returnTo = document.activeElement === document.body ? null : document.activeElement as HTMLElement;
    cur = i; setExpanded(i); escaped = false;
    if (focusFirst) b.focus({ preventScroll: true });
    void import('./menu').then((m) => {
      if (my !== seq) return;
      m.openMenu(0, 0, itemsFor(i), { anchor: b.getBoundingClientRect(), showKeys: true, focusFirst,
        onNavigate: (d) => { const v = visible(); const j = v.indexOf(all[cur]); if (j >= 0 && v.length > 1) open(v[(j + d + v.length) % v.length], true); },
        onClose: (selected) => {
          if (my !== seq) return; cur = -1; setExpanded(-1); closedBy = i; setTimeout(() => { closedBy = -1; }, 0);
          if (selected) { exitAlt(); (returnTo?.isConnected ? returnTo : (document.activeElement as HTMLElement | null))?.focus?.(); if (bar.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); }
          else if (escaped) b.focus({ preventScroll: true });
        } });
    });
  };
  const closeMenu = () => { seq++; cur = -1; setExpanded(-1); void import('./menu').then((m) => m.closeMenu()); };

  for (const b of all) {
    // mousedown (not click) like desktop bars; focus stays where it was so closing returns to the editor
    b.addEventListener('mousedown', (e) => { e.preventDefault(); if (closedBy === all.indexOf(b)) return; exitAlt(); if (cur === all.indexOf(b)) closeMenu(); else open(b, false); });
    b.addEventListener('mouseenter', () => { if (cur >= 0 && cur !== all.indexOf(b)) open(b, false); });
    b.addEventListener('keydown', (e) => {
      const v = visible(); const j = v.indexOf(b);
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(b, true); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const n = v[(j + (e.key === 'ArrowRight' ? 1 : -1) + v.length) % v.length]; focusTitle(n); }
      else if (e.key === 'Home') { e.preventDefault(); focusTitle(v[0]); } else if (e.key === 'End') { e.preventDefault(); focusTitle(v[v.length - 1]); }
      else if (e.key === 'Escape') { e.preventDefault(); exitAlt(); (returnTo?.isConnected ? returnTo : b).blur(); returnTo?.focus?.(); }
    });
  }
  const focusTitle = (b: HTMLElement) => { all.forEach((x) => { x.tabIndex = x === b ? 0 : -1; }); b.focus({ preventScroll: true }); };
  bar.addEventListener('focusout', (e) => { if (cur < 0 && !bar.contains(e.relatedTarget as Node | null)) exitAlt(); });
  bar.addEventListener('focusin', (e) => { if (cur < 0 && !returnTo?.isConnected) returnTo = (e.relatedTarget as HTMLElement | null) ?? null; });

  // Escape returns focus to the title (the engine's own handler runs after this one and closes the menu)
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur >= 0) escaped = true; }, true);

  // Alt access keys (Windows/Linux): Alt alone focuses the bar; Alt+letter opens a menu unless a command owns that chord
  if (!isMac) {
    let altOnly = false;
    addEventListener('keydown', (e) => {
      if (e.key === 'Alt') { altOnly = !e.repeat && !e.ctrlKey && !e.shiftKey && !e.metaKey; if (e.repeat) e.preventDefault(); return; }
      altOnly = false;
      const alt = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey; const inBar = bar.classList.contains('alt') && bar.contains(document.activeElement) && cur < 0;
      if ((!alt && !inBar) || e.key.length !== 1 || document.querySelector('dialog[open]')) return;
      const k = base(e.key); const target = visible().length === 1 ? null : titles.find((b) => b.dataset.key === k);
      if (!target || (alt && !inBar && commandsForChord(normChord('Alt+' + e.key)).length)) return;
      e.preventDefault(); e.stopPropagation(); bar.classList.add('alt'); open(target, true);
    }, true);
    addEventListener('keyup', (e) => {
      if (e.key !== 'Alt' || !altOnly) return; altOnly = false; e.preventDefault();
      if (cur >= 0) return;
      if (bar.contains(document.activeElement)) { exitAlt(); (returnTo?.isConnected ? returnTo : (document.activeElement as HTMLElement)).focus(); return; }
      returnTo = document.activeElement as HTMLElement | null; bar.classList.add('alt'); focusTitle(visible()[0]);
    }, true);
  }

  // collapse: all titles -> one "more" button when the title bar cannot hold them
  let full = 0;
  const fit = (avail: number) => {
    if (!collapsed) full = bar.offsetWidth || full;
    const want = !!full && avail < full + 40 /* mark */ + 140 /* command center */ + 24;
    if (want === collapsed) return; collapsed = want; if (cur >= 0) closeMenu();
    titles.forEach((b) => b.classList.toggle('hidden', collapsed)); more.classList.toggle('hidden', !collapsed);
    all.forEach((x) => { x.tabIndex = -1; }); visible()[0].tabIndex = 0;
  };
  (bar as HTMLElement & { fit?: (w: number) => void }).fit = fit;
  return bar;
}
