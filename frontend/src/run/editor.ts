// Edit Configurations window (lazy): master-detail editor for run configurations.
import { api, errText } from '../api';
import { t, defineDict } from '../i18n';
import { h, icon, basename, dirname, debounce, toast } from '../util';
import { openDialog, confirmDlg, type DialogHandle } from '../dialog';
import { state, langName } from '../state';
import { openPaths, activePath } from '../editor';
import { CURRENT, activeId, currentConfig, getConfig, loadShared, newConfigId, saveConfigs, savedConfigs, setActive, sharedStatus, type Cfg } from './configs';
import { getDetect, run } from './run';
import css from './editor.xcss';

const d = defineDict({
  title: 'Run Configurations', list: 'Configurations', add: 'Add Configuration', addFile: 'File Configuration', addCommand: 'Command Configuration', remove: 'Remove Configuration', dup: 'Duplicate Configuration',
  newName: 'New Configuration', copy: '{name} copy', untitled: 'Untitled', empty: 'No saved configurations yet. Use the add button to create one.',
  name: 'Name', type: 'Type', file: 'File', lang: 'Language', ver: 'Version', cwd: 'Working Directory', cmd: 'Command', args: 'Arguments', env: 'Environment Variables', mem: 'Memory Limit', store: 'Store In',
  tFile: 'File', tCommand: 'Command', choose: 'Choose…', filePh: 'Search for a file in the workspace', noMatch: 'No matching file',
  auto: 'Detect Automatically', coreDefault: 'Default (core)', verDefault: 'Default', notInstalled: 'not installed', cwdRoot: 'Workspace root', cmdPh: 'For example: npm test',
  cmdHelp: 'Placeholders: {file} file relative to the working directory, {name} file name without extension, {path} path in the workspace, {dir} folder of the file.',
  argsPh: 'Added after the command', envKey: 'NAME', envVal: 'value', envAdd: 'Add Variable', envRemove: 'Remove variable',
  envBad: 'Names use letters, digits and underscores, and cannot start with a digit.', envDup: '{name} is defined twice.',
  memPh: 'No limit', storeWs: 'Workspace', storeBrowser: 'This Browser', storeHelpWs: 'Shared with everyone using this workspace. Saved in .alllang/run.json.', storeHelpBrowser: 'Only available in this browser.',
  storeOff: 'Workspace configurations are unavailable right now.',
  errName: 'Enter a name.', errNameDup: 'Another configuration already uses this name.', errFile: 'Choose the file to run.', errCmd: 'Enter the command to run.',
  run: 'Run', ok: 'OK', discardTitle: 'Discard changes?', discardMsg: 'Your edits to the run configurations will be lost.', discard: 'Discard',
  rmTitle: 'Remove “{name}”?', rmMsg: 'It is removed for good when you click OK.', rm: 'Remove',
  curNote: 'Current File runs the file open in the editor with automatic detection. To change its language, version or command, use Save as Run Configuration in the Run menu.',
  curNone: 'No file is open', saveFail: 'Could not save: {err}',
}, {
  title: "Configurations d'exécution", list: 'Configurations', add: 'Ajouter une configuration', addFile: 'Configuration de fichier', addCommand: 'Configuration de commande', remove: 'Supprimer la configuration', dup: 'Dupliquer la configuration',
  newName: 'Nouvelle configuration', copy: '{name} copie', untitled: 'Sans nom', empty: 'Aucune configuration enregistrée. Utilisez le bouton d’ajout pour en créer une.',
  name: 'Nom', type: 'Type', file: 'Fichier', lang: 'Langage', ver: 'Version', cwd: 'Dossier de travail', cmd: 'Commande', args: 'Arguments', env: "Variables d'environnement", mem: 'Limite mémoire', store: 'Enregistrer dans',
  tFile: 'Fichier', tCommand: 'Commande', choose: 'Choisir…', filePh: "Rechercher un fichier de l'espace de travail", noMatch: 'Aucun fichier correspondant',
  auto: 'Détecter automatiquement', coreDefault: 'Par défaut (core)', verDefault: 'Par défaut', notInstalled: 'non installé', cwdRoot: "Racine de l'espace de travail", cmdPh: 'Par exemple : npm test',
  cmdHelp: "Variables : {file} fichier relatif au dossier de travail, {name} nom du fichier sans extension, {path} chemin dans l'espace de travail, {dir} dossier du fichier.",
  argsPh: 'Ajoutés après la commande', envKey: 'NOM', envVal: 'valeur', envAdd: 'Ajouter une variable', envRemove: 'Supprimer la variable',
  envBad: 'Les noms utilisent des lettres, chiffres et tirets bas, et ne commencent pas par un chiffre.', envDup: '{name} est défini deux fois.',
  memPh: 'Aucune limite', storeWs: 'Espace de travail', storeBrowser: 'Ce navigateur', storeHelpWs: "Partagée avec tous ceux qui utilisent cet espace de travail. Enregistrée dans .alllang/run.json.", storeHelpBrowser: 'Disponible uniquement dans ce navigateur.',
  storeOff: "Les configurations de l'espace de travail sont indisponibles pour le moment.",
  errName: 'Saisissez un nom.', errNameDup: 'Une autre configuration porte déjà ce nom.', errFile: 'Choisissez le fichier à exécuter.', errCmd: 'Saisissez la commande à exécuter.',
  run: 'Exécuter', ok: 'OK', discardTitle: 'Abandonner les modifications ?', discardMsg: 'Vos modifications des configurations seront perdues.', discard: 'Abandonner',
  rmTitle: 'Supprimer « {name} » ?', rmMsg: 'Elle est supprimée définitivement quand vous cliquez sur OK.', rm: 'Supprimer',
  curNote: "Fichier courant exécute le fichier ouvert dans l'éditeur avec la détection automatique. Pour changer son langage, sa version ou sa commande, utilisez Enregistrer comme configuration d'exécution dans le menu Exécuter.",
  curNone: 'Aucun fichier ouvert', saveFail: 'Enregistrement impossible : {err}',
});

