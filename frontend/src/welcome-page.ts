import { h, icon, basename, dirname } from './util';
import { defineDict } from './i18n';
import { keyLabel } from './platform';
import { runCommand, commandKeys, commandLabel, isEnabled, onCommands } from './commands';
import { recentFiles, onRecent } from './recent';
import { state, on } from './state';
import { openDialog, type DialogHandle } from './dialog';
import { useCss } from './screen-css';
import css from './welcome.xcss';

const w = defineDict({
  sub: 'Write and run code in any language without installing toolchains.', start: 'Start', recent: 'Recent', none: 'No recent files.',
  langs: 'Languages', n_one: '{n} language installed', n_other: '{n} languages installed', manage: 'Manage Languages', title: 'Welcome',
}, {
  sub: "Écrivez et exécutez du code dans n'importe quel langage, sans installer de chaînes d'outils.", start: 'Démarrer', recent: 'Récents', none: 'Aucun fichier récent.',
  langs: 'Langages', n_one: '{n} langage installé', n_other: '{n} langages installés', manage: 'Gérer les langages', title: 'Bienvenue',
});
const START: [id: string, icon: string][] = [['file.newFile', 'newfile'], ['file.quickOpen', 'file'], ['file.importFolder', 'uploadfolder'], ['term.new', 'term'], ['run.editConfigs', 'configs']];
const stops = new WeakMap<HTMLElement, () => void>();

/** Fills `el` with the welcome page and keeps it up to date. `after` runs before an action (used when shown in a dialog). */
export function mountWelcome(el: HTMLElement, after?: (go: () => void) => void): void {
  stops.get(el)?.(); useCss('welcome', css);
  const act = (f: () => void) => (after ? after(f) : f());
  const btns = START.map(([id, ic]) => {
    const keys = h('span', { class: 'wc-keys' });
    const b = h('button', { type: 'button', class: 'wc-item', onClick: () => act(() => runCommand(id)) }, icon(ic, 16), h('span', { class: 'wc-name' }, ''), keys);
    const sync = () => { b.querySelector('.wc-name')!.textContent = commandLabel(id); keys.textContent = keyLabel(commandKeys(id)); b.toggleAttribute('disabled', !isEnabled(id)); };
    sync(); return { b, sync };
  });
  const recent = h('div', { class: 'wc-list' });
  const paintRecent = () => {
    const l = recentFiles().slice(0, 8);
    recent.replaceChildren(...(l.length ? l.map((p) => h('button', { type: 'button', class: 'wc-item', title: p, onClick: () => act(() => void import('./editor').then((m) => m.openFile(p))) },
      icon('file', 16), h('span', { class: 'wc-name' }, basename(p)), h('span', { class: 'wc-dir' }, dirname(p)))) : [h('div', { class: 'wc-none' }, w('none'))]));
  };
  const count = h('span', { class: 'wc-count' });
  const paintLangs = () => { const n = state.langs.filter((l) => l.installed).length; count.textContent = n ? w(n === 1 ? 'n_one' : 'n_other', { n }) : ''; };
  const page = h('div', { class: 'wc-in' },
    h('header', { class: 'wc-head' }, h('div', { class: 'wc-mark' }, icon('logo', 22)), h('div', null, h('h1', null, 'allLang Playground'), h('p', null, w('sub')))),
    h('div', { class: 'wc-cols' }, h('section', null, h('h2', null, w('start')), h('div', { class: 'wc-list' }, ...btns.map((x) => x.b))), h('section', null, h('h2', null, w('recent')), recent)),
    h('div', { class: 'wc-langs' }, h('span', { class: 'wc-lt' }, w('langs')), count, h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'btn sm', onClick: () => act(() => runCommand('view.langs')) }, w('manage'))));
  el.classList.add('wc'); el.replaceChildren(page); paintRecent(); paintLangs();
  const offs = [onRecent(paintRecent), on('langs', paintLangs), onCommands(() => btns.forEach((x) => x.sync()))];
  const stop = () => offs.forEach((f) => f()); stops.set(el, stop);
  // the 'langs' event fires with every live update: only the count line is touched, never the whole page
  if (after) { const o = on('langs', () => { if (!el.isConnected) { stop(); o(); } }); offs.push(o); }
}

/** Help > Welcome: the page in a window dialog (the editor area may hold open tabs). */
export function openWelcomeDialog(): void {
  const body = h('div', { class: 'wc wc-dlg' }); let d: DialogHandle<void>;
  d = openDialog<void>({ window: true, size: 'lg', title: w('title'), cancel: undefined, body, className: 'dlg-welcome' });
  mountWelcome(body, (go) => { d.close(); void d.result.then(go); });
}
