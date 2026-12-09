// Command registry: one table of every command (id, label, category, default shortcut), implementations bound
// by the module that owns them, and the global shortcut dispatcher. Menus, the command palette and the
// Keyboard Shortcuts settings page all read from here, so a command shows the same name and shortcut everywhere.
import { t, type Key } from './i18n';
import { eventChord, normChord, isMac, type Chord } from './platform';
import { store } from './util';

export type Category = 'app' | 'file' | 'edit' | 'selection' | 'view' | 'go' | 'run' | 'debug' | 'terminal' | 'help';
export interface CommandDef {
  id: string; label: Key; cat: Category;
  /** default shortcut (Mod = ⌘ on macOS, Ctrl elsewhere) */
  keys?: Chord; mac?: Chord;
  /** extra shortcuts that trigger the command but are not displayed */
  alt?: Chord[];
  /** shortcut shown and used instead of `keys` while the browser lets the page capture reserved keys (Keyboard Lock in full screen) */
  locked?: Chord;
  /** handled by the focused widget (editor, terminal, input): shown in menus but never intercepted globally */
  native?: boolean;
}
export interface CommandImpl {
  run: (arg?: unknown) => unknown;
  enabled?: () => boolean;
  checked?: () => boolean;
  /** dynamic label (e.g. "Hide Sidebar" / "Show Sidebar") */
  label?: () => string;
}

const D = (id: string, cat: Category, keys?: Chord, extra?: Partial<CommandDef>): CommandDef => ({ id, cat, label: ('c.' + id) as Key, keys, ...extra });
export const COMMANDS: CommandDef[] = [
  // app
  D('app.about', 'app'), D('app.settings', 'app', 'Mod+Comma'), D('app.shortcuts', 'app'), D('app.signOut', 'app'),
  // file
  D('file.newFile', 'file', 'Alt+N', { locked: 'Mod+N' }), D('file.newFolder', 'file'), D('file.quickOpen', 'file', 'Mod+P', { alt: ['Mod+E'] }),
  D('file.importFiles', 'file'), D('file.importFolder', 'file'), D('file.downloadWorkspace', 'file'),
  D('file.save', 'file', 'Mod+S'), D('file.saveAll', 'file', 'Mod+Shift+S', { mac: 'Alt+Mod+S' }), D('file.autoSave', 'file'), D('file.revert', 'file'),
  D('file.closeTab', 'file', 'Alt+W', { locked: 'Mod+W' }), D('file.closeOthers', 'file'), D('file.closeAll', 'file', 'Alt+Shift+W'),
  // edit (most are native: the focused editor, terminal or field handles the key itself)
  D('edit.undo', 'edit', 'Mod+Z', { native: true }), D('edit.redo', 'edit', 'Mod+Y', { mac: 'Shift+Mod+Z', native: true }),
  D('edit.cut', 'edit', 'Mod+X', { native: true }), D('edit.copy', 'edit', 'Mod+C', { native: true }), D('edit.paste', 'edit', 'Mod+V', { native: true }),
  D('edit.selectAll', 'edit', 'Mod+A', { native: true }),
  D('edit.find', 'edit', 'Mod+F', { native: true }), D('edit.replace', 'edit', 'Mod+H', { mac: 'Alt+Mod+F', native: true }),
  D('edit.findInFiles', 'edit', 'Mod+Shift+F'),
  D('edit.lineComment', 'edit', 'Mod+Slash', { native: true }), D('edit.blockComment', 'edit', 'Alt+Shift+A', { native: true }),
  D('edit.format', 'edit', 'Alt+Shift+F'),
  // selection
  D('sel.expand', 'selection', 'Mod+I', { native: true }), D('sel.line', 'selection', 'Alt+L', { native: true }),
  D('sel.nextOccurrence', 'selection', 'Mod+D', { native: true }), D('sel.allOccurrences', 'selection', 'Mod+Shift+L', { native: true }),
  D('sel.copyLineUp', 'selection', 'Alt+Shift+ArrowUp', { native: true }), D('sel.copyLineDown', 'selection', 'Alt+Shift+ArrowDown', { native: true }),
  D('sel.moveLineUp', 'selection', 'Alt+ArrowUp', { native: true }), D('sel.moveLineDown', 'selection', 'Alt+ArrowDown', { native: true }),
  // view
  D('view.palette', 'view', 'Mod+Shift+P', { alt: ['F1'] }),
  D('view.explorer', 'view', 'Mod+Shift+E'), D('view.search', 'view'), D('view.debug', 'view', 'Mod+Shift+D'), D('view.langs', 'view'),
  D('view.plugins', 'view', 'Mod+Shift+X'), D('view.procs', 'view'), D('view.ports', 'view'),
  D('view.sidebar', 'view', 'Mod+B'), D('view.panel', 'view', 'Mod+J'), D('view.statusBar', 'view'),
  D('view.wordWrap', 'view', 'Alt+Z'), D('view.zoomIn', 'view', 'Mod+Equal', { native: true }), D('view.zoomOut', 'view', 'Mod+Minus', { native: true }),
  D('view.zoomReset', 'view', 'Mod+0', { native: true }),
  D('view.themeSystem', 'view'), D('view.themeLight', 'view'), D('view.themeDark', 'view'),
  D('view.fullScreen', 'view', undefined, { mac: 'Ctrl+Mod+F' }),
  // go
  D('go.line', 'go', 'Ctrl+G'), D('go.bracket', 'go', 'Mod+Shift+Backslash', { native: true }),
  D('go.nextTab', 'go', 'Alt+PageDown', { alt: ['Ctrl+Tab'] }), D('go.prevTab', 'go', 'Alt+PageUp', { alt: ['Ctrl+Shift+Tab'] }),
  D('go.reveal', 'go'),
  // run
  D('run.run', 'run', 'Mod+Enter'), D('run.runFile', 'run', 'Mod+Shift+Enter'), D('run.stop', 'run', 'Shift+F5'), D('run.restart', 'run', 'Mod+Shift+F5'),
  D('run.editConfigs', 'run'), D('run.pickConfig', 'run'), D('run.saveConfig', 'run'), D('run.projectVersion', 'run'), D('run.fileLanguage', 'run'),
  // debug
  D('debug.start', 'debug', 'F5'), D('debug.continue', 'debug', 'F5'), D('debug.stepOver', 'debug', 'F10'), D('debug.stepInto', 'debug', 'F11'),
  D('debug.stepOut', 'debug', 'Shift+F11'), D('debug.toggleBreakpoint', 'debug', 'F9'),
  // terminal
  D('term.new', 'terminal', 'Ctrl+Shift+Backquote'), D('term.newWith', 'terminal'), D('term.toggle', 'terminal', 'Ctrl+Backquote'),
  D('term.clear', 'terminal'), D('term.kill', 'terminal'), D('term.restart', 'terminal'), D('term.rename', 'terminal'),
  // help
  D('help.welcome', 'help'), D('help.docs', 'help'), D('help.issue', 'help'), D('help.licenses', 'help'),
];
const byId = new Map(COMMANDS.map((c) => [c.id, c]));
const impls = new Map<string, CommandImpl>();
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());
/** Called when bindings, implementations or the keyboard lock change. */
export const onCommands = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Binds the implementation of a command (one owner per command). */
export function bindCommand(id: string, impl: CommandImpl | ((arg?: unknown) => unknown)): void {
  if (!byId.has(id)) throw new Error('unknown command ' + id);
  impls.set(id, typeof impl === 'function' ? { run: impl } : impl); changed();
}
export function bindCommands(m: Record<string, CommandImpl | ((arg?: unknown) => unknown)>): void { for (const [id, f] of Object.entries(m)) bindCommand(id, f); }
export const commandDef = (id: string) => byId.get(id);
export const isBound = (id: string) => impls.has(id);
export const isEnabled = (id: string) => { const i = impls.get(id); return !!i && (i.enabled?.() ?? true); };
export const isChecked = (id: string): boolean | undefined => impls.get(id)?.checked?.();
export const commandLabel = (id: string) => impls.get(id)?.label?.() ?? t(byId.get(id)?.label ?? ('c.' + id) as Key);
/** Runs a command if bound and enabled. Returns false otherwise. */
export function runCommand(id: string, arg?: unknown): boolean {
  const i = impls.get(id); if (!i || !(i.enabled?.() ?? true)) return false;
  try { void i.run(arg); } catch (e) { console.error(e); }
  return true;
}