const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
type Row = { k: string; v: string };
let styled = false; let draft: Cfg[] = []; let orig = ''; let sel = CURRENT; let submitted = false;
const touched = new Set<string>(); const envRows = new Map<string, Row[]>();
let handle: DialogHandle<string> | null = null; let opener: HTMLElement | null = null;
let listEl: HTMLElement, formEl: HTMLElement, rmB: HTMLButtonElement, dupB: HTMLButtonElement, addMenu: HTMLElement | null = null;
let errEls: Record<string, HTMLElement> = {}; let verSel: HTMLSelectElement | null = null; let cmdIn: HTMLInputElement | null = null; let cwdIn: HTMLInputElement | null = null;
interface Info { lang: string; command: string; cwd: string; versions: { version: string; installed?: boolean }[] }
let info: Info | null = null; let iseq = 0;

const stable = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
const cur = (): Cfg => draft.find((c) => c.id === sel) ?? currentConfig();
const dirty = () => stable(draft.map(clean)) !== orig;
const order = (): Cfg[] => [currentConfig(), ...draft.filter((c) => c.shared), ...draft.filter((c) => !c.shared)];
const nonEmpty = (s?: string) => s?.trim() || undefined;
function clean(c: Cfg): Cfg {
  const o: Cfg = { id: c.id, name: c.name.trim(), kind: c.kind, shared: c.shared };
  const set = <K extends keyof Cfg>(k: K, v: Cfg[K] | undefined) => { if (v !== undefined && v !== '') o[k] = v; };
  if (c.kind === 'file') set('path', nonEmpty(c.path)); set('lang', nonEmpty(c.lang)); set('version', nonEmpty(c.version)); set('cwd', nonEmpty(c.cwd)); set('command', nonEmpty(c.command));
  set('args', nonEmpty(c.args)); if (c.env && Object.keys(c.env).length) o.env = { ...c.env }; if (c.memLimitMB && c.memLimitMB > 0) o.memLimitMB = c.memLimitMB;
  return o;
}
const rowsOf = (c: Cfg): Row[] => { let r = envRows.get(c.id); if (!r) envRows.set(c.id, r = Object.entries(c.env ?? {}).map(([k, v]) => ({ k, v }))); return r; };
function syncEnv(c: Cfg): void { const e: Record<string, string> = {}; for (const r of rowsOf(c)) { const k = r.k.trim(); if (ENV_KEY.test(k) && !(k in e)) e[k] = r.v; } c.env = Object.keys(e).length ? e : undefined; }
function envErrors(c: Cfg): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const r of rowsOf(c)) { const k = r.k.trim(); if (!k && !r.v) continue; if (!ENV_KEY.test(k)) out.push(d('envBad')); else if (seen.has(k)) out.push(d('envDup', { name: k })); seen.add(k); }
  return out;
}
function errs(c: Cfg): Record<string, string> {
  const e: Record<string, string> = {}; const n = c.name.trim();
  if (!n) e.name = d('errName'); else if (order().some((o) => o.id !== c.id && o.name.trim().toLowerCase() === n.toLowerCase())) e.name = d('errNameDup');
  if (c.kind === 'file' && !c.path?.trim()) e.path = d('errFile');
  if (c.kind === 'command' && !c.command?.trim()) e.command = d('errCmd');
  const ev = envErrors(c); if (ev.length) e.env = ev[0];
  return e;
}
const shown = (c: Cfg, f: string) => submitted || touched.has(c.id + ':' + f);
function paintErrors(): void {
  const c = cur(); const e = errs(c);
  for (const [f, el] of Object.entries(errEls)) { const m = shown(c, f) ? e[f] ?? '' : ''; el.textContent = m; el.previousElementSibling?.setAttribute('aria-invalid', String(!!m)); }
  formEl.querySelectorAll('.rce-env-k').forEach((el, i) => { const r = rowsOf(c)[i]; const k = r?.k.trim() ?? ''; el.setAttribute('aria-invalid', String(shown(c, 'env') && !!k && !ENV_KEY.test(k))); });
}
const touch = (c: Cfg, f: string) => { touched.add(c.id + ':' + f); };

