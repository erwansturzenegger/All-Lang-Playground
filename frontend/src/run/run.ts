// Run configurations: resolving a configuration to a command, running / debugging it, and the run.* / debug.* commands. Owner: run.
import { api, ApiError, errText, type Detect } from '../api';
import { t } from '../i18n';
import { state, on, refreshSessions, langName } from '../state';
import { toast, promptDlg, contextMenu, basename, store, type MenuItem } from '../util';
import { prefs } from '../prefs';
import { bindCommands } from '../commands';
import { activePath, onEditor, save, saveAll, getView } from '../editor';
import { toggleAtCursor } from '../breakpoints';
import { openSession, handleSessionErr, restart, closeSessionView } from '../panels/bottom';
import { CURRENT, activeConfig, currentConfig, dropKey, fileOverrides, listConfigs, loadShared, nameTaken, newConfigId, onConfigs, setActive, addLocal, type Cfg } from './configs';
import { mountCapsule } from './capsule';

export { onConfigs, listConfigs, activeConfig, setActive } from './configs';

// ---- picker (the palette is loaded on first use) ----
import type { PickItem as QPItem } from '../palette';
const quickPick = async <T>(items: QPItem<T>[], o: { placeholder: string; title?: string }): Promise<T | null> => (await import('../palette')).quickPick(items, o);

// ---- detection of the active editor file (status bar chip, language and version commands) ----
let det: (Detect & { path: string }) | null = null; let seq = 0;
const dets = new Set<() => void>(); export const onDetect = (f: () => void) => { dets.add(f); };
export const getDetect = () => det;
const vlist = (): { version: string; installed?: boolean }[] => (det?.versions ?? []).map((v) => typeof v === 'string' ? { version: v } : v);
async function detect(): Promise<void> {
  const p = activePath(); const my = ++seq;
  if (!p) { det = null; settled(); return; }
  const ov = fileOverrides(p);
  try { const d = await api.detect(p, ov.lang, ov.version); if (my !== seq) return; det = { ...d, path: p }; } catch { if (my !== seq) return; det = null; }
  settled();
}
const settled = () => { dets.forEach((f) => f()); void refreshActive(); };

// ---- path and command helpers (mirror server/detect.go: expand, shQuote, relFrom) ----
const shq = (s: string) => s === '' ? "''" : /^[A-Za-z0-9._\-/+=:,@%]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'";
const relFrom = (base: string, target: string) => !base ? target : target === base ? '.' : target.startsWith(base + '/') ? target.slice(base.length + 1) : target;
const cleanDir = (p?: string) => (p ?? '').trim().replace(/\\/g, '/').replace(/^(\.\/|\/)+/, '').replace(/\/+$/, '').replace(/^\.$/, '');
/** Replaces {file} {name} {path} {dir}; {file} is relative to the working directory. */
export function expand(cmd: string, rel: string, cwd: string): string {
  const base = basename(rel); const dot = base.lastIndexOf('.'); const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
  const v: Record<string, string> = { file: relFrom(cwd, rel), name: dot >= 0 ? base.slice(0, dot) : base, path: rel, dir: dir || '.' };
  return cmd.replace(/\{(file|name|path|dir)\}/g, (_m, k: string) => shq(v[k]));
}

// ---- resolving a configuration ----
interface Target { lang: string; version?: string; cwd: string; command: string; path?: string; mem: number; env?: Record<string, string>; missing: boolean }
const langMissing = (lang: string, version?: string) => {
  if (lang === 'core') return false; const l = state.langs.find((x) => x.id === lang);
  return !!l && (!l.installed || (!!version && l.versions?.find((v) => v.version === version)?.installed === false));
};
const withArgs = (cmd: string, args?: string) => [cmd, args?.trim()].filter(Boolean).join(' ');
async function resolve(c: Cfg): Promise<Target | null> {
  const cur = c.id === CURRENT;
  if (c.kind === 'command') {
    if (!c.command?.trim()) { toast(t('rc.noCommand', { name: c.name }), 'err'); return null; }
    const lang = c.lang || 'core'; const cwd = cleanDir(c.cwd); const p = c.path || activePath() || '';
    return { lang, version: c.version, cwd, command: withArgs(p ? expand(c.command.trim(), p, cwd) : c.command.trim(), c.args), path: p || undefined, mem: c.memLimitMB || prefs.runMemLimitMB, env: c.env, missing: langMissing(lang, c.version) };
  }
  const path = cur ? activePath() : c.path?.trim().replace(/^\/+/, '');
  if (!path) { toast(cur ? t('rc.noFile') : t('rc.noPath', { name: c.name }), 'err'); return null; }
  const ov = cur ? fileOverrides(path) : {} as ReturnType<typeof fileOverrides>;
  let d: Detect; try { d = await api.detect(path, c.lang || ov.lang, c.version || ov.version); } catch (e) { toast(errText(e), 'err'); return null; }
  const cwd = cleanDir(c.cwd) || d.cwd; const custom = (c.command || ov.command || '').trim();
  let command = d.command;
  if (custom) command = cur ? custom : expand(custom, path, cwd);
  else if (cwd !== d.cwd) command = command.split(shq(relFrom(d.cwd, path))).join(shq(relFrom(cwd, path)));
  return { lang: d.lang, version: d.version, cwd, command: withArgs(command, c.args), path, mem: c.memLimitMB || ov.memLimitMB || prefs.runMemLimitMB, env: c.env, missing: d.versionInstalled === false || langMissing(d.lang, d.version) };
}
const offer = (tg: Target) => { void import('../panels/langs').then((m) => m.offerInstall(tg.lang, tg.version)); };

