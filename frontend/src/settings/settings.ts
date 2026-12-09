// Settings window: a fixed toolbar of panes, rows with a trailing-aligned label column, changes apply immediately.
import { openDialog, confirmDlg } from '../dialog';
import { h, icon, store } from '../util';
import { defineDict, lang, LANGS, setLang, type Lang } from '../i18n';
import { prefs, setPref, ACCENTS, effectiveTheme, onTheme, onPref, type Accent, type Theme } from '../prefs';
import { runCommand } from '../commands';
import { useCss } from '../screen-css';
import css from './settings.xcss';
import { keyboardPane } from './keyboard';

const sx = defineDict({
  general: 'General', editor: 'Editor', run: 'Run', keyboard: 'Keyboard',
  appearance: 'Appearance', sys: 'Match System', light: 'Light', dark: 'Dark', accent: 'Accent Color',
  blue: 'Blue', purple: 'Purple', pink: 'Pink', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', graphite: 'Graphite',
  interface: 'Interface', language: 'Language', statusBar: 'Show Status Bar', startup: 'Startup', restoreTabs: 'Reopen Tabs at Startup',
  reloadTitle: 'Reload to Apply?', reloadMsg: 'The page reloads to switch the language.', reload: 'Reload',
  text: 'Text', fontSize: 'Font Size', fontSizeDown: 'Decrease Font Size', fontSizeUp: 'Increase Font Size', lineHeight: 'Line Height', tabSize: 'Tab Size', wordWrap: 'Word Wrap',
  files: 'Files', autoSave: 'Auto Save', preview: 'Preview',
  before: 'Before Running', saveBefore: 'Save Files Before Running', during: 'When Running', focusTerm: 'Focus Terminal When a Run Starts', clearTerm: 'Clear Terminal Before Each Run',
  limits: 'Limits', memLimit: 'Default Memory Limit', memHint: 'Applies to runs without their own limit. Leave empty for none.', none: 'None', editConfigs: 'Edit Run Configurations…', configs: 'Configurations',
}, {
  general: 'Général', editor: 'Éditeur', run: 'Exécution', keyboard: 'Clavier',
  appearance: 'Apparence', sys: 'Suivre le système', light: 'Clair', dark: 'Sombre', accent: "Couleur d'accentuation",
  blue: 'Bleu', purple: 'Violet', pink: 'Rose', red: 'Rouge', orange: 'Orange', yellow: 'Jaune', green: 'Vert', graphite: 'Graphite',
  interface: 'Interface', language: 'Langue', statusBar: "Afficher la barre d'état", startup: 'Démarrage', restoreTabs: 'Rouvrir les onglets au démarrage',
  reloadTitle: 'Recharger pour appliquer ?', reloadMsg: 'La page se recharge pour changer de langue.', reload: 'Recharger',
  text: 'Texte', fontSize: 'Taille de police', fontSizeDown: 'Réduire la taille de police', fontSizeUp: 'Augmenter la taille de police', lineHeight: 'Hauteur de ligne', tabSize: 'Taille de tabulation', wordWrap: 'Retour à la ligne',
  files: 'Fichiers', autoSave: 'Enregistrement automatique', preview: 'Aperçu',
  before: "Avant l'exécution", saveBefore: "Enregistrer les fichiers avant l'exécution", during: "Pendant l'exécution", focusTerm: "Activer le terminal au début d'une exécution", clearTerm: "Effacer le terminal avant chaque exécution",
  limits: 'Limites', memLimit: 'Limite de mémoire par défaut', memHint: 'S\'applique aux exécutions sans limite propre. Laisser vide pour aucune.', none: 'Aucune', editConfigs: "Modifier les configurations d'exécution…", configs: 'Configurations',
});

type Pane = 'general' | 'editor' | 'run' | 'keyboard';
const PANES: [Pane, string][] = [['general', 'gear'], ['editor', 'edit'], ['run', 'play'], ['keyboard', 'keyboard']];

let uid = 0;
const section = (title: string | null, ...rows: Node[]) => h('section', { class: 'st-sec' }, title ? h('h3', null, title) : null, ...rows);
const row = (label: string, ctl: Node | Node[], opts: { hint?: string; top?: boolean; id?: string } = {}) => h('div', { class: 'st-row' + (opts.top ? ' top' : '') },
  h(opts.id ? 'label' : 'div', { class: 'st-lab', for: opts.id }, label), h('div', { class: 'st-ctl' }, ctl, opts.hint ? h('div', { class: 'st-hint' }, opts.hint) : null));