// ---- shortcuts: defaults + user overrides (localStorage) ----
let overrides: Record<string, Chord | null> = store.get('keys', {});
export const keyState = { locked: false };
/** Default shortcut of a command on this OS. */
export const defaultKeys = (c: CommandDef): Chord | undefined => (keyState.locked && c.locked) || (isMac && c.mac) || c.keys;
/** Effective displayed shortcut (user override first; null override = removed). */
export function commandKeys(id: string): Chord | undefined {
  const c = byId.get(id); if (!c) return undefined;
  if (id in overrides) return overrides[id] ?? undefined;
  return defaultKeys(c);
}
export function setUserKeys(id: string, chord: Chord | null | undefined): void {
  if (chord === undefined) delete overrides[id]; else overrides[id] = chord && normChord(chord);
  store.set('keys', overrides); changed();
}
export function resetAllKeys(): void { overrides = {}; store.set('keys', overrides); changed(); }
export const isCustomized = (id: string) => id in overrides;
export function setKeyboardLocked(on: boolean): void { keyState.locked = on; changed(); }
/** Commands (other than `except`) using the given chord. */
export function commandsForChord(chord: Chord, except?: string): CommandDef[] {
  const n = normChord(chord); return COMMANDS.filter((c) => c.id !== except && commandKeys(c.id) && normChord(commandKeys(c.id)!) === n);
}

function chordsOf(c: CommandDef): Chord[] {
  const main = commandKeys(c.id); const out = main ? [main] : [];
  if (!(c.id in overrides)) { out.push(...(c.alt ?? [])); if (c.locked && keyState.locked && c.keys) out.push(c.keys); }
  return out.map(normChord);
}
let table: Map<Chord, CommandDef[]> | null = null;
onCommands(() => { table = null; });
function lookup(chord: Chord): CommandDef[] {
  if (!table) { table = new Map(); for (const c of COMMANDS) if (!c.native) for (const k of chordsOf(c)) { const l = table.get(k); if (l) l.push(c); else table.set(k, [c]); } }
  return table.get(chord) ?? [];
}

/** Set while a modal dialog or a shortcut recorder owns the keyboard. */
export const keyboardOwner = { busy: false };
/**
 * Global dispatcher (capture phase, so it wins over the editor and the terminal). Only chords with a modifier
 * or a function key are considered; when several commands share a chord the first enabled one runs
 * (F5 = Start Debugging when idle, Continue when paused).
 */
export function installShortcuts(): void {
  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented || keyboardOwner.busy) return;
    if (document.querySelector('dialog[open]')) return;
    const fn = /^F\d{1,2}$/.test(e.key);
    if (!fn && !e.ctrlKey && !e.metaKey && !e.altKey) return;
    const chord = eventChord(e);
    const cs = lookup(chord);
    for (const c of cs) if (runCommand(c.id)) { e.preventDefault(); e.stopPropagation(); return; }
    // a function key owned by a command never falls through to the browser (F5 would reload the IDE)
    if (fn && cs.length) e.preventDefault();
  }, true);
}
