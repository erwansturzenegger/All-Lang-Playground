import { t } from './i18n';

export interface FsEntry { name: string; path: string; dir: boolean; size: number; mtime: number }
export interface LangVersion { version: string; label?: string; installed: boolean; building: boolean; running: boolean; imageSizeMB: number; memLimitMB: number;
  memUsedBytes: number; toolVersion?: string; isDefault: boolean }
export interface LangInfo { id: string; name: string; icon: string; description: string; descriptionFr?: string; installed: boolean; building: boolean; running: boolean;
  imageSizeMB: number; memLimitMB: number; memUsedBytes: number; extensions: string[]; version: string;
  pluginId?: string; defaultVersion?: string; versions?: LangVersion[]; codemirror?: string; formats?: string[]; debug?: boolean }
export interface SessionInfo { id: string; kind: 'run' | 'term'; lang: string; cwd: string; command: string; title: string;
  state: 'running' | 'exited' | 'killed' | 'oom' | 'error'; exitCode: number; startedAt: number; endedAt: number;
  rssBytes: number; peakRssBytes: number; cpuPct: number; memLimitMB: number; pids: number[]; version?: string }
export interface ProcInfo { pid: number; ppid: number; pgid: number; comm: string; cmdline: string; rss: number; cpuPct: number; session: string; lang: string }
export interface PortInfo { port: number; pid: number; comm: string; session: string; url: string }
export interface Stats { memUsedBytes: number; memLimitBytes: number; hostMemTotalBytes: number; cpuCount: number; load1: number; coreRssBytes: number;
  langs: { id: string; running: boolean; memUsedBytes: number; memLimitMB: number }[]; diskWorkspaceBytes: number }
export interface Detect { lang: string; cwd: string; command: string; project: boolean; version?: string; versionSource?: string; versionInstalled?: boolean;
  versions?: (string | { version: string; label?: string; installed?: boolean })[] }
export interface StatEntry { path: string; exists: boolean; dir: boolean; size: number; mtime: number }
export interface FormatResult { formatted: string[]; failed: { lang: string; files: string[]; error: string }[]; unsupported: string[] }
export interface DebugStart { session: SessionInfo; request: 'attach' | 'launch'; config: Record<string, unknown> }
export interface GrepHit { path: string; line: number; text: string }
/** Named run configuration. Shared ones live in the workspace (.alllang/run.json), local ones in the browser. */
export interface RunConfig { id: string; name: string; kind: 'file' | 'command'; path?: string; lang?: string; version?: string; cwd?: string; command?: string; args?: string;
  env?: Record<string, string>; memLimitMB?: number }
export interface LiveMsg { type: 'live'; stats: Stats; sessions: SessionInfo[]; ports: PortInfo[]; langs: LangInfo[] }

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }

async function req(method: string, url: string, body?: unknown, raw = false): Promise<Response> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (body !== undefined) {
    if (raw) init.body = body as string; else { init.body = JSON.stringify(body); (init.headers as Record<string, string>)['Content-Type'] = 'application/json'; }
  }
  let r: Response;
  try { r = await fetch(url, init); } catch { throw new ApiError(0, 'Network unavailable'); }
  if (r.status === 401) { location.href = '/_/login'; throw new ApiError(401, 'Unauthenticated'); }
  if (!r.ok) {
    let msg = r.statusText; try { const j = await r.clone().json() as { error?: string }; if (j.error) msg = j.error; } catch { /* not json */ }
    throw new ApiError(r.status, msg);
  }
  return r;
}
export const json = async <T>(m: string, u: string, b?: unknown) => { const r = await req(m, u, b); return (r.status === 204 ? undefined : await r.json()) as T; };
export const q = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
export const A = '/_/api';