/** Radio semantics for a group of buttons: one tab stop (the checked one), arrows move and select. */
function radios<T>(label: string, cls: string, opts: { v: T; el: HTMLElement }[], cur: T, pick: (v: T) => void, tab = false): HTMLElement {
  const g = h('div', { class: cls, role: tab ? 'tablist' : 'radiogroup', 'aria-label': label || null });
  const attr = tab ? 'aria-selected' : 'aria-checked';
  const mark = (v: T) => opts.forEach((o) => { const on = o.v === v; o.el.setAttribute(attr, String(on)); o.el.tabIndex = on ? 0 : -1; });
  for (const o of opts) { o.el.setAttribute('role', tab ? 'tab' : 'radio'); o.el.addEventListener('click', () => { mark(o.v); pick(o.v); }); g.append(o.el); }
  mark(cur);
  g.addEventListener('keydown', (e) => {
    const i = opts.findIndex((o) => o.el === document.activeElement); if (i < 0) return;
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (!d) return;
    e.preventDefault(); const n = opts[(i + d + opts.length) % opts.length].el; n.focus(); n.click();
  });
  return g;
}
const sw = (label: string, on: boolean, set: (v: boolean) => void, id = 'sw' + ++uid) =>
  h('input', { type: 'checkbox', class: 'switch', role: 'switch', id, 'aria-label': label, checked: on, onChange: (e: Event) => set((e.target as HTMLInputElement).checked) });
const switchRow = (label: string, on: boolean, set: (v: boolean) => void) => { const id = 'sw' + ++uid; return row(label, sw(label, on, set, id), { id }); };
const pick = <T extends string | number>(label: string, o: [T, string][], cur: T, set: (v: T) => void, id: string) => {
  const s = h('select', { id, 'aria-label': label }, ...o.map(([v, l]) => h('option', { value: String(v), selected: v === cur }, l)));
  s.addEventListener('change', () => set((typeof cur === 'number' ? Number(s.value) : s.value) as T)); return s;
};
const num = (label: string, v: number, min: number, max: number, set: (n: number) => void, step = 1, empty = false) => {
  const inp = h('input', { type: 'number', class: 'st-num', min, max, step, 'aria-label': label, value: empty && !v ? '' : v });
  const ok = (n: number) => Math.min(max, Math.max(min, Math.round(n)));
  inp.addEventListener('change', () => { const n = parseFloat(inp.value); if (isNaN(n)) { if (empty) { set(0); inp.value = ''; } else inp.value = String(v); return; } v = ok(n); inp.value = String(v); set(v); });
  return Object.assign(inp, { bump(d: number) { v = ok((parseFloat(inp.value) || v) + d); inp.value = String(v); set(v); } });
};

function tilePreview(theme: Theme): HTMLElement {
  const layer = (th: string, half = false) => h('div', { class: 'st-pv' + (half ? ' half' : ''), 'data-theme': th, 'data-accent': document.documentElement.dataset.accent },
    h('i', { class: 'pt' }), h('div', { class: 'pv-s' }, h('b'), h('b'), h('b')), h('div', { class: 'pv-e' }, h('b'), h('b', { class: 'a' }), h('b'), h('b')));
  return h('span', { class: 'st-pvw' }, theme === 'system' ? [layer('light'), layer('dark', true)] : layer(theme));
}

function generalPane(): HTMLElement {
  const themes: [Theme, string][] = [['system', sx('sys')], ['light', sx('light')], ['dark', sx('dark')]];
  const tiles = radios(sx('appearance'), 'st-tiles', themes.map(([v, l]) => ({ v, el: h('button', { type: 'button', class: 'st-tile' }, tilePreview(v), h('span', null, l)) })), prefs.theme, (v) => setPref('theme', v));
  const sws = ACCENTS.map((a) => ({ v: a, el: h('button', { type: 'button', class: 'st-sw', 'data-accent': a, 'data-theme': effectiveTheme(), title: sx(a), 'aria-label': sx(a) }, icon('check', 12)) }));
  const swatches = radios(sx('accent'), 'st-sws', sws, prefs.accent, (v: Accent) => setPref('accent', v));
  const lid = 'st-lang';
  const language = pick<Lang>(sx('language'), (Object.keys(LANGS) as Lang[]).map((l) => [l, LANGS[l]]), lang, (l) => {
    if (l === lang) return;
    void confirmDlg(sx('reloadMsg'), sx('reload'), false, sx('reloadTitle')).then((ok) => { if (ok) setLang(l); else openSettings('general'); });
  }, lid);
  return h('div', { class: 'st-pane' },
    section(null, row(sx('appearance'), tiles, { top: true }), row(sx('accent'), swatches)),
    section(sx('interface'), row(sx('language'), language, { id: lid }), switchRow(sx('statusBar'), prefs.statusBar, (v) => setPref('statusBar', v))),
    section(sx('startup'), switchRow(sx('restoreTabs'), prefs.restoreTabs, (v) => setPref('restoreTabs', v))));
}

