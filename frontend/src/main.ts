// Workbench shell: lays out the regions, owns the side panels, the View/Help/app commands and full screen.
// Every other area mounts itself into its region and binds its own commands (see commands.ts).
import './styles.css';
import './styles/dialog.css';
import './styles/editor.css';
import './styles/panels.css';
import './styles/bottom.css';
import './styles/statusbar.css';
import './styles/palette.css';
import './styles/toasts.css';
import './styles/titlebar.css';
import './styles/run.css';
import { api } from './api';
import { startLive, emit } from './state';
import { h, icon, store, dragger } from './util';
import { t, setLang, type Lang } from './i18n';
import { isMac } from './platform';
import { bindCommands, installShortcuts, setKeyboardLocked, keyState, runCommand } from './commands';
import { prefs, setPref, onTheme, applyPrefs, type Theme } from './prefs';
import { mountEditor, restoreTabs, focusEditor } from './editor';
import { installEditorCommands } from './editor-commands';
import { mountTree } from './tree';
import { mountBottom, setCollapsed, isCollapsed } from './panels/bottom';
import { installPanelCommands } from './panels/commands';
import { mountStatusbar } from './statusbar';
import { mountTitlebar } from './titlebar';
import { mountRun } from './run/run';
import { installScreens } from './screens';
import { setShowPanel, type PanelId } from './layout';

const app = document.getElementById('app')!;
const root = document.documentElement;
// id, icon, command that shows it
const PANELS: [PanelId, string, string][] = [['explorer', 'files', 'view.explorer'], ['search', 'search', 'view.search'], ['debug', 'bug', 'view.debug'],
  ['langs', 'box', 'view.langs'], ['plugins', 'puzzle', 'view.plugins'], ['procs', 'cpu', 'view.procs'], ['ports', 'plug', 'view.ports']];
const panelEls = {} as Record<PanelId, HTMLElement>; const actBtns = {} as Record<PanelId, HTMLElement>;
let current: PanelId = store.get<PanelId>('panel', 'explorer'); let sideOpen = store.get('side.open', true);