export const api = {
  list: (path: string) => json<FsEntry[]>('GET', `${A}/fs/list?${q({ path })}`),
  read: async (path: string) => (await req('GET', `${A}/fs/file?${q({ path })}`)).text(),
  write: async (path: string, content: string) => { await req('PUT', `${A}/fs/file?${q({ path })}`, content, true); },
  mkdir: (path: string) => json<void>('POST', `${A}/fs/mkdir`, { path }),
  rename: (from: string, to: string) => json<void>('POST', `${A}/fs/rename`, { from, to }),
  remove: (path: string) => json<void>('DELETE', `${A}/fs?${q({ path })}`),
  upload: async (dir: string, items: { file: File; rel: string }[]) => { const f = new FormData(); items.forEach((x) => f.append('files', x.file, x.rel));
    const r = await fetch(`${A}/fs/upload?${q({ dir })}`, { method: 'POST', body: f, credentials: 'same-origin' });
    if (r.status === 401) location.href = '/_/login'; if (!r.ok) throw new ApiError(r.status, 'Upload failed'); },
  downloadUrl: (path: string | string[]) => `${A}/fs/download?${(Array.isArray(path) ? path : [path]).map((p) => q({ path: p })).join('&')}`,
  copy: (from: string, to: string) => json<void>('POST', `${A}/fs/copy`, { from, to }),
  stat: (paths: string[]) => json<StatEntry[]>('POST', `${A}/fs/stat`, { paths }),
  format: (paths: string[]) => json<FormatResult>('POST', `${A}/fs/format`, { paths }),
  search: (qq: string, limit = 200) => json<string[]>('GET', `${A}/fs/search?${q({ q: qq, limit })}`),
  grep: (qq: string, limit = 500) => json<GrepHit[]>('GET', `${A}/fs/grep?${q({ q: qq, limit })}`),
  langs: () => json<LangInfo[]>('GET', `${A}/langs`),
  detect: (path: string, lang?: string, version?: string, debug = false) => json<Detect>('GET', `${A}/detect?${q({ path, ...(lang ? { lang } : {}), ...(version ? { version } : {}), ...(debug ? { debug: 1 } : {}) })}`),
  debugStart: (b: { lang: string; cwd: string; command: string; memLimitMB?: number; version?: string; env?: Record<string, string>; cols: number; rows: number }) => json<DebugStart>('POST', `${A}/debug`, b),
  createSession: (b: { kind: 'run' | 'term'; lang: string; cwd: string; command?: string; memLimitMB?: number; version?: string; env?: Record<string, string>; title?: string; cols: number; rows: number }) => json<SessionInfo>('POST', `${A}/sessions`, b),
  sessions: () => json<SessionInfo[]>('GET', `${A}/sessions`),
  renameSession: (id: string, title: string) => json<SessionInfo>('PATCH', `${A}/sessions/${id}`, { title }),
  kill: (id: string) => json<void>('POST', `${A}/sessions/${id}/kill`),
  forget: (id: string) => json<void>('DELETE', `${A}/sessions/${id}`),
  restart: (id: string) => json<SessionInfo>('POST', `${A}/sessions/${id}/restart`),
  procs: () => json<ProcInfo[]>('GET', `${A}/procs`),
  killPid: (pid: number, signal: 'TERM' | 'KILL') => json<void>('POST', `${A}/procs/${pid}/kill`, { signal }),
  stats: () => json<Stats>('GET', `${A}/stats`),
  ports: () => json<PortInfo[]>('GET', `${A}/ports`),
  runConfigs: () => json<{ configs: RunConfig[] }>('GET', `${A}/runconfigs`),
  saveRunConfigs: (configs: RunConfig[]) => json<{ configs: RunConfig[] }>('PUT', `${A}/runconfigs`, { configs }),
  logout: () => json<void>('POST', `${A}/logout`),
};
/** User-facing message for an error: translated by HTTP status when meaningful, else the (English) server message. */
export function errText(e: unknown): string {
  if (e instanceof ApiError) {
    const k = ({ 0: 'err.network', 401: 'err.401', 403: 'err.403', 404: 'err.404', 409: 'err.409', 413: 'err.413', 500: 'err.500', 502: 'err.50x', 503: 'err.50x', 504: 'err.50x' } as Record<number, Parameters<typeof t>[0]>)[e.status];
    return k ? t(k) : e.message;
  }
  return e instanceof Error ? e.message : String(e);
}
export const wsUrl = (p: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${p}`;