// ---- small controls ----
function segmented(label: string, opts: { value: string; label: string; disabled?: boolean }[], value: string, onChange: (v: string) => void): HTMLElement & { set(v: string): void } {
  const el = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label }) as unknown as HTMLElement & { set(v: string): void };
  const bs = opts.map((o) => h('button', { type: 'button', role: 'radio', disabled: o.disabled, onClick: () => pick(o.value) }, o.label));
  const set = (v: string) => { value = v; bs.forEach((b, i) => { b.setAttribute('aria-checked', String(opts[i].value === v)); b.tabIndex = opts[i].value === v ? 0 : -1; }); };
  const pick = (v: string) => { set(v); onChange(v); };
  el.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault();
    const en = opts.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0); const at = en.indexOf(opts.findIndex((o) => o.value === value));
    const n = en[(at + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + en.length) % en.length]; pick(opts[n].value); bs[n].focus();
  });
  el.append(...bs); el.set = set; set(value); return el;
}
const row = (label: string, ctl: Node | Node[], o: { id?: string; err?: string; help?: string; labelId?: string } = {}) => {
  const e = o.err ? (errEls[o.err] = h('div', { class: 'rce-err', role: 'alert' })) : null;
  return h('div', { class: 'rce-row' }, o.id ? h('label', { class: 'rce-lab', for: o.id }, label) : h('span', { class: 'rce-lab', id: o.labelId }, label),
    h('div', { class: 'rce-ctl' }, ...(Array.isArray(ctl) ? ctl : [ctl]), e, o.help ? h('div', { class: 'rce-help' }, o.help) : null));
};
const val = (s: string, mono = false) => h('div', { class: 'rce-val' + (mono ? ' mono' : '') }, s || '—');

