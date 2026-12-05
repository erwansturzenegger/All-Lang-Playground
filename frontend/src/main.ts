import '@xterm/xterm/css/xterm.css';
import './styles.css';
import { api } from './api';
import { startLive, emit } from './state';
import { h, icon, store, dragger, toast } from './util';
import { mountEditor, restoreTabs, save, saveAll, closeActive, nextTab, openPreview, autosave, setAutosave, focusEditor } from './editor';
import { mountTree, refreshTree, newFileHere, pickFolder } from './tree';
import { mountSearch, focusSearch } from './panels/search';
import { mountLangs } from './panels/langs';
import { mountProcs, setProcsActive } from './panels/procs';
import { mountPorts } from './panels/ports';
import { mountBottom, toggleBottom, newTerminal, setCollapsed, isCollapsed } from './panels/bottom';
import { mountRunbar, run, stop, rerun } from './panels/runbar';
import { mountStatusbar } from './statusbar';
import { quickOpen, commandPalette, type Cmd } from './palette';
import { setShowPanel, type PanelId } from './layout';

const app = document.getElementById('app')!;
const root = document.documentElement;
const PANELS: [PanelId, string, string][] = [['explorer', 'files', 'Explorateur'], ['search', 'search', 'Recherche'], ['langs', 'box', 'Langages'], ['procs', 'cpu', 'Processus'], ['ports', 'plug', 'Ports']];
const panelEls = {} as Record<PanelId, HTMLElement>; const actBtns = {} as Record<PanelId, HTMLElement>;
let current: PanelId = store.get<PanelId>('panel', 'explorer'); let sideOpen = store.get('side.open', true);