// ---- regions ----
const titlebar = h('header', { class: 'titlebar' });
const sidebar = h('aside', { class: 'sidebar', 'aria-label': t('aria.sidebar') });
for (const [id] of PANELS) { panelEls[id] = h('section', { class: 'panel hidden', 'data-panel': id }); sidebar.append(panelEls[id]); }
const act = h('nav', { class: 'activity', 'aria-label': t('aria.activities') });
for (const [id, ic, cmd] of PANELS) {
  const label = t(('c.' + cmd) as 'c.view.explorer');
  const b = h('button', { class: 'ab', title: label, 'aria-label': label, onClick: () => { if (id === current && sideOpen) setSide(false); else showPanel(id); } }, icon(ic, 20));
  actBtns[id] = b; act.append(b);
}
act.append(h('div', { class: 'grow' }), h('button', { class: 'ab', title: t('c.app.settings').replace('…', ''), 'aria-label': t('c.app.settings').replace('…', ''), onClick: () => runCommand('app.settings') }, icon('gear', 20)));
const sashV = h('div', { class: 'sash v', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': t('sash.side') });
const main = h('main', { class: 'main' }); const editorEl = h('div', { class: 'editor' });
const sashH = h('div', { class: 'sash h', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': t('sash.bottom') });
const bottomEl = h('div'); const status = h('footer', { class: 'statusbar' });
main.append(editorEl, sashH, bottomEl);
app.append(titlebar, act, sidebar, sashV, main, status);

// heavy panels are loaded on first display to keep the initial bundle small
const lazyPanels: Partial<Record<PanelId, () => Promise<(el: HTMLElement) => void>>> = {
  langs: () => import('./panels/langs').then((m) => m.mountLangs), plugins: () => import('./panels/plugins').then((m) => m.mountPlugins),
  debug: () => import('./panels/debug').then((m) => m.mountDebug), ports: () => import('./panels/ports').then((m) => m.mountPorts),
  search: () => import('./panels/search').then((m) => (el: HTMLElement) => { m.mountSearch(el); searchReady(m); }),
  procs: () => import('./panels/procs').then((m) => { procs = m; return (el: HTMLElement) => { m.mountProcs(el); m.setProcsActive(sideOpen && current === 'procs'); }; }),
};
let procs: typeof import('./panels/procs') | null = null;
let searchReady!: (m: typeof import('./panels/search')) => void;
/** Resolves once the search panel is mounted. */
export const searchPanel = new Promise<typeof import('./panels/search')>((ok) => { searchReady = ok; });
function showPanel(id: PanelId): void {
  const lz = lazyPanels[id]; if (lz) { delete lazyPanels[id]; void lz().then((m) => m(panelEls[id])); }
  current = id; sideOpen = true; store.set('panel', id); store.set('side.open', true);
  for (const [p] of PANELS) { panelEls[p].classList.toggle('hidden', p !== id); actBtns[p].classList.toggle('on', p === id); actBtns[p].setAttribute('aria-pressed', String(p === id)); }
  app.classList.remove('side-closed'); procs?.setProcsActive(id === 'procs');
}
function setSide(o: boolean): void {
  sideOpen = o; store.set('side.open', o); app.classList.toggle('side-closed', !o);
  for (const [p] of PANELS) { actBtns[p].classList.toggle('on', o && p === current); actBtns[p].setAttribute('aria-pressed', String(o && p === current)); }
  procs?.setProcsActive(o && current === 'procs'); window.dispatchEvent(new Event('resize'));
}
setShowPanel(showPanel);

// ---- mount areas ----
mountTitlebar(titlebar);
mountTree(panelEls.explorer);
mountEditor(editorEl);
const fit = () => window.dispatchEvent(new Event('resize'));
mountBottom(bottomEl, fit); mountStatusbar(status);
mountRun();
installEditorCommands(); installPanelCommands(); installScreens();
applyPrefs(); onTheme(() => emit('theme'));

// ---- sizes ----
const setVar = (n: string, v: number) => root.style.setProperty(n, v + 'px');
setVar('--side-w', store.get('side.w', 260)); setVar('--bottom-h', store.get('bottom.h', 280));
dragger(sashV, () => parseInt(getComputedStyle(root).getPropertyValue('--side-w')), (s, dx) => setVar('--side-w', Math.max(170, Math.min(640, s + dx))), () => store.set('side.w', parseInt(root.style.getPropertyValue('--side-w'))));
dragger(sashH, () => parseInt(getComputedStyle(root).getPropertyValue('--bottom-h')), (s, _dx, dy) => { setVar('--bottom-h', Math.max(90, Math.min(innerHeight - 180, s - dy))); if (isCollapsed()) setCollapsed(false); }, () => store.set('bottom.h', parseInt(root.style.getPropertyValue('--bottom-h'))));
sashH.addEventListener('pointerdown', () => document.body.classList.add('dragging-v')); addEventListener('pointerup', () => document.body.classList.remove('dragging-v'));

// ---- full screen: the Keyboard Lock API lets the page receive ⌘W / Ctrl+W, Ctrl+N, Ctrl+T… like a desktop app ----
type KL = { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
const kb = (navigator as Navigator & { keyboard?: KL }).keyboard;
async function toggleFullScreen(): Promise<void> {
  if (document.fullscreenElement) { await document.exitFullscreen().catch(() => undefined); return; }
  await root.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
}
document.addEventListener('fullscreenchange', () => {
  const fs = !!document.fullscreenElement;
  if (fs && kb?.lock) void kb.lock(['KeyW', 'KeyN', 'KeyT', 'Tab', 'Escape']).then(() => setKeyboardLocked(true)).catch(() => undefined);
  else { kb?.unlock?.(); if (keyState.locked) setKeyboardLocked(false); }
});

// ---- commands owned by the shell ----
const theme = (v: Theme) => ({ run: () => setPref('theme', v), checked: () => prefs.theme === v });
const panelCmd = (id: PanelId) => ({ run: () => showPanel(id), checked: () => sideOpen && current === id });
bindCommands({
  'view.explorer': panelCmd('explorer'), 'view.debug': panelCmd('debug'), 'view.langs': panelCmd('langs'),
  'view.plugins': panelCmd('plugins'), 'view.procs': panelCmd('procs'), 'view.ports': panelCmd('ports'),
  'view.search': { run: () => { showPanel('search'); void searchPanel.then((m) => m.focusSearch('grep')); }, checked: () => sideOpen && current === 'search' },
  'edit.findInFiles': () => { showPanel('search'); void searchPanel.then((m) => m.focusSearch('grep')); },
  'view.sidebar': { run: () => setSide(!sideOpen), label: () => t(sideOpen ? 'c.view.sidebarHide' : 'c.view.sidebar') },
  'view.panel': { run: () => setCollapsed(!isCollapsed()), label: () => t(isCollapsed() ? 'c.view.panel' : 'c.view.panelHide') },
  'view.statusBar': { run: () => setPref('statusBar', !prefs.statusBar), label: () => t(prefs.statusBar ? 'c.view.statusBarHide' : 'c.view.statusBar') },
  'view.themeSystem': theme('system'), 'view.themeLight': theme('light'), 'view.themeDark': theme('dark'),
  'view.fullScreen': { run: () => void toggleFullScreen(), enabled: () => !!document.fullscreenEnabled, label: () => t(document.fullscreenElement ? 'c.view.fullScreenExit' : 'c.view.fullScreen') },
  'app.signOut': () => void api.logout().finally(() => { location.href = '/_/login'; }),
  'help.docs': () => window.open('https://erwansturzenegger.github.io/All-Lang-Playground/', '_blank', 'noopener'),
  'help.issue': () => window.open('https://github.com/ErwanSturzenegger/All-Lang-Playground/issues/new/choose', '_blank', 'noopener'),
  'help.licenses': () => window.open('/_/assets/THIRD_PARTY_LICENSES.txt', '_blank', 'noopener'),
});
/** Switches the UI language (reloads). Exported for the Settings window. */
export const switchLanguage = (l: Lang) => setLang(l);
installShortcuts();
// drop of files outside the tree must not navigate away
window.addEventListener('dragover', (e) => e.preventDefault()); window.addEventListener('drop', (e) => e.preventDefault());
// the browser's own context menu only where text is edited natively
window.addEventListener('contextmenu', (e) => { const tg = e.target as HTMLElement; if (!tg.closest('input,textarea,.xterm,[data-native-menu]')) e.preventDefault(); });
if (isMac) root.classList.add('mac');

showPanel(current); if (!sideOpen) setSide(false);
startLive(); void import('./panels/firstrun').then((m) => m.maybeFirstRun());
void (prefs.restoreTabs ? restoreTabs() : Promise.resolve()).then(focusEditor);