// ---- language / version options ----
const langOpts = (c: Cfg): HTMLOptionElement[] => [
  h('option', { value: '', selected: !c.lang }, c.kind === 'file' ? d('auto') : d('coreDefault')),
  ...state.langs.filter((l) => c.kind === 'file' || l.id !== 'core').map((l) => h('option', { value: l.id, selected: c.lang === l.id }, l.name + (l.installed ? '' : ` (${d('notInstalled')})`))),
  ...(c.lang && !state.langs.some((l) => l.id === c.lang) ? [h('option', { value: c.lang, selected: true }, c.lang)] : []),
];
function fillVersions(): void {
  if (!verSel) return; const c = cur(); const lid = c.lang || (c.kind === 'file' ? info?.lang : 'core');
  const known = state.langs.find((l) => l.id === lid)?.versions?.map((v) => ({ version: v.version, installed: v.installed })) ?? info?.versions ?? [];
  const list = c.lang || c.kind === 'command' ? known : info?.versions ?? known;
  const opts = [h('option', { value: '', selected: !c.version }, d('verDefault')), ...list.map((v) => h('option', { value: v.version, selected: c.version === v.version }, v.version + (v.installed === false ? ` (${d('notInstalled')})` : '')))];
  if (c.version && !list.some((v) => v.version === c.version)) opts.push(h('option', { value: c.version, selected: true }, c.version));
  verSel.replaceChildren(...opts); verSel.disabled = !list.length && !c.version;
}
const probe = debounce(() => {
  const c = cur(); const my = ++iseq;
  if (c.kind !== 'file' || !c.path?.trim()) { info = null; placeholders(); fillVersions(); return; }
  void api.detect(c.path.trim(), c.lang || undefined, c.version || undefined).then((r) => {
    if (my !== iseq) return;
    info = { lang: r.lang, command: r.command, cwd: r.cwd, versions: (r.versions ?? []).map((v) => typeof v === 'string' ? { version: v } : v) };
  }).catch(() => { if (my === iseq) info = null; }).finally(() => { if (my === iseq) { placeholders(); fillVersions(); } });
}, 250);
function placeholders(): void {
  const c = cur(); if (cmdIn) cmdIn.placeholder = c.kind === 'file' ? info?.command ?? '' : d('cmdPh');
  if (cwdIn) cwdIn.placeholder = (c.kind === 'file' && (info?.cwd || dirname(c.path ?? ''))) || d('cwdRoot');
}

// ---- file picker (search the workspace, results under the field) ----
function filePicker(c: Cfg): HTMLElement {
  const inp = h('input', { id: 'rce-path', class: 'mono', spellcheck: 'false', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'rce-pop', placeholder: d('filePh'), value: c.path ?? '' });
  const pop = h('div', { id: 'rce-pop', class: 'rce-pop material hidden', role: 'listbox' }); let items: string[] = []; let at = 0; let seq = 0;
  const wrap = h('div', { class: 'rce-file' });
  const close = () => { pop.classList.add('hidden'); inp.setAttribute('aria-expanded', 'false'); wrap.removeAttribute('data-enter-ignore'); };
  const paint = () => {
    pop.replaceChildren(...(items.length ? items.map((p, i) => h('div', { class: 'rce-po' + (i === at ? ' sel' : ''), role: 'option', 'aria-selected': String(i === at), onMousedown: (e: Event) => { e.preventDefault(); choose(p); } },
      h('span', { class: 'mono' }, basename(p)), h('span', { class: 'dim' }, ' ' + dirname(p)))) : [h('div', { class: 'rce-po none' }, d('noMatch'))]));
    pop.classList.remove('hidden'); inp.setAttribute('aria-expanded', 'true'); wrap.setAttribute('data-enter-ignore', ''); pop.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const choose = (p: string) => { inp.value = p; c.path = p; touch(c, 'path'); close(); after(); probe(); };
  const search = async () => {
    const q = inp.value.trim(); const my = ++seq; at = 0;
    try { items = q ? (await api.search(q, 40)).slice(0, 40) : openPaths(); } catch { items = []; }
    if (my === seq) paint();
  };
  const find = debounce(() => void search(), 120);
  inp.addEventListener('input', () => { c.path = inp.value; touch(c, 'path'); after(); find(); probe(); });
  inp.addEventListener('keydown', (e) => {
    const open = !pop.classList.contains('hidden');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) { void search(); return; } at = Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); paint(); }
    else if (e.key === 'Enter' && open && items[at]) { e.preventDefault(); choose(items[at]); }
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close(); }
  });
  inp.addEventListener('blur', () => setTimeout(close, 100));
  wrap.append(h('div', { class: 'rce-filerow' }, inp, h('button', { type: 'button', class: 'btn', onClick: () => { inp.focus(); void search(); } }, d('choose'))), pop);
  return wrap;
}

