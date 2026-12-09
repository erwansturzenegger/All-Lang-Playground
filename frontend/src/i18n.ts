// Minimal typed i18n: English is the source of truth, French must define the same keys (checked by tsc).
const en = {
  'common.ok': 'OK', 'common.cancel': 'Cancel', 'common.close': 'Close', 'common.delete': 'Delete', 'common.ignore': 'Ignore',
  'common.refresh': 'Refresh', 'common.noResults': 'No results',
  'unit.b': 'B', 'unit.kb': 'KB', 'unit.mb': 'MB', 'unit.gb': 'GB',
  'panel.explorer': 'Explorer', 'panel.search': 'Search', 'panel.langs': 'Languages', 'panel.procs': 'Processes', 'panel.ports': 'Ports',
  'aria.sidebar': 'Side panel', 'aria.activities': 'Activities', 'aria.files': 'Files',
  'sash.side': 'Resize side panel', 'sash.bottom': 'Resize bottom panel',
  'act.theme': 'Light/dark theme', 'act.themeAria': 'Change theme', 'act.licenses': 'Third-party licenses', 'act.logout': 'Sign out',
  'act.language': 'Language: switch to {name}',
  'key.ctrlEnter': 'Ctrl+Enter',
  'cmd.run': 'Run file', 'cmd.stop': 'Stop execution', 'cmd.restart': 'Restart', 'cmd.save': 'Save', 'cmd.saveAll': 'Save all',
  'cmd.autosave': 'Toggle autosave', 'cmd.closeTab': 'Close tab', 'cmd.openFile': 'Open file…', 'cmd.grep': 'Search in files',
  'cmd.newFile': 'New file', 'cmd.importFolder': 'Import folder…', 'cmd.refreshTree': 'Refresh explorer', 'cmd.newTerm': 'New terminal (core)',
  'cmd.toggleBottom': 'Show/hide bottom panel', 'cmd.toggleSide': 'Show/hide side panel', 'cmd.showPanel': 'Show: {name}',
  'cmd.preview': 'Open preview', 'cmd.nextTab': 'Next tab', 'cmd.prevTab': 'Previous tab', 'cmd.language': 'Language: {name}',
  'palette.placeholder': 'Command…', 'palette.fileAria': 'Open file', 'palette.cmdAria': 'Command palette',
  'toast.autosaveOn': 'Autosave enabled', 'toast.autosaveOff': 'Autosave disabled',
  'toast.deleted': 'Deleted', 'toast.examplesCreated': 'Examples created in examples/', 'toast.limitSaved': 'Memory limit saved',
  'toast.noLang': 'No language detected for this file', 'toast.notInstalled': '{name} is not installed',
  'toast.installed': '{id} installed', 'toast.installFailed': 'Installation of {id} failed',
  'editor.empty': 'Open a file from the explorer',
  'editor.hint': 'Ctrl+P open · F1 commands · Ctrl+Enter run · Ctrl+` terminal · Alt+PageDown next tab',
  'err.network': 'Network unavailable', 'err.401': 'Not signed in', 'err.403': 'Permission denied', 'err.404': 'Not found',
  'err.413': 'File too large', 'err.500': 'Server error', 'err.50x': 'Server unavailable',
  'err.tooBig': 'File too large (> 5 MB)', 'err.openFailed': 'Cannot open: {err}', 'err.binary': 'Binary file: not opened',
  'err.saveFailed': 'Failed to save {name}: {err}', 'err.readDir': 'Cannot read "{dir}": {err}',
  'confirm.unsaved': '{name} has unsaved changes. Close without saving?',
  'confirm.deleteFile': 'Delete file "{name}"?', 'confirm.deleteFolder': 'Delete folder "{name}"?',
  'confirm.skipIgnored': '{n} file(s) in {names}. Ignore them? (Cancel = upload anyway)',
  'confirm.killSession': 'This session is still running. Kill and close it?',
  'confirm.installNow': '{name} is not installed. Install it now?',
  'confirm.uninstall': 'Uninstall {name}? The Docker image will be removed.',
  'preview.title': 'Preview', 'preview.url': 'URL', 'preview.reload': 'Reload', 'preview.newTab': 'Open in a new tab',
  'tab.closeOthers': 'Close others', 'tab.closeAll': 'Close all',
  'tree.newFileName': 'New file name', 'tree.newFolderName': 'New folder name', 'tree.rename': 'Rename',
  'tip.newFile': 'New file', 'tip.newFolder': 'New folder', 'tip.importFiles': 'Import files', 'tip.importFolder': 'Import folder',
  'menu.newFile': 'New file…', 'menu.newFolder': 'New folder…', 'menu.importFiles': 'Import files…', 'menu.importFolder': 'Import folder…',
  'menu.rename': 'Rename', 'menu.download': 'Download', 'menu.copyPath': 'Copy path', 'menu.terminalHere': 'Terminal here',
  'menu.open': 'Open', 'menu.format': 'Format', 'menu.formatAll': 'Format files', 'menu.cut': 'Cut', 'menu.copy': 'Copy', 'menu.paste': 'Paste',
  'menu.pasteN_one': 'Paste {n} item', 'menu.pasteN_other': 'Paste {n} items', 'menu.duplicate': 'Duplicate',
  'menu.downloadN_one': 'Download {n} item', 'menu.downloadN_other': 'Download {n} items (.tar.gz)', 'menu.downloadAll': 'Download workspace (.tar.gz)',
  'menu.copyPaths': 'Copy paths', 'menu.deleteN_one': 'Delete {n} item', 'menu.deleteN_other': 'Delete {n} items',
  'menu.collapseAll': 'Collapse all', 'menu.autoRefresh': 'Refresh automatically', 'key.del': 'Del', 'tree.copySuffix': 'copy',
  'confirm.deleteMany_one': 'Delete {n} item?', 'confirm.deleteMany_other': 'Delete {n} items?',
  'toast.deletedMany_one': '{n} item deleted', 'toast.deletedMany_other': '{n} items deleted', 'toast.copied': 'Copied to the clipboard',
  'toast.cut_one': '{n} item cut', 'toast.cut_other': '{n} items cut', 'toast.copiedItems_one': '{n} item copied', 'toast.copiedItems_other': '{n} items copied',
  'toast.autoRefreshOn': 'Explorer refreshes automatically', 'toast.autoRefreshOff': 'Automatic refresh disabled',
  'toast.changedOnDisk': '{name} changed on disk, but has unsaved edits here: saving will overwrite the other version.',
  'err.clipboard': 'Clipboard unavailable', 'err.409': 'Destination already exists',
  'fmt.running': 'Formatting…', 'fmt.failed': 'Formatting failed: {err}', 'fmt.langFailed': 'Formatter ({lang}): {err}',
  'fmt.done_one': '{n} file formatted', 'fmt.done_other': '{n} files formatted', 'fmt.nothing': 'Nothing to format',
  'fmt.unsupported': 'No formatter for {exts} (install a language that provides one)', 'cmd.format': 'Format document',
  'upload.sending': 'Uploading {n} file(s)…', 'upload.progress': 'Uploading… {sent}/{total}', 'upload.done': '{n} file(s) uploaded',
  'welcome.empty': 'Empty workspace.', 'welcome.offer': 'Create examples (JS, Python, Java, Go, Rust, C)?', 'welcome.create': 'Create examples',
  'example.greeting': 'Hello', 'example.world': 'world', 'example.bang': '!',
  'lang.text': 'Text', 'lang.notInstalled': 'not installed', 'lang.installed': 'installed', 'lang.active': 'active', 'lang.building': 'building…',
  'lang.install': 'Install', 'lang.uninstall': 'Uninstall', 'lang.uninstalling': 'Uninstall', 'lang.start': 'Start', 'lang.stop': 'Stop',
  'lang.starting': 'Start', 'lang.stopping': 'Stop', 'lang.limit': 'Limit', 'lang.memMax': 'Max mem.', 'lang.memLimit': 'Memory limit (MB)',
  'lang.image': 'Image', 'lang.stopped': 'stopped', 'lang.buildLogs': 'Build logs', 'lang.buildRunning': 'Build in progress…',
  'search.searching': 'Searching…', 'search.placeholder': 'Search…', 'search.names': 'Names', 'search.content': 'Content',
  'procs.session': 'session', 'procs.filter': 'Filter…', 'procs.filterAria': 'Filter processes', 'procs.command': 'Command', 'procs.langSession': 'Lang · session',
  'ports.open': 'Open', 'ports.preview': 'Preview', 'ports.none': 'No listening ports', 'ports.placeholder': 'Port (e.g. 8080)',
  'ports.manual': 'Manual port', 'ports.invalid': 'Invalid port',
  'run.lang': 'Language', 'run.langEditable': 'Language (editable)', 'run.langNotInstalled': 'Language not installed', 'run.command': 'Command',
  'run.memTitle': 'Memory limit (MB, optional)', 'run.run': 'Run', 'run.runTitle': 'Run (Ctrl+Enter)', 'run.stop': 'Stop',
  'sess.running': 'running', 'sess.exited': 'finished (code {code})', 'sess.killed': 'killed', 'sess.oom': 'OOM: out of memory', 'sess.error': 'error',
  'sess.none': 'No session', 'sess.peak': 'peak', 'sess.wsDown': 'WS disconnected', 'sess.kill': 'Kill', 'sess.restart': 'Restart',
  'sess.close': 'Close session', 'sess.killClose': 'Kill and close', 'sess.shell': 'shell',
  'term.new': 'New terminal (choose language)', 'term.label': 'Terminal', 'bottom.collapse': 'Collapse (Ctrl+`)',
  'sb.memTitle': 'Container memory', 'sb.sessions_one': '{n} session', 'sb.sessions_other': '{n} sessions',
  'sb.tabs_one': '{n} tab', 'sb.tabs_other': '{n} tabs', 'sb.pos': 'Ln {line}, Col {col}', 'sb.sel': '({n} sel.)',
  'sb.live': 'live', 'sb.connecting': 'connecting…', 'sb.offline': 'offline',
  'panel.plugins': 'Extensions', 'cmd.projectVersion': 'Change version for this project',
  'run.version': 'Version', 'run.verTitle': 'Language version (release line)', 'run.useProject': 'Use for this project',
  'run.useProjectTitle': 'Save this version in .alllang.json for this project', 'run.projSaved': 'Version saved for this project',
  'run.src.request': 'selected', 'run.src.default': 'default', 'run.src.alllang.json': 'project', 'run.noVersions': 'No version available',
  'run.verMissing': '{name} is not installed.', 'run.installVersion': 'Install {name}', 'tab.rename': 'Double-click to rename', 'sb.verTitle': 'Language version (click to change)',
  'panel.debug': 'Run and debug', 'run.debug': 'Debug', 'run.noDebugger': 'No debugger for {name}', 'run.debugTitle': 'Debug (F5)', 'cmd.debug': 'Start debugging', 'cmd.toggleBp': 'Toggle breakpoint',
  'cmd.stopDebug': 'Stop debugging', 'dbg.bp': 'Breakpoint', 'dbg.bpCond': 'Breakpoint, when {cond}', 'dbg.bpHit': 'Breakpoint, hit count {n}', 'dbg.bpLog': 'Logpoint: {msg}',
  // ---- menu bar (titles) and commands (labels: title-style capitalization, ellipsis when more input follows) ----
  'm.app': 'allLang', 'm.file': 'File', 'm.edit': 'Edit', 'm.selection': 'Selection', 'm.view': 'View', 'm.go': 'Go', 'm.run': 'Run',
  'm.terminal': 'Terminal', 'm.window': 'Window', 'm.help': 'Help', 'm.openRecent': 'Open Recent', 'm.clearRecent': 'Clear Menu',
  'm.openView': 'Open View', 'm.appearance': 'Appearance', 'm.configurations': 'Run Configuration', 'm.newTerminalWith': 'New Terminal With',
  'm.noRecent': 'No Recent Files', 'm.noTabs': 'No Open Tabs', 'm.menubar': 'Menu bar',
  'c.app.about': 'About allLang Playground', 'c.app.settings': 'Settings…', 'c.app.shortcuts': 'Keyboard Shortcuts', 'c.app.signOut': 'Sign Out',
  'c.file.newFile': 'New File…', 'c.file.newFolder': 'New Folder…', 'c.file.quickOpen': 'Open File…', 'c.file.importFiles': 'Import Files…',
  'c.file.importFolder': 'Import Folder…', 'c.file.downloadWorkspace': 'Download Workspace', 'c.file.save': 'Save', 'c.file.saveAll': 'Save All',
  'c.file.autoSave': 'Auto Save', 'c.file.revert': 'Revert File', 'c.file.closeTab': 'Close Tab', 'c.file.closeOthers': 'Close Other Tabs', 'c.file.closeAll': 'Close All Tabs',
  'c.edit.undo': 'Undo', 'c.edit.redo': 'Redo', 'c.edit.cut': 'Cut', 'c.edit.copy': 'Copy', 'c.edit.paste': 'Paste', 'c.edit.selectAll': 'Select All',
  'c.edit.find': 'Find', 'c.edit.replace': 'Replace', 'c.edit.findInFiles': 'Find in Files', 'c.edit.lineComment': 'Toggle Line Comment',
  'c.edit.blockComment': 'Toggle Block Comment', 'c.edit.format': 'Format Document',
  'c.sel.expand': 'Expand Selection', 'c.sel.line': 'Select Line', 'c.sel.nextOccurrence': 'Add Next Occurrence', 'c.sel.allOccurrences': 'Select All Occurrences',
  'c.sel.copyLineUp': 'Copy Line Up', 'c.sel.copyLineDown': 'Copy Line Down', 'c.sel.moveLineUp': 'Move Line Up', 'c.sel.moveLineDown': 'Move Line Down',
  'c.view.palette': 'Command Palette…', 'c.view.explorer': 'Explorer', 'c.view.search': 'Search', 'c.view.debug': 'Run and Debug', 'c.view.langs': 'Languages',
  'c.view.plugins': 'Extensions', 'c.view.procs': 'Processes', 'c.view.ports': 'Ports', 'c.view.sidebar': 'Show Sidebar', 'c.view.panel': 'Show Panel',
  'c.view.statusBar': 'Show Status Bar', 'c.view.sidebarHide': 'Hide Sidebar', 'c.view.panelHide': 'Hide Panel', 'c.view.statusBarHide': 'Hide Status Bar', 'c.view.fullScreenExit': 'Exit Full Screen', 'c.view.wordWrap': 'Word Wrap', 'c.view.zoomIn': 'Zoom In', 'c.view.zoomOut': 'Zoom Out', 'c.view.zoomReset': 'Actual Size',
  'c.view.themeSystem': 'Match System', 'c.view.themeLight': 'Light', 'c.view.themeDark': 'Dark', 'c.view.fullScreen': 'Enter Full Screen',
  'c.go.line': 'Go to Line…', 'c.go.bracket': 'Go to Bracket', 'c.go.nextTab': 'Next Tab', 'c.go.prevTab': 'Previous Tab', 'c.go.reveal': 'Reveal in Explorer',
  'c.run.run': 'Run', 'c.run.runFile': 'Run Current File', 'c.run.stop': 'Stop', 'c.run.restart': 'Restart', 'c.run.editConfigs': 'Edit Configurations…',
  'c.run.pickConfig': 'Select Run Configuration…', 'c.run.saveConfig': 'Save as Run Configuration…', 'c.run.projectVersion': 'Language Version for Project…',
  'c.run.fileLanguage': 'Language for This File…',
  'c.debug.start': 'Start Debugging', 'c.debug.continue': 'Continue', 'c.debug.stepOver': 'Step Over', 'c.debug.stepInto': 'Step Into', 'c.debug.stepOut': 'Step Out',
  'c.debug.toggleBreakpoint': 'Toggle Breakpoint',
  'c.term.new': 'New Terminal', 'c.term.newWith': 'New Terminal With Language…', 'c.term.toggle': 'Show Terminal', 'c.term.clear': 'Clear Terminal',
  'c.term.kill': 'Kill Session', 'c.term.restart': 'Restart Session', 'c.term.rename': 'Rename Session…',
  'c.help.welcome': 'Welcome', 'c.help.docs': 'Documentation', 'c.help.issue': 'Report an Issue', 'c.help.licenses': 'Third-Party Licenses',
  'cat.app': 'Application', 'cat.file': 'File', 'cat.edit': 'Edit', 'cat.selection': 'Selection', 'cat.view': 'View', 'cat.go': 'Go', 'cat.run': 'Run',
  'cat.debug': 'Debug', 'cat.terminal': 'Terminal', 'cat.help': 'Help',
  'tb.search': 'Search files and commands', 'tb.more': 'More', 'qp.files': 'Search files by name', 'qp.cmds': 'Type a command', 'qp.goLine': 'Go to line {n}', 'qp.lineHint': 'Type a line number', 'qp.noEditor': 'Open a file to go to a line',
  'pn.workspace': 'Workspace', 'pn.more': 'More Actions', 'pn.emptyTitle': 'This workspace is empty', 'pn.emptyHint': 'Create a file or import a folder to get started.',
  'pn.examples': 'Create example files', 'pn.exists': '"{name}" already exists in this folder.', 'pn.nameEmpty': 'Enter a name.',
  'pn.maximize': 'Maximize Panel', 'pn.restore': 'Restore Panel Size', 'pn.hide': 'Hide Panel', 'pn.noTerm': 'No terminal open', 'pn.noTermHint': 'Open a terminal to run commands in your workspace.',
  'pn.pickLang': 'Choose a language', 'pn.pickVersion': 'Choose a version of {name}', 'pn.termCore': 'Shell (core)', 'pn.default': 'default', 'pn.notInstalled': 'not installed', 'pn.detected': 'detected here',
  'pn.langVersion': '{name} {version}', 'pn.sessions': 'Terminal sessions', 'pn.newTermWith': 'New terminal with a language', 'pn.noLangs': 'No language installed', 'pn.openFirst': 'Open a file first.',
  'rc.currentFile': 'Current File', 'rc.workspace': 'Workspace', 'rc.browser': 'This Browser', 'rc.config': 'Run configuration', 'rc.pickTitle': 'Select a run configuration',
  'rc.run': 'Run', 'rc.debug': 'Debug', 'rc.stop': 'Stop', 'rc.running': 'Running', 'rc.succeeded': 'Finished successfully', 'rc.failed': 'Failed', 'rc.exit': 'exit {n}',
  'rc.debugging': 'Debugging', 'rc.paused': 'Paused at a breakpoint', 'rc.noFile': 'Open a file to run it', 'rc.noPath': 'The run configuration "{name}" has no file',
  'rc.noCommand': 'The run configuration "{name}" has no command', 'rc.noDebug': 'This run configuration cannot be debugged', 'rc.runTip': 'Run "{name}"', 'rc.debugTip': 'Debug "{name}"',
  'rc.sharedOff': 'Workspace configurations are unavailable', 'rc.saveTitle': 'Save as Run Configuration', 'rc.saveName': 'Name of the new run configuration', 'rc.save': 'Save',
  'rc.nameTaken': 'A run configuration with this name already exists', 'rc.nameEmpty': 'Enter a name', 'rc.saved': 'Run configuration "{name}" saved',
  'rc.autoLang': 'Detect Automatically', 'rc.pickLang': 'Language for this file', 'rc.pickVersion': 'Version of {name}', 'rc.defaultVersion': 'Default', 'rc.langSet': 'Language set to {name}',
  'rc.noActiveFile': 'Open a file first',
  'sb.wsOn': 'Connected', 'sb.wsWait': 'Connecting…', 'sb.wsOff': 'Offline', 'sb.spaces': 'Spaces: {n}', 'sb.indentTitle': 'Select indentation', 'sb.encTitle': 'File encoding', 'sb.eolTitle': 'Line endings', 'sb.notif': 'Notifications', 'sb.notifNew': 'Notifications (new errors)', 'tab.list': 'All open tabs', 'tab.breadcrumb': 'File path',
} as const;
export type Key = keyof typeof en;
export type Lang = 'en' | 'fr';
export const LANGS: Record<Lang, string> = { en: 'English', fr: 'Français' };

