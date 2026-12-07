import './styles.css';
import { api } from './api';
import { startLive, emit } from './state';
import { h, icon, store, dragger, toast } from './util';
import { t, lang, setLang, LANGS, type Lang } from './i18n';
import { mountEditor, restoreTabs, save, saveAll, closeActive, nextTab, openPreview, autosave, setAutosave, focusEditor, activePath, editorActions } from './editor';
import { formatPaths } from './format';
import { mountTree, refreshTree, newFileHere, pickFolder } from './tree';
import { mountBottom, toggleBottom, newTerminal, setCollapsed, isCollapsed } from './panels/bottom';
import { mountRunbar, run, stop, rerun, changeProjectVersion, debug, debugKey } from './panels/runbar';
import { mountStatusbar } from './statusbar';
import { quickOpen, commandPalette, type Cmd } from './palette';
import { setShowPanel, type PanelId } from './layout';

const app = document.getElementById('app')!;
const root = document.documentElement;
const PANELS: [PanelId, string, string][] = [['explorer', 'files', t('panel.explorer')], ['search', 'search', t('panel.search')], ['debug', 'bug', t('panel.debug')], ['langs', 'box', t('panel.langs')], ['plugins', 'puzzle', t('panel.plugins')], ['procs', 'cpu', t('panel.procs')], ['ports', 'plug', t('panel.ports')]];
const panelEls = {} as Record<PanelId, HTMLElement>; const actBtns = {} as Record<PanelId, HTMLElement>;
let current: PanelId = store.get<PanelId>('panel', 'explorer'); let sideOpen = store.get('side.open', true);