// ---- form ----
function after(): void { renderList(false); paintErrors(); }
function renderCurrent(): void {
  const dt = getDetect(); const p = activePath();
  formEl.replaceChildren(row(d('name'), val(t('rc.currentFile'))), row(d('type'), val(d('tFile'))), row(d('file'), val(p ?? d('curNone'), true)),
    row(d('lang'), val(dt ? langName(dt.lang) : '')), row(d('ver'), val(dt?.version ?? d('verDefault'))), row(d('cwd'), val(dt ? dt.cwd || d('cwdRoot') : '', true)),
    row(d('cmd'), val(dt?.command ?? '', true)), h('p', { class: 'rce-note' }, d('curNote')));
}
function renderEnv(c: Cfg): HTMLElement {
  const box = h('div', { class: 'rce-env' });
  const paint = () => {
    box.replaceChildren(...rowsOf(c).map((r, i) => {
      const k = h('input', { class: 'rce-env-k mono', value: r.k, placeholder: d('envKey'), spellcheck: 'false', autocomplete: 'off', 'aria-label': d('envKey') });
      const v = h('input', { class: 'rce-env-v mono', value: r.v, placeholder: d('envVal'), spellcheck: 'false', autocomplete: 'off', 'aria-label': d('envVal') });
      const ch = () => { r.k = k.value; r.v = v.value; touch(c, 'env'); syncEnv(c); after(); };
      k.addEventListener('input', ch); v.addEventListener('input', ch);
      return h('div', { class: 'rce-env-row' }, k, v, h('button', { type: 'button', class: 'icon-btn sm', title: d('envRemove'), 'aria-label': d('envRemove'), onClick: () => { rowsOf(c).splice(i, 1); syncEnv(c); paint(); after(); } }, icon('minus', 14)));
    }), h('button', { type: 'button', class: 'btn sm rce-envadd', onClick: () => { rowsOf(c).push({ k: '', v: '' }); paint(); box.querySelectorAll<HTMLInputElement>('.rce-env-k')[rowsOf(c).length - 1]?.focus(); } }, icon('plus', 13), d('envAdd')));
  };
  paint(); return box;
}
function renderForm(): void {
  const c = cur(); errEls = {}; verSel = null; cmdIn = null; cwdIn = null;
  if (c.id === CURRENT) { renderCurrent(); return; }
  const name = h('input', { id: 'rce-name', value: c.name, spellcheck: 'false', autocomplete: 'off' });
  name.addEventListener('input', () => { c.name = name.value; touch(c, 'name'); after(); }); name.addEventListener('blur', () => { touch(c, 'name'); paintErrors(); });
  const kind = segmented(d('type'), [{ value: 'file', label: d('tFile') }, { value: 'command', label: d('tCommand') }], c.kind, (v) => { c.kind = v as Cfg['kind']; info = null; renderForm(); renderList(false); probe(); });
  const lang = h('select', { id: 'rce-lang' }, ...langOpts(c));
  lang.addEventListener('change', () => { c.lang = lang.value || undefined; c.version = undefined; fillVersions(); probe(); });
  verSel = h('select', { id: 'rce-ver' }); verSel.addEventListener('change', () => { c.version = verSel!.value || undefined; probe(); });
  cwdIn = h('input', { id: 'rce-cwd', class: 'mono', value: c.cwd ?? '', spellcheck: 'false', autocomplete: 'off' }); cwdIn.addEventListener('input', () => { c.cwd = cwdIn!.value; });
  cmdIn = h('input', { id: 'rce-cmd', class: 'mono', value: c.command ?? '', spellcheck: 'false', autocomplete: 'off' });
  cmdIn.addEventListener('input', () => { c.command = cmdIn!.value; touch(c, 'command'); paintErrors(); });
  const args = h('input', { id: 'rce-args', class: 'mono', value: c.args ?? '', placeholder: d('argsPh'), spellcheck: 'false', autocomplete: 'off' }); args.addEventListener('input', () => { c.args = args.value; });
  const mem = h('input', { id: 'rce-mem', type: 'number', min: '0', step: '64', value: c.memLimitMB ? String(c.memLimitMB) : '', placeholder: d('memPh'), class: 'rce-mem' });
  mem.addEventListener('input', () => { const n = parseInt(mem.value, 10); c.memLimitMB = n > 0 ? n : undefined; });
  const off = sharedStatus() !== 'ok';
  const help = h('div', { class: 'rce-help' }, off ? d('storeOff') : c.shared ? d('storeHelpWs') : d('storeHelpBrowser'));
  const store = segmented(d('store'), [{ value: 'ws', label: d('storeWs'), disabled: off && !c.shared }, { value: 'local', label: d('storeBrowser') }], c.shared ? 'ws' : 'local', (v) => { c.shared = v === 'ws'; help.textContent = off ? d('storeOff') : c.shared ? d('storeHelpWs') : d('storeHelpBrowser'); renderList(false); });
  const rows: Node[] = [row(d('name'), name, { id: 'rce-name', err: 'name' }), row(d('type'), kind, { labelId: 'rce-kind' })];
  if (c.kind === 'file') rows.push(row(d('file'), filePicker(c), { id: 'rce-path', err: 'path' }));
  rows.push(row(d('lang'), lang, { id: 'rce-lang' }), row(d('ver'), verSel, { id: 'rce-ver' }), row(d('cwd'), cwdIn, { id: 'rce-cwd' }),
    row(d('cmd'), cmdIn, { id: 'rce-cmd', err: 'command', help: d('cmdHelp') }), row(d('args'), args, { id: 'rce-args' }),
    row(d('env'), renderEnv(c), { labelId: 'rce-envl', err: 'env' }), row(d('mem'), h('div', { class: 'rce-memrow' }, mem, h('span', { class: 'dim' }, t('unit.mb'))), { id: 'rce-mem' }),
    row(d('store'), [store, help], { labelId: 'rce-store' }));
  formEl.replaceChildren(...rows); fillVersions(); placeholders(); paintErrors();
}