const sidebar = h('aside', { class: 'sidebar', 'aria-label': 'Panneau latéral' });
for (const [id] of PANELS) { panelEls[id] = h('section', { class: 'panel hidden', 'data-panel': id }); sidebar.append(panelEls[id]); }
const openLicenses = () => { window.open('/_/assets/THIRD_PARTY_LICENSES.txt', '_blank', 'noopener'); };
const act = h('nav', { class: 'activity', 'aria-label': 'Activités' });
for (const [id, ic, label] of PANELS) { const b = h('button', { class: 'ab', title: label, 'aria-label': label, onClick: () => { if (id === current && sideOpen) setSide(false); else showPanel(id); } }, icon(ic, 22)); actBtns[id] = b; act.append(b); }
const themeBtn = h('button', { class: 'ab', title: 'Thème clair/sombre', 'aria-label': 'Changer de thème', onClick: () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark') }, icon('sun', 20));
act.append(h('div', { class: 'grow' }), themeBtn, h('button', { class: 'ab', title: 'Licences tierces', 'aria-label': 'Licences tierces', onClick: openLicenses }, 'ⓘ'), h('button', { class: 'ab', title: 'Déconnexion', 'aria-label': 'Déconnexion', onClick: () => void api.logout().finally(() => { location.href = '/_/login'; }) }, 'Ⓧ'));

const sashV = h('div', { class: 'sash v', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Redimensionner le panneau latéral' });
const main = h('main', { class: 'main' }); const runbarEl = h('div'); const editorEl = h('div', { class: 'editor' });
const sashH = h('div', { class: 'sash h', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Redimensionner le panneau bas' });
const bottomEl = h('div'); const status = h('footer', { class: 'statusbar' });
main.append(runbarEl, editorEl, sashH, bottomEl);
app.append(act, sidebar, sashV, main, status);

function showPanel(id: PanelId): void {
  current = id; sideOpen = true; store.set('panel', id); store.set('side.open', true);
  for (const [p] of PANELS) { panelEls[p].classList.toggle('hidden', p !== id); actBtns[p].classList.toggle('on', p === id); }
  app.classList.remove('side-closed'); setProcsActive(id === 'procs');
}
function setSide(o: boolean): void { sideOpen = o; store.set('side.open', o); app.classList.toggle('side-closed', !o); for (const [p] of PANELS) actBtns[p].classList.toggle('on', o && p === current); setProcsActive(o && current === 'procs'); }
function setTheme(t: 'dark' | 'light'): void { root.dataset.theme = t; store.set('theme', t); try { localStorage.setItem('pg.theme', t); } catch { /* */ } emit('theme'); }
// pg.theme is stored raw in index.html bootstrap; keep it a plain string
try { const t = localStorage.getItem('pg.theme'); if (t && t.startsWith('"')) localStorage.setItem('pg.theme', JSON.parse(t)); } catch { /* */ }

setShowPanel(showPanel);
mountTree(panelEls.explorer); mountSearch(panelEls.search); mountLangs(panelEls.langs); mountProcs(panelEls.procs); mountPorts(panelEls.ports);
mountRunbar(runbarEl); mountEditor(editorEl);
const fit = () => window.dispatchEvent(new Event('resize'));
mountBottom(bottomEl, fit); mountStatusbar(status);

// sizes
const setVar = (n: string, v: number) => root.style.setProperty(n, v + 'px');
setVar('--side-w', store.get('side.w', 260)); setVar('--bottom-h', store.get('bottom.h', 280));
dragger(sashV, () => parseInt(getComputedStyle(root).getPropertyValue('--side-w')), (s, dx) => setVar('--side-w', Math.max(160, Math.min(600, s + dx))), () => store.set('side.w', parseInt(root.style.getPropertyValue('--side-w'))));
dragger(sashH, () => parseInt(getComputedStyle(root).getPropertyValue('--bottom-h')), (s, _dx, dy) => { setVar('--bottom-h', Math.max(80, Math.min(innerHeight - 160, s - dy))); if (isCollapsed()) setCollapsed(false); }, () => store.set('bottom.h', parseInt(root.style.getPropertyValue('--bottom-h'))));

const cmds: Cmd[] = [
  { id: 'run', label: 'Exécuter le fichier', keys: 'Ctrl+Entrée', run: () => void run() }, { id: 'stop', label: 'Arrêter l\'exécution', run: () => void stop() }, { id: 'restart', label: 'Relancer', run: () => void rerun() },
  { id: 'save', label: 'Enregistrer', keys: 'Ctrl+S', run: () => void save() }, { id: 'saveall', label: 'Tout enregistrer', run: () => void saveAll() },
  { id: 'autosave', label: 'Basculer l\'enregistrement automatique', run: () => { setAutosave(!autosave.on); toast(`Autosave ${autosave.on ? 'activé' : 'désactivé'}`); } },
  { id: 'close', label: 'Fermer l\'onglet', keys: 'Alt+W', run: closeActive }, { id: 'open', label: 'Ouvrir un fichier…', keys: 'Ctrl+P', run: quickOpen },
  { id: 'grep', label: 'Rechercher dans les fichiers', keys: 'Ctrl+Shift+F', run: () => { showPanel('search'); focusSearch('grep'); } },
  { id: 'newfile', label: 'Nouveau fichier', run: () => { showPanel('explorer'); newFileHere(); } }, { id: 'upfolder', label: 'Importer un dossier…', run: () => { showPanel('explorer'); pickFolder(); } }, { id: 'refresh', label: 'Rafraîchir l\'explorateur', run: () => void refreshTree() },
  { id: 'term', label: 'Nouveau terminal (core)', run: () => void newTerminal('core') }, { id: 'bottom', label: 'Afficher/masquer le panneau bas', keys: 'Ctrl+`', run: toggleBottom },
  { id: 'side', label: 'Afficher/masquer le panneau latéral', keys: 'Ctrl+B', run: () => setSide(!sideOpen) },
  ...PANELS.filter(([id]) => id !== 'explorer' && id !== 'search').map(([id, , l]) => ({ id: 'p' + id, label: `Afficher : ${l}`, run: () => showPanel(id) })),
  { id: 'preview', label: 'Ouvrir un aperçu', run: () => openPreview('/') }, { id: 'licenses', label: 'Licences tierces', run: openLicenses }, { id: 'theme', label: 'Changer de thème', run: () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark') },
];
window.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  const go = (f: () => void) => { e.preventDefault(); e.stopPropagation(); f(); };
  if (mod && !e.shiftKey && k === 'p') go(quickOpen);
  else if (mod && e.shiftKey && k === 'p') go(() => commandPalette(cmds));
  else if (mod && e.shiftKey && k === 'f') go(() => { showPanel('search'); focusSearch('grep'); });
  else if (mod && k === 'enter') go(() => void run());
  else if (mod && k === '`') go(toggleBottom);
  else if (mod && !e.shiftKey && k === 'b') go(() => setSide(!sideOpen));
  else if (mod && k === 's') go(() => void save());
  else if (e.altKey && k === 'w') go(closeActive);
  else if (e.ctrlKey && e.key === 'Tab') go(() => nextTab(e.shiftKey ? -1 : 1));
  else if (e.key === 'F5' && e.shiftKey) go(() => void rerun());
}, true);
// drop of files outside tree must not navigate away
window.addEventListener('dragover', (e) => e.preventDefault()); window.addEventListener('drop', (e) => e.preventDefault());

showPanel(current); if (!sideOpen) setSide(false);
startLive(); void restoreTabs().then(focusEditor);