function editorPane(): HTMLElement {
  const fs = num(sx('fontSize'), prefs.editorFontSize, 9, 32, (n) => setPref('editorFontSize', n));
  const lhs = [1.4, 1.5, 1.6, 1.8]; if (!lhs.includes(prefs.editorLineHeight)) lhs.push(prefs.editorLineHeight);
  const tabs = radios(sx('tabSize'), 'segmented', [2, 4, 8].map((n) => ({ v: n, el: h('button', { type: 'button' }, String(n)) })), prefs.tabSize, (n) => { setPref('tabSize', n); code.style.tabSize = String(n); });
  const code = h('pre', { class: 'st-code', 'aria-label': sx('preview'), style: `tab-size:${prefs.tabSize}` },
    h('span', { class: 'k' }, 'function'), ' ', h('span', { class: 'f' }, 'greet'), '(name) {\n\t', h('span', { class: 'k' }, 'return'), ' ', h('span', { class: 's' }, '"Hello, "'), ' + name;\n}');
  const lh = pick(sx('lineHeight'), lhs.sort().map((n) => [n, String(n)] as [number, string]), prefs.editorLineHeight, (n) => setPref('editorLineHeight', n), 'st-lh');
  return h('div', { class: 'st-pane' },
    section(sx('preview'), h('div', { class: 'st-prev' }, code)),
    section(sx('text'),
      row(sx('fontSize'), h('span', { class: 'st-step' }, h('button', { type: 'button', class: 'icon-btn sm', title: sx('fontSizeDown'), 'aria-label': sx('fontSizeDown'), onClick: () => fs.bump(-1) }, icon('minus', 14)), fs,
        h('button', { type: 'button', class: 'icon-btn sm', title: sx('fontSizeUp'), 'aria-label': sx('fontSizeUp'), onClick: () => fs.bump(1) }, icon('plus', 14)))),
      row(sx('lineHeight'), lh, { id: 'st-lh' }), row(sx('tabSize'), tabs), switchRow(sx('wordWrap'), prefs.wordWrap, (v) => setPref('wordWrap', v))),
    section(sx('files'), switchRow(sx('autoSave'), prefs.autoSave, (v) => setPref('autoSave', v))));
}

function runPane(close: () => void): HTMLElement {
  const mem = num(sx('memLimit'), prefs.runMemLimitMB, 0, 65536, (n) => setPref('runMemLimitMB', n), 64, true); mem.placeholder = sx('none'); mem.id = 'st-mem';
  return h('div', { class: 'st-pane' },
    section(sx('before'), switchRow(sx('saveBefore'), prefs.runSaveBefore, (v) => setPref('runSaveBefore', v))),
    section(sx('during'), switchRow(sx('focusTerm'), prefs.runFocusTerminal, (v) => setPref('runFocusTerminal', v)), switchRow(sx('clearTerm'), prefs.runClearTerminal, (v) => setPref('runClearTerminal', v))),
    section(sx('limits'), row(sx('memLimit'), h('span', { class: 'st-step' }, mem, h('span', { class: 'dim' }, 'MB')), { id: 'st-mem', hint: sx('memHint') })),
    section(sx('configs'), row('', h('button', { type: 'button', class: 'btn', onClick: () => { close(); runCommand('run.editConfigs'); } }, sx('editConfigs')))));
}

/** Opens the Settings window on `pane` (default: the last one used). */
export function openSettings(pane?: Pane): void {
  useCss('settings', css);
  let cur: Pane = pane ?? store.get<Pane>('settings.pane', 'general'); if (!PANES.some(([p]) => p === cur)) cur = 'general';
  const panel = h('div', { class: 'st-panel', role: 'tabpanel' });
  const tabs = PANES.map(([p, ic]) => ({ v: p, el: h('button', { type: 'button', class: 'st-tab', title: sx(p) }, icon(ic, 20), h('span', null, sx(p))) }));
  const bar = radios<Pane>('', 'st-tabs', tabs, cur, (p) => show(p), true);
  const d = openDialog<void>({ window: true, size: 'lg', title: sx(cur), className: 'dlg-settings', cancel: undefined, body: panel });
  const title = d.el.querySelector('h2')!;
  function show(p: Pane): void {
    cur = p; store.set('settings.pane', p); title.textContent = sx(p);
    panel.replaceChildren(p === 'general' ? generalPane() : p === 'editor' ? editorPane() : p === 'run' ? runPane(() => d.close()) : keyboardPane());
  }
  d.el.querySelector('.dlg-head')!.insertBefore(bar, d.el.querySelector('.dlg-x'));
  show(cur); tabs.find((t) => t.v === cur)!.el.focus();
  const offs = [onTheme(() => d.el.querySelectorAll('.st-sw').forEach((s) => s.setAttribute('data-theme', effectiveTheme()))),
    onPref((k) => { if (k !== 'accent') return; const a = document.documentElement.dataset.accent; d.el.querySelectorAll('.st-pv').forEach((p) => { if (a) p.setAttribute('data-accent', a); else p.removeAttribute('data-accent'); }); })];
  // a replacing dialog (confirmation) closes this one without resolving it: still clean up
  d.el.addEventListener('close', () => { offs.forEach((f) => f()); d.el.remove(); });
}