// ---- list ----
const iconOf = (c: Cfg) => c.id === CURRENT ? 'play' : c.kind === 'file' ? 'file' : 'term';
function renderList(focus = false): void {
  const item = (c: Cfg) => h('div', { class: 'rce-item' + (c.id === sel ? ' sel' : ''), role: 'option', id: 'rce-o-' + c.id, 'aria-selected': String(c.id === sel), onClick: () => { select(c.id); listEl.focus(); } },
    icon(iconOf(c), 14), h('span', { class: 'rce-iname' + (c.name.trim() || c.id === CURRENT ? '' : ' dim') }, c.id === CURRENT ? t('rc.currentFile') : c.name.trim() || d('untitled')));
  const grp = (label: string, l: Cfg[]) => l.length ? [h('div', { role: 'group', 'aria-label': label }, h('div', { class: 'rce-gh', 'aria-hidden': 'true' }, label), ...l.map(item))] : [];
  const sh = draft.filter((c) => c.shared); const lo = draft.filter((c) => !c.shared);
  listEl.replaceChildren(item(currentConfig()), ...grp(t('rc.workspace'), sh), ...grp(t('rc.browser'), lo), ...(draft.length ? [] : [h('p', { class: 'rce-empty' }, d('empty'))]));
  listEl.setAttribute('aria-activedescendant', 'rce-o-' + sel); rmB.disabled = dupB.disabled = sel === CURRENT;
  if (focus) listEl.focus(); listEl.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
}
function select(id: string): void { if (id === sel) return; sel = id; info = null; renderList(); renderForm(); probe(); }
const uniqueName = (base: string) => { let n = base, i = 2; while (order().some((c) => c.name.trim().toLowerCase() === n.toLowerCase())) n = `${base} ${i++}`; return n; };
function addConfig(kind: Cfg['kind']): void {
  const c: Cfg = { id: newConfigId(), name: uniqueName(d('newName')), kind, shared: false, path: kind === 'file' ? activePath() ?? undefined : undefined };
  draft.push(c); sel = c.id; info = null; renderList(); renderForm(); probe(); (formEl.querySelector('#rce-name') as HTMLInputElement | null)?.select();
  (formEl.querySelector('#rce-name') as HTMLInputElement | null)?.focus();
}
function duplicate(): void {
  const c = cur(); if (c.id === CURRENT) return;
  const n: Cfg = { ...c, id: newConfigId(), name: uniqueName(d('copy', { name: c.name.trim() })), env: c.env && { ...c.env } };
  envRows.set(n.id, rowsOf(c).map((r) => ({ ...r }))); draft.splice(draft.indexOf(c) + 1, 0, n); sel = n.id; info = null; renderList(true); renderForm(); probe();
}
async function remove(): Promise<void> {
  const c = cur(); if (c.id === CURRENT) return;
  await leaveForDialog(() => confirmDlg(d('rmMsg'), d('rm'), true, d('rmTitle', { name: c.name.trim() || d('untitled') }))).then((ok) => {
    if (!ok) return; const i = order().indexOf(c); draft = draft.filter((x) => x !== c); const o = order(); sel = (o[Math.min(i, o.length - 1)] ?? o[0]).id;
    info = null; renderList(true); renderForm(); probe();
  });
}
/** Another dialog replaces this window while it is open: ask, then bring the window back with its state intact. */
async function leaveForDialog<T>(f: () => Promise<T>): Promise<T> {
  const old = handle; const r = await f(); old?.el.remove(); show(true); return r;
}
async function discard(): Promise<void> {
  const old = handle; const ok = await confirmDlg(d('discardMsg'), d('discard'), true, d('discardTitle')); old?.el.remove();
  if (ok) { handle = null; if (opener?.isConnected) opener.focus(); } else show(true);
}
function attemptCancel(): void { if (addMenu) { closeAddMenu(); return; } if (!dirty()) handle?.close('cancel'); else void discard(); }

