// Run configurations: the virtual "Current File", shared ones (workspace, .alllang/run.json via the API) and local ones (this browser).
import { api, type RunConfig } from '../api';
import { t } from '../i18n';
import { store } from '../util';

/** A configuration as the UI sees it; `shared` is never sent to the server. */
export type Cfg = RunConfig & { shared: boolean };
export type SharedState = 'loading' | 'ok' | 'unavailable';
export const CURRENT = 'current';
export const currentConfig = (): Cfg => ({ id: CURRENT, name: t('rc.currentFile'), kind: 'file', shared: false });

const strip = ({ shared: _s, ...c }: Cfg): RunConfig => c;
let local: Cfg[] = store.get<RunConfig[]>('runConfigs', []).map((c) => ({ ...c, shared: false }));
let shared: Cfg[] = []; let sharedState: SharedState = 'loading'; let sharedJson = '[]';
let active = store.get<string>('runActive', CURRENT);
const subs = new Set<() => void>();
const fire = () => subs.forEach((f) => f());
/** Called when the list, the active configuration or the availability of shared ones change. */
export const onConfigs = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const sharedStatus = () => sharedState;
export const listConfigs = (): Cfg[] => [currentConfig(), ...shared, ...local];
/** Saved configurations only (what the editor edits). */
export const savedConfigs = (): Cfg[] => [...shared.map((c) => ({ ...c, env: c.env && { ...c.env } })), ...local.map((c) => ({ ...c, env: c.env && { ...c.env } }))];
export const getConfig = (id: string): Cfg | undefined => listConfigs().find((c) => c.id === id);
export const activeConfig = (): Cfg => getConfig(active) ?? currentConfig();
export const activeId = () => activeConfig().id;
export function setActive(id: string): void { if (!getConfig(id) || id === active) return; active = id; store.set('runActive', id); fire(); }
export const newConfigId = () => 'rc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const nameTaken = (name: string, except?: string) => [t('rc.currentFile'), ...savedConfigs().filter((c) => c.id !== except).map((c) => c.name)].some((n) => n.toLowerCase() === name.trim().toLowerCase());

/** Loads the workspace configurations. A missing or failing endpoint marks them unavailable instead of throwing. */
export async function loadShared(): Promise<void> {
  try {
    const r = await api.runConfigs(); const list = Array.isArray(r?.configs) ? r.configs : [];
    shared = list.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string').map((c) => ({ ...c, kind: c.kind === 'command' ? 'command' : 'file', shared: true }));
    sharedState = 'ok'; sharedJson = JSON.stringify(shared.map(strip));
  } catch { shared = []; sharedState = 'unavailable'; }
  fire();
}

/** Replaces every saved configuration. Rejects (nothing lost) when workspace ones cannot be written. */
export async function saveConfigs(list: Cfg[]): Promise<void> {
  const sh = list.filter((c) => c.shared), lo = list.filter((c) => !c.shared);
  if (sharedState !== 'ok' && sh.length) throw new Error(t('rc.sharedOff'));
  if (sharedState === 'ok') {
    const body = sh.map(strip);
    if (JSON.stringify(body) !== sharedJson) {
      const r = await api.saveRunConfigs(body); const back = Array.isArray(r?.configs) ? r.configs : body;
      shared = back.map((c) => ({ ...c, shared: true })); sharedJson = JSON.stringify(back);
    }
  }
  local = lo.map((c) => ({ ...c })); store.set('runConfigs', local.map(strip));
  if (!getConfig(active)) { active = CURRENT; store.set('runActive', CURRENT); }
  fire();
}
/** Adds one local configuration. */
export async function addLocal(c: RunConfig): Promise<void> { await saveConfigs([...savedConfigs(), { ...c, shared: false }]); }

// ---- per-file settings kept by the previous run bar (localStorage keys pg.lang.<path>, pg.ver.<path>, pg.cmd.<path>, pg.mem.<path>) ----
export interface FileOverrides { lang?: string; version?: string; command?: string; memLimitMB?: number }
export const fileOverrides = (p: string): FileOverrides => ({
  lang: store.get<string | null>('lang.' + p, null) || undefined, version: store.get<string | null>('ver.' + p, null) || undefined,
  command: store.get<string | null>('cmd.' + p, null)?.trim() || undefined, memLimitMB: parseInt(String(store.get('mem.' + p, '') || ''), 10) || undefined,
});
export const dropKey = (k: string) => { try { localStorage.removeItem('pg.' + k); } catch { /* storage unavailable */ } };
