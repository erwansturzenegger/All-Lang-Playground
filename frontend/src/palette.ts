import { api } from './api';
import { t } from './i18n';
import { h, debounce, basename, dirname, fileBadge } from './util';
import { openFile, tabs } from './editor';

export interface Cmd { id: string; label: string; keys?: string; run: () => void }
interface Item { label: string; sub?: string; badge?: string; run: () => void }
let back: HTMLElement | null = null;

function open(mode: 'files' | 'cmds', cmds: Cmd[]): void {
  if (back) { back.remove(); back = null; }
  const prev = document.activeElement as HTMLElement | null;
  const inp = h('input', { placeholder: t(mode === 'files' ? 'cmd.openFile' : 'palette.placeholder'), spellcheck: 'false', 'aria-label': t(mode === 'files' ? 'palette.fileAria' : 'palette.cmdAria'), role: 'combobox' });
  const list = h('div', { class: 'pl', role: 'listbox' }); let items: Item[] = []; let sel = 0; let seq = 0;
  const close = () => { back?.remove(); back = null; prev?.focus?.(); };
  const paint = () => {
    list.replaceChildren(...items.slice(0, 100).map((it, i) => h('div', { class: 'pi' + (i === sel ? ' sel' : ''), role: 'option', onMousedown: (e: Event) => { e.preventDefault(); close(); it.run(); },
      onMousemove: () => { if (sel !== i) { sel = i; list.querySelector('.sel')?.classList.remove('sel'); list.children[i]?.classList.add('sel'); } } },
      it.badge ? fileBadge(it.badge) : null, h('span', null, it.label), it.sub ? h('span', { class: 'dim' }, ' ' + it.sub) : null)));
    if (!items.length) list.append(h('div', { class: 'empty' }, t('common.noResults')));
    (list.children[sel] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  };
  const fuzzy = (q: string, s: string) => { let i = 0; const l = s.toLowerCase(); for (const c of q.toLowerCase()) { i = l.indexOf(c, i); if (i < 0) return false; i++; } return true; };
  const upd = async () => {
    const q = inp.value.trim(); sel = 0; const my = ++seq;
    if (mode === 'cmds') items = cmds.filter((c) => !q || fuzzy(q, c.label)).map((c) => ({ label: c.label, sub: c.keys, run: c.run }));
    else if (!q) items = tabs.filter((t) => t.kind === 'file').map((t) => ({ label: basename(t.path), sub: dirname(t.path), badge: basename(t.path), run: () => void openFile(t.path) }));
    else { try { const r = await api.search(q, 100); if (my !== seq) return; items = r.map((p) => ({ label: basename(p), sub: dirname(p), badge: basename(p), run: () => void openFile(p) })); } catch { items = []; } }
    paint();
  };
  inp.addEventListener('input', debounce(() => void upd(), mode === 'files' ? 120 : 0));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, Math.min(items.length, 100) - 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); const it = items[sel]; close(); it?.run(); }
  });
  back = h('div', { class: 'modal-back top', onMousedown: (e: Event) => { if (e.target === back) close(); } }, h('div', { class: 'palette' }, inp, list));
  document.body.append(back); inp.focus(); void upd();
}
export const quickOpen = () => open('files', []);
export const commandPalette = (cmds: Cmd[]) => open('cmds', cmds);
