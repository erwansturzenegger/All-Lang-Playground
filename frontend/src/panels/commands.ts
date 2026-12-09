// Side panel and bottom panel commands (file.newFile/newFolder/import*/downloadWorkspace, go.reveal, term.*). Owner: panels.
import { bindCommands } from '../commands';
import { t } from '../i18n';
import { state } from '../state';
import type { MenuItem } from '../util';
import { activePath } from '../editor';
import { startCreate, importFiles, importFolder, downloadWorkspace, revealPath } from '../tree';
import { activeSession, clearActive, isCollapsed, killActive, newTerminal, renameActive, restartActive, setCollapsed, terminalItems } from './bottom';

interface PickItem<T> { label: string; detail?: string; description?: string; value: T; icon?: string; checked?: boolean }
type QuickPick = <T>(items: PickItem<T>[], opts: { placeholder: string; title?: string }) => Promise<T | null>;

/** Items of Terminal > New Terminal With (installed languages and versions, flat). */
export const terminalLangItems = (): MenuItem[] => terminalItems('');

async function newTerminalWith(): Promise<void> {
  const qp = ((await import('../palette')) as unknown as { quickPick?: QuickPick }).quickPick;
  if (!qp) { const m = await import('./termmenu'); void m.terminalHere(window.innerWidth / 2 - 90, 80, ''); return; }
  const langs = state.langs.filter((l) => l.id !== 'core' && (l.versions ? l.versions.some((v) => v.installed) : l.installed));
  const pick = await qp<string>([{ label: t('pn.termCore'), value: 'core', icon: 'term' }, ...langs.map((l) => ({ label: l.name, detail: l.defaultVersion, value: l.id }))], { placeholder: t('pn.pickLang'), title: t('c.term.newWith') });
  if (!pick) return;
  if (pick === 'core') { await newTerminal('core'); return; }
  const l = langs.find((x) => x.id === pick); const vs = (l?.versions ?? []).filter((v) => v.installed);
  if (!l || vs.length < 2) { await newTerminal(pick, '', vs[0]?.version); return; }
  const v = await qp<string>(vs.map((x) => ({ label: x.version, description: x.label && x.label !== x.version ? x.label : undefined, detail: x.isDefault ? t('pn.default') : undefined, value: x.version, checked: x.isDefault })),
    { placeholder: t('pn.pickVersion', { name: l.name }), title: l.name });
  if (v) await newTerminal(pick, '', v);
}

/** Shows the bottom panel (when hidden), runs `f`. */
const withPanel = (f: () => void) => { if (isCollapsed()) setCollapsed(false); f(); };

export function installPanelCommands(): void {
  bindCommands({
    'file.newFile': () => void startCreate(false), 'file.newFolder': () => void startCreate(true),
    'file.importFiles': importFiles, 'file.importFolder': importFolder, 'file.downloadWorkspace': downloadWorkspace,
    'go.reveal': { run: (arg?: unknown) => { const p = typeof arg === 'string' && arg ? arg : activePath(); if (p) revealPath(p); }, enabled: () => !!activePath() },
    'term.new': () => void newTerminal(), 'term.newWith': () => void newTerminalWith(),
    'term.toggle': { run: () => { if (isCollapsed()) setCollapsed(false); else setCollapsed(true); }, label: () => t(isCollapsed() ? 'c.term.toggle' : 'pn.hide') },
    'term.clear': { run: () => withPanel(clearActive), enabled: () => !!activeSession() },
    'term.kill': { run: killActive, enabled: () => activeSession()?.state === 'running' },
    'term.restart': { run: restartActive, enabled: () => !!activeSession() },
    'term.rename': { run: renameActive, enabled: () => !!activeSession() },
  });
}