// ---- run state (per configuration; the Current File configuration is tracked per file) ----
export type RunPhase = 'idle' | 'running' | 'succeeded' | 'failed' | 'debugging' | 'paused';
export interface RunSnapshot { phase: RunPhase; since?: number; exit?: number; ms?: number }
interface Rec { sid: string; since: number; end?: 'ok' | 'bad'; code?: number; ended?: number }
const recs = new Map<string, Rec>(); const rsubs = new Set<() => void>();
const notify = () => rsubs.forEach((f) => f());
/** Called when the run state of the active configuration may have changed. */
export const onRunState = (f: () => void) => { rsubs.add(f); };
const runKey = (c: Cfg) => c.id === CURRENT ? CURRENT + ':' + (activePath() ?? '') : c.id;
const liveSession = (r?: Rec) => r && !r.end ? state.sessions.find((s) => s.id === r.sid && s.state === 'running') : undefined;
function syncRecs(): void {
  let ch = false;
  for (const [k, r] of recs) {
    if (r.end) continue;
    const s = state.sessions.find((x) => x.id === r.sid);
    if (!s) { recs.delete(k); ch = true; continue; }
    if (s.state === 'running') continue;
    ch = true;
    if (s.state === 'killed') { recs.delete(k); continue; }
    // the result stays on the capsule until the next run of this configuration
    r.end = s.state === 'exited' && s.exitCode === 0 ? 'ok' : 'bad'; r.code = s.exitCode; r.ended = Date.now();
  }
  if (ch) notify();
}
type DebugMod = typeof import('../panels/debug');
let dbg: DebugMod | null = null; let dbgKey = ''; let dbgSince = 0;
const loadDebug = async () => { if (!dbg) { dbg = await import('../panels/debug'); dbg.onDebugState(notify); } return dbg; };
const dst = () => dbg?.debugState() ?? 'idle';
const debugging = () => { const s = dst(); return s !== 'idle' && s !== 'ended'; };
/** State of the active configuration, for the run capsule. */
export function runState(): RunSnapshot {
  const c = activeConfig(); const k = runKey(c);
  if (debugging() && dbgKey === k) return { phase: dst() === 'paused' ? 'paused' : 'debugging', since: dbgSince };
  const r = recs.get(k); if (!r) return { phase: 'idle' };
  return r.end === 'ok' ? { phase: 'succeeded', ms: (r.ended ?? r.since) - r.since } : r.end === 'bad' ? { phase: 'failed', exit: r.code, ms: (r.ended ?? r.since) - r.since } : { phase: 'running', since: r.since };
}

// ---- what the active configuration resolves to (language drives the Debug button) ----
let ad: string | null = null; let aseq = 0;
async function refreshActive(): Promise<void> {
  const c = activeConfig(); const my = ++aseq; let lang: string | null = null;
  if (c.id === CURRENT) lang = det?.lang ?? null;
  else if (c.kind === 'command') lang = c.lang || 'core';
  else if (c.lang) lang = c.lang;
  else if (c.path) { try { lang = (await api.detect(c.path)).lang; } catch { lang = null; } }
  if (my !== aseq) return; ad = lang; notify();
}
/** Whether the active configuration can be debugged (file configuration whose language has a debugger). */
export const canDebug = () => activeConfig().kind === 'file' && !!ad && !!state.langs.find((l) => l.id === ad)?.debug;
const canRun = () => { const c = activeConfig(); return c.kind === 'command' || c.id !== CURRENT || !!activePath(); };