const sidebar = h('aside', { class: 'sidebar', 'aria-label': t('aria.sidebar') });
for (const [id] of PANELS) { panelEls[id] = h('section', { class: 'panel hidden', 'data-panel': id }); sidebar.append(panelEls[id]); }
const openLicenses = () => { window.open('/_/assets/THIRD_PARTY_LICENSES.txt', '_blank', 'noopener'); };
const act = h('nav', { class: 'activity', 'aria-label': t('aria.activities') });
for (const [id, ic, label] of PANELS) { const b = h('button', { class: 'ab', title: label, 'aria-label': label, onClick: () => { if (id === current && sideOpen) setSide(false); else showPanel(id); } }, icon(ic, 22)); actBtns[id] = b; act.append(b); }
const themeBtn = h('button', { class: 'ab', title: t('act.theme'), 'aria-label': t('act.themeAria'), onClick: () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark') }, icon('sun', 20));
const otherLang = (): Lang => lang === 'en' ? 'fr' : 'en';
const langBtn = h('button', { class: 'ab', title: t('act.language', { name: LANGS[otherLang()] }), 'aria-label': t('act.language', { name: LANGS[otherLang()] }), onClick: () => setLang(otherLang()) }, lang.toUpperCase());
act.append(h('div', { class: 'grow' }), themeBtn, langBtn, h('button', { class: 'ab', title: t('act.licenses'), 'aria-label': t('act.licenses'), onClick: openLicenses }, 'ⓘ'), h('button', { class: 'ab', title: t('act.logout'), 'aria-label': t('act.logout'), onClick: () => void api.logout().finally(() => { location.href = '/_/login'; }) }, 'Ⓧ'));

const sashV = h('div', { class: 'sash v', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': t('sash.side') });
const main = h('main', { class: 'main' }); const runbarEl = h('div'); const editorEl = h('div', { class: 'editor' });
const sashH = h('div', { class: 'sash h', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': t('sash.bottom') });
const bottomEl = h('div'); const status = h('footer', { class: 'statusbar' });
main.append(runbarEl, editorEl, sashH, bottomEl);
app.append(act, sidebar, sashV, main, status);

// heavy panels are loaded on first display to keep the initial bundle small
const lazyPanels: Partial<Record<PanelId, () => Promise<(el: HTMLElement) => void>>> = { langs: () => import('./panels/langs').then((m) => m.mountLangs), plugins: () => import('./panels/plugins').then((m) => m.mountPlugins), debug: () => import('./panels/debug').then((m) => m.mountDebug),
  ports: () => import('./panels/ports').then((m) => m.mountPorts),
  search: () => import('./panels/search').then((m) => (el: HTMLElement) => { m.mountSearch(el); searchReady(m); }),
  procs: () => import('./panels/procs').then((m) => { procs = m; return (el: HTMLElement) => { m.mountProcs(el); m.setProcsActive(sideOpen && current === 'procs'); }; }) };
let procs: typeof import('./panels/procs') | null = null;
const setProcsActive = (on: boolean) => procs?.setProcsActive(on);
let searchReady!: (m: typeof import('./panels/search')) => void;
const search = new Promise<typeof import('./panels/search')>((ok) => { searchReady = ok; });
const focusSearch = (mode: 'name' | 'grep') => void search.then((m) => m.focusSearch(mode));
function showPanel(id: PanelId): void {
  const lz = lazyPanels[id]; if (lz) { delete lazyPanels[id]; void lz().then((m) => m(panelEls[id])); }
  current = id; sideOpen = true; store.set('panel', id); store.set('side.open', true);
  for (const [p] of PANELS) { panelEls[p].classList.toggle('hidden', p !== id); actBtns[p].classList.toggle('on', p === id); }
  app.classList.remove('side-closed'); setProcsActive(id === 'procs');
}
function setSide(o: boolean): void { sideOpen = o; store.set('side.open', o); app.classList.toggle('side-closed', !o); for (const [p] of PANELS) actBtns[p].classList.toggle('on', o && p === current); setProcsActive(o && current === 'procs'); }
function setTheme(t: 'dark' | 'light'): void { root.dataset.theme = t; store.set('theme', t); try { localStorage.setItem('pg.theme', t); } catch { /* */ } emit('theme'); }
// pg.theme is stored raw in index.html bootstrap; keep it a plain string
try { const t = localStorage.getItem('pg.theme'); if (t && t.startsWith('"')) localStorage.setItem('pg.theme', JSON.parse(t)); } catch { /* */ }

setShowPanel(showPanel);
mountTree(panelEls.explorer);
mountRunbar(runbarEl); mountEditor(editorEl);
const fit = () => window.dispatchEvent(new Event('resize'));
mountBottom(bottomEl, fit); mountStatusbar(status);

// sizes
const setVar = (n: string, v: number) => root.style.setProperty(n, v + 'px');
setVar('--side-w', store.get('side.w', 260)); setVar('--bottom-h', store.get('bottom.h', 280));
dragger(sashV, () => parseInt(getComputedStyle(root).getPropertyValue('--side-w')), (s, dx) => setVar('--side-w', Math.max(160, Math.min(600, s + dx))), () => store.set('side.w', parseInt(root.style.getPropertyValue('--side-w'))));
dragger(sashH, () => parseInt(getComputedStyle(root).getPropertyValue('--bottom-h')), (s, _dx, dy) => { setVar('--bottom-h', Math.max(80, Math.min(innerHeight - 160, s - dy))); if (isCollapsed()) setCollapsed(false); }, () => store.set('bottom.h', parseInt(root.style.getPropertyValue('--bottom-h'))));

function formatActive(): void { const p = activePath(); if (p) void formatPaths([p]); }
const cmds: Cmd[] = [
  { id: 'run', label: t('cmd.run'), keys: t('key.ctrlEnter'), run: () => void run() }, { id: 'stop', label: t('cmd.stop'), run: () => void stop() }, { id: 'restart', label: t('cmd.restart'), run: () => void rerun() },
  { id: 'debug', label: t('cmd.debug'), keys: 'F5', run: () => void debug() }, { id: 'stopdebug', label: t('cmd.stopDebug'), keys: 'Shift+F5', run: () => debugKey('F5', true, false) },
  { id: 'togglebp', label: t('cmd.toggleBp'), keys: 'F9', run: () => debugKey('F9', false, false) },
  { id: 'save', label: t('cmd.save'), keys: 'Ctrl+S', run: () => void save() }, { id: 'format', label: t('cmd.format'), keys: 'Shift+Alt+F', run: formatActive }, { id: 'saveall', label: t('cmd.saveAll'), keys: 'Ctrl+Shift+S', run: () => void saveAll() },
  { id: 'autosave', label: t('cmd.autosave'), run: () => { setAutosave(!autosave.on); toast(t(autosave.on ? 'toast.autosaveOn' : 'toast.autosaveOff')); } },
  { id: 'close', label: t('cmd.closeTab'), keys: 'Alt+W', run: closeActive },
  { id: 'nexttab', label: t('cmd.nextTab'), keys: 'Alt+PageDown', run: () => nextTab(1) }, { id: 'prevtab', label: t('cmd.prevTab'), keys: 'Alt+PageUp', run: () => nextTab(-1) }, { id: 'open', label: t('cmd.openFile'), keys: 'Ctrl+P', run: quickOpen },
  { id: 'grep', label: t('cmd.grep'), keys: 'Ctrl+Shift+F', run: () => { showPanel('search'); focusSearch('grep'); } },
  { id: 'newfile', label: t('cmd.newFile'), run: () => { showPanel('explorer'); newFileHere(); } }, { id: 'upfolder', label: t('cmd.importFolder'), run: () => { showPanel('explorer'); pickFolder(); } }, { id: 'refresh', label: t('cmd.refreshTree'), run: () => void refreshTree() },
  { id: 'term', label: t('cmd.newTerm'), run: () => void newTerminal('core') }, { id: 'bottom', label: t('cmd.toggleBottom'), keys: 'Ctrl+`', run: toggleBottom },
  { id: 'side', label: t('cmd.toggleSide'), keys: 'Ctrl+B', run: () => setSide(!sideOpen) },
  ...PANELS.filter(([id]) => id !== 'explorer' && id !== 'search').map(([id, , l]) => ({ id: 'p' + id, label: t('cmd.showPanel', { name: l }), run: () => showPanel(id) })),
  { id: 'projver', label: t('cmd.projectVersion'), run: changeProjectVersion },
  { id: 'preview', label: t('cmd.preview'), run: () => openPreview('/') }, { id: 'licenses', label: t('act.licenses'), run: openLicenses }, { id: 'theme', label: t('act.themeAria'), run: () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark') },
  ...(Object.keys(LANGS) as Lang[]).map((l) => ({ id: 'lang-' + l, label: t('cmd.language', { name: LANGS[l] }), run: () => setLang(l) })),
];
Object.assign(editorActions, { run: () => void run(), debug: () => void debug(), format: formatActive, toggleBp: () => debugKey('F9', false, false), palette: () => commandPalette(cmds) });
// Global shortcuts, in the capture phase so they win over the editor and the terminal.
// Physical keys (e.code) where the character depends on the layout or on macOS Option (AZERTY has no `, Option+W gives ∑).
// Browsers keep some shortcuts for themselves and never send them to the page (Ctrl+Tab, Ctrl+PageUp/Down in a normal tab;
// Ctrl+Shift+P in Firefox): each of those has an alternative that always works (Alt+PageUp/Down, F1).
window.addEventListener('keydown', (e) => {
  if (e.isComposing || e.defaultPrevented) return;
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase(); const c = e.code;
  const go = (f: () => void) => { e.preventDefault(); e.stopPropagation(); f(); };
  if (mod && !e.shiftKey && !e.altKey && c === 'KeyP') go(quickOpen);
  else if ((mod && e.shiftKey && c === 'KeyP') || (e.key === 'F1' && !mod && !e.altKey)) go(() => commandPalette(cmds));
  else if (mod && e.shiftKey && c === 'KeyF') go(() => { showPanel('search'); focusSearch('grep'); });
  else if (mod && k === 'enter') go(() => void run());
  else if (mod && (c === 'Backquote' || k === '`')) go(toggleBottom);
  else if (mod && !e.shiftKey && !e.altKey && c === 'KeyB') go(() => setSide(!sideOpen));
  else if (mod && !e.altKey && c === 'KeyS') go(() => (e.shiftKey ? void saveAll() : void save()));
  else if (e.shiftKey && e.altKey && !mod && c === 'KeyF' && !(e.target as Element | null)?.closest?.('.tree')) go(formatActive);
  else if (e.altKey && !mod && !e.shiftKey && c === 'KeyW') go(closeActive);
  else if (e.ctrlKey && k === 'tab') go(() => nextTab(e.shiftKey ? -1 : 1));
  else if (e.altKey && !mod && (k === 'pagedown' || k === 'pageup')) go(() => nextTab(k === 'pagedown' ? 1 : -1));
  else if (/^F(5|9|10|11)$/.test(e.key) && !e.altKey && debugKey(e.key, e.shiftKey, mod)) { e.preventDefault(); e.stopPropagation(); }
}, true);
// drop of files outside tree must not navigate away
window.addEventListener('dragover', (e) => e.preventDefault()); window.addEventListener('drop', (e) => e.preventDefault());

showPanel(current); if (!sideOpen) setSide(false);
startLive(); void import('./panels/firstrun').then((m) => m.maybeFirstRun()); void restoreTabs().then(focusEditor);
