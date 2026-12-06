import { api, type LangInfo, type LangVersion, type PortInfo, type ProcInfo, type SessionInfo, type Stats, type LiveMsg, wsUrl } from './api';
import { visible } from './util';
import { lang } from './i18n';

type Ev = 'langs' | 'sessions' | 'ports' | 'stats' | 'procs' | 'ws' | 'theme';
const subs = new Map<Ev, Set<() => void>>();
export const on = (e: Ev, f: () => void): (() => void) => { let s = subs.get(e); if (!s) subs.set(e, s = new Set()); s.add(f); return () => { s!.delete(f); }; };
export const emit = (e: Ev) => subs.get(e)?.forEach((f) => f());

export const state = {
  langs: [] as LangInfo[], sessions: [] as SessionInfo[], ports: [] as PortInfo[], procs: [] as ProcInfo[],
  stats: null as Stats | null, ws: 'off' as 'off' | 'connecting' | 'on',
};

let ws: WebSocket | null = null; let retry: number | undefined; let wantLive = false; let delay = 500;
function connect(): void {
  if (ws || !wantLive) return;
  state.ws = 'connecting'; emit('ws');
  const s = ws = new WebSocket(wsUrl('/_/ws/live'));
  s.onopen = () => { delay = 500; state.ws = 'on'; emit('ws'); };
  s.onmessage = (e) => {
    if (typeof e.data !== 'string') return;
    try { const m = JSON.parse(e.data) as LiveMsg; if (m.type !== 'live') return;
      state.stats = m.stats; state.sessions = m.sessions ?? []; state.ports = m.ports ?? [];
      if (m.langs) state.langs = mergeLangs(m.langs);
      emit('stats'); emit('sessions'); emit('ports'); emit('langs');
    } catch { /* ignore */ }
  };
  s.onclose = () => { if (ws === s) ws = null; state.ws = 'off'; emit('ws'); if (wantLive) { retry = window.setTimeout(connect, delay); delay = Math.min(delay * 2, 8000); } };
  s.onerror = () => s.close();
}
const mv = (a?: LangVersion[], b?: LangVersion[]) => a?.map((v) => { const o = b?.find((x) => x.version === v.version); return o ? { ...o, ...v, imageSizeMB: v.imageSizeMB || o.imageSizeMB, toolVersion: v.toolVersion || o.toolVersion, label: v.label || o.label } : v; }) ?? b;
/** live langs lack imageSizeMB/version : keep previous values. */
function mergeLangs(n: LangInfo[]): LangInfo[] {
  const old = new Map(state.langs.map((l) => [l.id, l]));
  return n.map((l) => { const o = old.get(l.id); return o ? { ...o, ...l, imageSizeMB: l.imageSizeMB || o.imageSizeMB, version: l.version || o.version, description: l.description || o.description, descriptionFr: l.descriptionFr || o.descriptionFr, icon: l.icon || o.icon, name: l.name || o.name, extensions: l.extensions ?? o.extensions, versions: mv(l.versions, o.versions) } : l; });
}
export async function refreshLangs(): Promise<void> { try { state.langs = await api.langs(); emit('langs'); } catch { /* toast elsewhere */ } }
export async function refreshSessions(): Promise<void> { try { state.sessions = await api.sessions(); emit('sessions'); } catch { /* */ } }
export async function refreshProcs(): Promise<void> { try { state.procs = await api.procs(); emit('procs'); } catch { /* */ } }

export function startLive(): void {
  wantLive = true; connect();
  void Promise.all([refreshLangs(), refreshSessions(), api.stats().then((s) => { state.stats = s; emit('stats'); }).catch(() => undefined), api.ports().then((p) => { state.ports = p; emit('ports'); }).catch(() => undefined)]);
  document.addEventListener('visibilitychange', () => {
    if (visible()) { wantLive = true; connect(); void refreshLangs(); void refreshSessions(); }
    else { wantLive = false; clearTimeout(retry); ws?.close(); ws = null; state.ws = 'off'; emit('ws'); }
  });
}
export const langDesc = (l: LangInfo) => (lang === 'fr' && l.descriptionFr) || l.description;
export const langName = (id: string) => state.langs.find((l) => l.id === id)?.name ?? id;
