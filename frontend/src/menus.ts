// Menu bar content, built from the command registry. Item lists are rebuilt on every open (labels and states are dynamic).
import { t } from './i18n';
import { hasAppMenu } from './platform';
import { basename, SEP, type MenuItem } from './util';
import { recentFiles, clearRecent } from './recent';
import { openFile, tabs, active, activateTab } from './editor';
import { configMenuItems } from './run/run';
import { terminalLangItems } from './panels/commands';

export interface MenuDef { id: string; title: () => string; items: () => MenuItem[] }
/** Item bound to a command: label, shortcut, enabled and checked state are resolved by the menu engine. */
const c = (id: string): MenuItem => ({ id, label: '', run: () => undefined });
const sub = (label: string, items: MenuItem[]): MenuItem => ({ label, run: () => undefined, sub: items });
const S = SEP;

const recent = (): MenuItem[] => {
  const l = recentFiles();
  if (!l.length) return [{ label: t('m.noRecent'), run: () => undefined, disabled: true }];
  return [...l.map((p): MenuItem => ({ label: basename(p), run: () => void openFile(p) })), S, { label: t('m.clearRecent'), run: clearRecent }];
};
const windowTabs = (): MenuItem[] => tabs.length
  ? tabs.map((tb): MenuItem => ({ label: tb.title, checked: tb === active, run: () => activateTab(tb.id) }))
  : [{ label: t('m.noTabs'), run: () => undefined, disabled: true }];

const appMenu: MenuDef = { id: 'app', title: () => t('m.app'), items: () => [c('app.about'), S, c('app.settings'), c('app.shortcuts'), S, c('app.signOut')] };
const fileMenu: MenuDef = { id: 'file', title: () => t('m.file'), items: () => [
  c('file.newFile'), c('file.newFolder'), S, c('file.quickOpen'), sub(t('m.openRecent'), recent()), S,
  c('file.importFiles'), c('file.importFolder'), c('file.downloadWorkspace'), S,
  c('file.save'), c('file.saveAll'), c('file.autoSave'), c('file.revert'), S,
  c('file.closeTab'), c('file.closeOthers'), c('file.closeAll'),
  ...(hasAppMenu ? [] : [S, c('app.settings'), S, c('app.signOut')]),
] };
const editMenu: MenuDef = { id: 'edit', title: () => t('m.edit'), items: () => [
  c('edit.undo'), c('edit.redo'), S, c('edit.cut'), c('edit.copy'), c('edit.paste'), c('edit.selectAll'), S,
  c('edit.find'), c('edit.replace'), c('edit.findInFiles'), S, c('edit.lineComment'), c('edit.blockComment'), c('edit.format'),
] };
const selMenu: MenuDef = { id: 'selection', title: () => t('m.selection'), items: () => [
  c('sel.expand'), c('sel.line'), S, c('sel.nextOccurrence'), c('sel.allOccurrences'), S,
  c('sel.copyLineUp'), c('sel.copyLineDown'), c('sel.moveLineUp'), c('sel.moveLineDown'),
] };
const viewMenu: MenuDef = { id: 'view', title: () => t('m.view'), items: () => [
  c('view.palette'),
  sub(t('m.openView'), ['explorer', 'search', 'debug', 'langs', 'plugins', 'procs', 'ports'].map((v) => c('view.' + v))), S,
  c('view.sidebar'), c('view.panel'), c('view.statusBar'), S,
  c('view.wordWrap'), c('view.zoomIn'), c('view.zoomOut'), c('view.zoomReset'), S,
  sub(t('m.appearance'), [c('view.themeSystem'), c('view.themeLight'), c('view.themeDark')]), S,
  c('view.fullScreen'),
] };
const goMenu: MenuDef = { id: 'go', title: () => t('m.go'), items: () => [
  c('file.quickOpen'), c('go.line'), c('go.bracket'), S, c('go.nextTab'), c('go.prevTab'), S, c('go.reveal'),
] };
const runMenu: MenuDef = { id: 'run', title: () => t('m.run'), items: () => [
  c('run.run'), c('run.runFile'), c('debug.start'), c('run.stop'), c('run.restart'), S,
  sub(t('m.configurations'), configMenuItems()), c('run.editConfigs'), c('run.saveConfig'), S,
  c('debug.continue'), c('debug.stepOver'), c('debug.stepInto'), c('debug.stepOut'), c('debug.toggleBreakpoint'), S,
  c('run.fileLanguage'), c('run.projectVersion'),
] };
const termMenu: MenuDef = { id: 'terminal', title: () => t('m.terminal'), items: () => [
  c('term.new'), sub(t('m.newTerminalWith'), terminalLangItems()), S,
  c('term.toggle'), c('term.clear'), c('term.rename'), c('term.restart'), c('term.kill'),
] };
const winMenu: MenuDef = { id: 'window', title: () => t('m.window'), items: () => [
  c('go.nextTab'), c('go.prevTab'), S, c('file.closeTab'), c('file.closeOthers'), S, ...windowTabs(),
] };
const helpMenu: MenuDef = { id: 'help', title: () => t('m.help'), items: () => [
  c('help.welcome'), c('app.shortcuts'), c('help.docs'), c('help.issue'), c('help.licenses'),
  ...(hasAppMenu ? [] : [S, c('app.about')]),
] };

/** Menus in HIG order; macOS adds the application menu first, other systems have none. */
export const menuDefs = (): MenuDef[] => [...(hasAppMenu ? [appMenu] : []), fileMenu, editMenu, selMenu, viewMenu, goMenu, runMenu, termMenu, winMenu, helpMenu];