// ---- run / debug / stop ----
export async function run(c: Cfg = activeConfig()): Promise<void> {
  const tg = await resolve(c); if (!tg) return;
  if (tg.missing) { offer(tg); return; }
  if (prefs.runSaveBefore) { if (!await save()) return; await saveAll(); }
  const k = runKey(c); const prev = liveSession(recs.get(k));
  if (prev) { await api.kill(prev.id).catch(() => undefined); if (prefs.runClearTerminal) closeSessionView(prev.id); }
  try {
    const s = await api.createSession({ kind: 'run', lang: tg.lang, cwd: tg.cwd, command: tg.command, memLimitMB: tg.mem || 0, version: tg.version, env: tg.env && Object.keys(tg.env).length ? tg.env : undefined,
      title: c.id === CURRENT && tg.path ? basename(tg.path) : c.name, cols: 100, rows: 24 });
    openSession(s, prefs.runFocusTerminal); await refreshSessions(); recs.set(k, { sid: s.id, since: Date.now() }); notify();
  } catch (e) { if (e instanceof ApiError && e.status === 409) handleSessionErr(e, tg.lang, tg.version); else toast(errText(e), 'err'); }
}
/** Starts the configuration under the debugger. */
export async function debug(c: Cfg = activeConfig()): Promise<void> {
  if (c.kind !== 'file') { toast(t('rc.noDebug'), 'err'); return; }
  const tg = await resolve(c); if (!tg?.path) return;
  if (!state.langs.find((l) => l.id === tg.lang)?.debug) { toast(t('run.noDebugger', { name: langName(tg.lang) }), 'err'); return; }
  if (tg.missing) { offer(tg); return; }
  const m = await loadDebug(); dbgKey = runKey(c); dbgSince = Date.now(); notify();
  await m.startDebug({ path: tg.path, lang: tg.lang, version: tg.version, memLimitMB: tg.mem || 0 }); notify();
}
export async function stop(): Promise<void> {
  if (dbg && debugging()) { await dbg.stopDebug(); return; }
  const s = liveSession(recs.get(runKey(activeConfig())));
  if (s) { await api.kill(s.id).catch((e: unknown) => toast(errText(e), 'err')); await refreshSessions(); }
}
export async function rerun(): Promise<void> {
  if (dbg && debugging()) { await dbg.restartDebug(); return; }
  const c = activeConfig(); const k = runKey(c); const s = liveSession(recs.get(k));
  if (s) { const n = await restart(s); if (n) { recs.set(k, { sid: n.id, since: Date.now() }); notify(); } } else await run(c);
}
const isRunning = () => !!liveSession(recs.get(runKey(activeConfig())));

// ---- language and version of the active file ----
async function saveProject(version: string): Promise<void> {
  const p = activePath(); if (!p || !det) return;
  try { const { px } = await import('../api-x'); await px.projectVersion(p, det.lang, version); dropKey('ver.' + p); toast(t('run.projSaved'), 'ok'); await detect(); }
  catch (e) { toast(errText(e), 'err'); }
}
/** Pins the language version of the active file's project in .alllang.json. */
export async function changeProjectVersion(): Promise<void> {
  const vs = vlist(); if (!det || !vs.length) { toast(t('run.noVersions'), 'err'); return; }
  const d = det; const name = langName(d.lang);
  const v = await quickPick(vs.map((x) => ({ label: `${name} ${x.version}`, detail: x.installed === false ? t('lang.notInstalled') : undefined, value: x.version, checked: x.version === d.version })), { placeholder: t('run.version'), title: t('c.run.projectVersion') });
  if (v) await saveProject(v);
}
async function pickFileLanguage(): Promise<void> {
  const p = activePath(); if (!p) { toast(t('rc.noActiveFile'), 'err'); return; }
  const ov = fileOverrides(p);
  const items: QPItem<string>[] = [{ label: t('rc.autoLang'), value: '', icon: 'refresh', checked: !ov.lang },
    ...state.langs.map((l) => ({ label: l.name, detail: l.installed ? undefined : t('lang.notInstalled'), value: l.id, checked: l.id === ov.lang }))];
  const id = await quickPick(items, { placeholder: t('rc.pickLang'), title: t('c.run.fileLanguage') }); if (id === null) return;
  let ver = '';
  const vs = state.langs.find((l) => l.id === id)?.versions ?? [];
  if (id && vs.length > 1) {
    const v = await quickPick<string>([{ label: t('rc.defaultVersion'), value: '', checked: !ov.version }, ...vs.map((x) => ({ label: x.version, detail: x.installed ? undefined : t('lang.notInstalled'), value: x.version, checked: x.version === ov.version }))],
      { placeholder: t('rc.pickVersion', { name: langName(id) }) }); if (v === null) return; ver = v;
  }
  if (id) store.set('lang.' + p, id); else dropKey('lang.' + p);
  if (ver) store.set('ver.' + p, ver); else dropKey('ver.' + p);
  dropKey('cmd.' + p); await detect();
}
async function pickConfig(): Promise<void> {
  const id = await quickPick(listConfigs().map((c) => ({ label: c.name, description: c.id === CURRENT ? undefined : t(c.shared ? 'rc.workspace' : 'rc.browser'), value: c.id, icon: c.id === CURRENT ? 'play' : c.kind === 'file' ? 'file' : 'term', checked: c.id === activeConfig().id })),
    { placeholder: t('rc.pickTitle'), title: t('c.run.pickConfig') });
  if (id) setActive(id);
}
/** Saves the current file's settings as a new local configuration, then opens the editor on it. */
async function saveConfig(): Promise<void> {
  const p = activePath(); if (!p) { toast(t('rc.noActiveFile'), 'err'); return; }
  const name = await promptDlg(t('rc.saveName'), basename(p), { title: t('rc.saveTitle'), ok: t('rc.save'), selectStem: false, validate: (v) => !v ? t('rc.nameEmpty') : nameTaken(v) ? t('rc.nameTaken') : '' });
  if (!name) return;
  const ov = fileOverrides(p); const id = newConfigId();
  try { await addLocal({ id, name, kind: 'file', path: p, lang: ov.lang, version: ov.version, command: ov.command, memLimitMB: ov.memLimitMB }); } catch (e) { toast(errText(e), 'err'); return; }
  setActive(id); await editConfigs(id);
}
export const editConfigs = (id?: string) => import('./editor').then((m) => m.openConfigEditor(id));