type Vars = Record<string, string | number>;
type PluralBase = Key extends infer K ? K extends `${infer B}_one` ? B : never : never;
function detect(): Lang {
  try { const s = localStorage.getItem('pg.lang'); if (s === 'en' || s === 'fr') return s; } catch { /* storage unavailable */ }
  const m = /(?:^|;\s*)pg_lang=(en|fr)\b/.exec(document.cookie); if (m) return m[1] as Lang;
  return navigator.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}
export const lang: Lang = detect();
document.documentElement.lang = lang;
// Only the active language is downloaded (top-level await: every importer sees the right dictionary).
const dict: Record<Key, string> = lang === 'fr' ? (await import('./i18n-fr')).fr : en;
export const fill = (s: string, v?: Vars) => v ? s.replace(/\{(\w+)\}/g, (m, k: string) => k in v ? String(v[k]) : m) : s;
/** Translate a key, interpolating `{name}` placeholders. */
export const t = (key: Key, vars?: Vars): string => fill(dict[key] ?? en[key], vars);
/** Plural form: looks up `<base>_one` / `<base>_other`; `{n}` is filled automatically. */
export const tn = (base: PluralBase, n: number, vars?: Vars): string =>
  fill(dict[`${base}_${new Intl.PluralRules(lang).select(n) === 'one' ? 'one' : 'other'}` as Key], { n, ...vars });
/** Persist the language (localStorage + cookie shared with the login page) and reload to re-render everything. */
/**
 * Dictionary for a lazily loaded feature: English and French side by side in the feature's own chunk,
 * so a screen loaded on demand carries its strings with it. Returns a typed translate function.
 */
export function defineDict<K extends string>(en: Record<K, string>, fr: Record<K, string>): (key: K, vars?: Vars) => string {
  const d = lang === 'fr' ? fr : en; return (key, vars) => fill(d[key] ?? en[key], vars);
}
export function setLang(l: Lang): void {
  try { localStorage.setItem('pg.lang', l); } catch { /* ignore */ }
  document.cookie = `pg_lang=${l}; path=/; max-age=31536000; samesite=lax`;
  location.reload();
}
