import { openDialog } from '../dialog';
import { h, icon } from '../util';
import { defineDict } from '../i18n';
import { runCommand } from '../commands';
import { useCss } from '../screen-css';
import { t } from '../i18n';
import css from './about.xcss';

const ax = defineDict({ core: 'Core version {v}', purpose: 'A complete IDE in a browser tab: editor, terminals, run and debug, and languages as installable plugins.', docs: 'Documentation', lic: 'Third-Party Licenses' },
  { core: 'Version du core {v}', purpose: 'Un IDE complet dans un onglet : éditeur, terminaux, exécution et débogage, et des langages installables comme plugins.', docs: 'Documentation', lic: 'Licences tierces' });

export function openAbout(): void {
  useCss('about', css);
  const ver = h('div', { class: 'ab-ver' });
  const link = (label: string, cmd: string) => h('button', { type: 'button', class: 'ab-link', onClick: () => runCommand(cmd) }, label);
  const d = openDialog<void>({ size: 'sm', cancel: undefined, className: 'dlg-about', buttons: [{ label: t('common.ok'), value: undefined, role: 'default' }],
    body: h('div', { class: 'ab' }, h('div', { class: 'ab-mark' }, icon('logo', 28)), h('h2', null, 'allLang Playground'), ver, h('p', { class: 'ab-purpose' }, ax('purpose')),
      h('div', { class: 'ab-links' }, link(ax('docs'), 'help.docs'), link(ax('lic'), 'help.licenses'))) });
  d.el.setAttribute('aria-label', 'allLang Playground');
  void import('../api-x').then(({ px }) => px.plugins()).then((r) => { if (r.coreVersion) ver.textContent = ax('core', { v: r.coreVersion }); }).catch(() => undefined);
}