// ---- add menu (inside the window: a floating menu would sit under the modal) ----
function closeAddMenu(): void { addMenu?.remove(); addMenu = null; removeEventListener('mousedown', outside, true); }
function outside(e: Event): void { if (addMenu && !addMenu.contains(e.target as Node)) closeAddMenu(); }
function openAddMenu(anchor: HTMLElement): void {
  if (addMenu) { closeAddMenu(); return; }
  const mk = (k: Cfg['kind'], label: string) => h('button', { type: 'button', role: 'menuitem', onClick: () => { closeAddMenu(); addConfig(k); } }, label);
  addMenu = h('div', { class: 'rce-menu material', role: 'menu', onKeydown: (e: KeyboardEvent) => {
    const bs = [...addMenu!.querySelectorAll('button')]; const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAddMenu(); anchor.focus(); }
  } }, mk('file', d('addFile')), mk('command', d('addCommand')));
  anchor.closest('.rce-side')!.append(addMenu); addEventListener('mousedown', outside, true); addMenu.querySelector('button')!.focus();
}

// ---- window ----
async function apply(v: string): Promise<boolean> {
  if (v === 'cancel') { if (!dirty()) return true; void discard(); return false; }
  submitted = true; for (const c of draft) syncEnv(c);
  const bad = draft.find((c) => Object.keys(errs(c)).length);
  if (bad) { sel = bad.id; renderList(); renderForm(); (formEl.querySelector('[aria-invalid=true]') as HTMLElement | null)?.focus(); return false; }
  handle?.setBusy(true);
  try { await saveConfigs(draft.map(clean)); } catch (e) { toast(d('saveFail', { err: errText(e) }), 'err'); handle?.setBusy(false); return false; }
  return true;
}
function show(again: boolean): void {
  listEl = h('div', { class: 'rce-list', role: 'listbox', tabindex: '0', 'data-enter-ignore': '', 'aria-label': d('list') });
  formEl = h('div', { class: 'rce-form' });
  const addB = h('button', { type: 'button', class: 'icon-btn sm', title: d('add'), 'aria-label': d('add'), 'aria-haspopup': 'menu', onClick: (e: Event) => openAddMenu(e.currentTarget as HTMLElement) }, icon('plus', 14));
  rmB = h('button', { type: 'button', class: 'icon-btn sm', title: d('remove'), 'aria-label': d('remove'), onClick: () => void remove() }, icon('minus', 14));
  dupB = h('button', { type: 'button', class: 'icon-btn sm', title: d('dup'), 'aria-label': d('dup'), onClick: duplicate }, icon('dup', 14));
  listEl.addEventListener('keydown', (e) => {
    const o = order(); const i = o.findIndex((c) => c.id === sel);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); select(o[Math.max(0, Math.min(o.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].id); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); select(o[e.key === 'Home' ? 0 : o.length - 1].id); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); void remove(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
  });
  const body = h('div', { class: 'rce' }, h('div', { class: 'rce-side' }, listEl, h('div', { class: 'rce-tools' }, addB, rmB, dupB)), formEl);
  const hd = openDialog<string>({ window: true, size: 'xl', title: d('title'), body, cancel: 'dismiss', className: 'rce-dlg' + (again ? ' rce-still' : ''), focus: listEl,
    buttons: [{ label: d('run'), value: 'run', role: 'plain', leading: true }, { label: t('common.cancel'), value: 'cancel', role: 'cancel' }, { label: d('ok'), value: 'ok', role: 'default' }],
    beforeClose: apply });
  handle = hd; renderList(); renderForm(); probe(); listEl.focus();
  // Escape and the close button must ask before dropping edits: take them over from the dialog
  hd.el.addEventListener('cancel', (e) => { e.preventDefault(); e.stopImmediatePropagation(); attemptCancel(); }, true);
  hd.el.querySelector('.dlg-x')?.addEventListener('click', (e) => { e.stopImmediatePropagation(); attemptCancel(); }, true);
  void hd.result.then((v) => {
    closeAddMenu(); if (handle === hd) handle = null; if (opener?.isConnected) opener.focus();
    if (v === 'run') { const c = getConfig(sel); if (c) { setActive(c.id); void run(c); } }
  });
}

/** Opens the window (once). `id` selects a configuration, the active one by default. */
export async function openConfigEditor(id?: string): Promise<void> {
  if (handle?.el.isConnected && handle.el.open) return;
  if (!styled) { styled = true; document.head.append(h('style', null, css)); }
  opener = document.activeElement as HTMLElement | null;
  await loadShared();
  draft = savedConfigs(); orig = stable(draft.map(clean)); envRows.clear(); touched.clear(); submitted = false; info = null;
  const want = id ?? activeId(); sel = want === CURRENT || draft.some((c) => c.id === want) ? want : CURRENT;
  show(false);
}