/** Items of Run > Run Configuration: one checked item per configuration; choosing one makes it active. */
export const configMenuItems = (): MenuItem[] => listConfigs().map((c) => ({ label: c.name, checked: c.id === activeConfig().id, run: () => setActive(c.id) }));

function bindRunCommands(): void {
  const hasFile = () => !!activePath();
  bindCommands({
    'run.run': { run: () => void run(), enabled: canRun },
    'run.runFile': { run: () => void run(currentConfig()), enabled: hasFile },
    'run.stop': { run: () => void stop(), enabled: () => debugging() || isRunning() },
    'run.restart': { run: () => void rerun(), enabled: () => debugging() || canRun() },
    'run.editConfigs': () => void editConfigs(),
    'run.pickConfig': () => void pickConfig(),
    'run.saveConfig': { run: () => void saveConfig(), enabled: hasFile },
    'run.projectVersion': { run: () => void changeProjectVersion(), enabled: () => !!det && vlist().length > 0 },
    'run.fileLanguage': { run: () => void pickFileLanguage(), enabled: hasFile },
    'debug.start': { run: () => void debug(), enabled: () => !debugging() && canRun() },
    'debug.continue': { run: () => void dbg?.control('continue'), enabled: () => dst() === 'paused' },
    'debug.stepOver': { run: () => void dbg?.control('next'), enabled: () => dst() === 'paused' },
    'debug.stepInto': { run: () => void dbg?.control('stepIn'), enabled: () => dst() === 'paused' },
    'debug.stepOut': { run: () => void dbg?.control('stepOut'), enabled: () => dst() === 'paused' },
    'debug.toggleBreakpoint': { run: () => toggleAtCursor(getView()), enabled: hasFile },
  });
}

/** Capsule menu: configurations grouped by where they are stored, then the editor entries. */
export function configMenu(x: number, y: number): void {
  void loadShared();
  const all = listConfigs(); const a = activeConfig().id;
  const item = (c: Cfg): MenuItem => ({ label: c.name, checked: c.id === a, run: () => setActive(c.id) });
  const group = (label: string, l: Cfg[]): MenuItem[] => l.length ? [{ label: '', sep: true, run: () => undefined }, { label, disabled: true, run: () => undefined }, ...l.map(item)] : [];
  contextMenu(x, y, [item(all[0]),
    ...group(t('rc.workspace'), all.filter((c) => c.shared)), ...group(t('rc.browser'), all.filter((c) => c.id !== CURRENT && !c.shared)),
    { label: '', sep: true, run: () => undefined },
    { label: t('c.run.editConfigs'), run: () => void editConfigs() },
    { label: t('c.run.saveConfig'), run: () => void saveConfig(), disabled: !activePath() }]);
}

export function mountRun(): void {
  bindRunCommands(); void loadShared();
  onEditor('active', () => { void detect(); notify(); }); on('sessions', syncRecs); on('langs', () => { notify(); dets.forEach((f) => f()); });
  onConfigs(() => { void refreshActive(); notify(); });
  const slot = document.querySelector<HTMLElement>('.run-capsule-slot'); if (slot) mountCapsule(slot);
  void detect();
}
