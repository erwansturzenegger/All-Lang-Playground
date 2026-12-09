// User preferences (per browser, localStorage). Settings window, menus and modules read and write them here.
import { store } from './util';

export type Theme = 'system' | 'light' | 'dark';
export type Accent = 'blue' | 'purple' | 'pink' | 'red' | 'orange' | 'yellow' | 'green' | 'graphite';
export const ACCENTS: Accent[] = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'graphite'];
export interface Prefs {
  theme: Theme; accent: Accent;
  editorFontSize: number; editorLineHeight: number; tabSize: number; wordWrap: boolean; autoSave: boolean;
  statusBar: boolean; restoreTabs: boolean;
  /** run: clear the terminal and focus it when a run starts */
  runClearTerminal: boolean; runFocusTerminal: boolean; runSaveBefore: boolean;
  /** default memory limit (MB) for runs without one, 0 = none */
  runMemLimitMB: number;
}
const DEF: Prefs = { theme: 'system', accent: 'blue', editorFontSize: 14, editorLineHeight: 1.6, tabSize: 2, wordWrap: false, autoSave: false,
  statusBar: true, restoreTabs: true, runClearTerminal: false, runFocusTerminal: true, runSaveBefore: true, runMemLimitMB: 0 };
// keys kept from earlier versions so existing users keep their choices
const LEGACY: Partial<Record<keyof Prefs, string>> = { editorFontSize: 'editorFs', wordWrap: 'wrap', autoSave: 'autosave' };

const cur: Prefs = { ...DEF };
for (const k of Object.keys(DEF) as (keyof Prefs)[]) (cur as unknown as Record<string, unknown>)[k] = store.get(LEGACY[k] ?? 'pref.' + k, DEF[k]);
const subs = new Set<(k: keyof Prefs) => void>();

export const prefs: Readonly<Prefs> = cur;
export const prefDefault = <K extends keyof Prefs>(k: K): Prefs[K] => DEF[k];
export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]): void {
  if (cur[k] === v) return; cur[k] = v; store.set(LEGACY[k] ?? 'pref.' + k, v); apply(k); subs.forEach((f) => f(k));
}
/** Called after a preference changes (key given). */
export const onPref = (f: (k: keyof Prefs) => void) => { subs.add(f); return () => { subs.delete(f); }; };

const root = document.documentElement;
const mq = matchMedia('(prefers-color-scheme: dark)');
export const effectiveTheme = (): 'light' | 'dark' => (cur.theme === 'system' ? (mq.matches ? 'dark' : 'light') : cur.theme);
const themeSubs = new Set<() => void>();
/** Called when the effective appearance changes (preference or system). */
export const onTheme = (f: () => void) => { themeSubs.add(f); return () => { themeSubs.delete(f); }; };
function applyTheme(): void {
  const t = effectiveTheme(); if (root.dataset.theme !== t) { root.dataset.theme = t; themeSubs.forEach((f) => f()); }
  try { localStorage.setItem('pg.theme', cur.theme); } catch { /* storage unavailable */ }
}
function apply(k?: keyof Prefs): void {
  if (!k || k === 'theme') applyTheme();
  if (!k || k === 'accent') { if (cur.accent === 'blue') delete root.dataset.accent; else root.dataset.accent = cur.accent; try { localStorage.setItem('pg.accent', cur.accent); } catch { /* */ } }
  if (!k || k === 'editorFontSize') root.style.setProperty('--editor-fs', cur.editorFontSize + 'px');
  if (!k || k === 'editorLineHeight') root.style.setProperty('--editor-lh', String(cur.editorLineHeight));
  if (!k || k === 'statusBar') document.getElementById('app')?.classList.toggle('status-hidden', !cur.statusBar);
}
mq.addEventListener('change', () => { if (cur.theme === 'system') applyTheme(); });
// pg.theme used to hold "dark"/"light" (possibly JSON-quoted): migrate once
try { const old = localStorage.getItem('pg.theme'); if (old && !localStorage.getItem('pg.pref.theme')) { const v = old.replace(/"/g, ''); if (v === 'dark' || v === 'light') { cur.theme = v; store.set('pref.theme', v); } } } catch { /* */ }
apply();
/** Re-applies every preference (after the shell is mounted). */
export const applyPrefs = () => apply();
