// Title bar: app mark, menu bar, command center, run capsule slot (filled by the run area).
import { h, icon } from './util';
import { t } from './i18n';
import { keyLabel } from './platform';
import { bindCommands, commandKeys, onCommands, runCommand } from './commands';
import { mountMenubar } from './menubar';

export function mountTitlebar(el: HTMLElement): void {
  bindCommands({
    'view.palette': () => void import('./palette').then((m) => m.commandPalette()),
    'file.quickOpen': () => void import('./palette').then((m) => m.quickOpen()),
  });
  const bar = mountMenubar() as HTMLElement & { fit?: (w: number) => void };
  const hint = h('kbd', { class: 'tb-hint' }); const syncHint = () => { hint.textContent = keyLabel(commandKeys('file.quickOpen')); };
  syncHint(); onCommands(syncHint);
  const center = h('button', { type: 'button', class: 'tb-center', title: t('tb.search'), onClick: () => runCommand('file.quickOpen') },
    icon('search', 14), h('span', { class: 'tb-center-l' }, t('tb.search')), hint);
  el.append(h('div', { class: 'tb-left' }, h('div', { class: 'tb-mark', 'aria-hidden': 'true' }, icon('logo', 14)), bar), h('div', { class: 'tb-mid' }, center), h('div', { class: 'run-capsule-slot' }));
  new ResizeObserver(() => bar.fit?.(el.clientWidth - (el.querySelector<HTMLElement>('.run-capsule-slot')?.offsetWidth ?? 0))).observe(el);
}
