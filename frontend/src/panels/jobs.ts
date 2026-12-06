// Install/update jobs: progress arrives on the job WebSocket (plain text lines, then a final {"type":"done","ok":bool}).
import { wsUrl } from '../api';
import { t } from '../i18n';
import { refreshLangs } from '../state';
import { toast } from '../util';

export interface Job { key: string; label: string; log: string; state: 'run' | 'ok' | 'fail' | 'lost' }
const jobs = new Map<string, Job>(); const subs = new Set<(j: Job) => void>();
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g; const dec = new TextDecoder();
export const getJob = (key: string) => jobs.get(key);
export const isRunning = (key: string) => jobs.get(key)?.state === 'run';
export const anyRunning = (prefix: string) => [...jobs.values()].some((j) => j.state === 'run' && j.key.startsWith(prefix));
export const onJob = (f: (j: Job) => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Follow a job and keep its log in memory so panels can be re-rendered at will. */
export function track(key: string, label: string, jobId: string, silent = false): Job {
  const j: Job = { key, label, log: '', state: 'run' }; jobs.set(key, j);
  const emit = () => subs.forEach((f) => f(j));
  const ws = new WebSocket(wsUrl(`/_/ws/jobs/${jobId}`)); ws.binaryType = 'arraybuffer'; let done = false;
  ws.onmessage = (e) => {
    const s = typeof e.data === 'string' ? e.data : dec.decode(e.data as ArrayBuffer);
    if (typeof e.data === 'string' && s.startsWith('{"type"')) {
      try { const m = JSON.parse(s) as { type: string; ok: boolean };
        if (m.type === 'done') { done = true; j.state = m.ok ? 'ok' : 'fail'; if (!silent || !m.ok) toast(t(m.ok ? 'toast.installed' : 'toast.installFailed', { id: label }), m.ok ? 'ok' : 'err'); void refreshLangs(); emit(); return; } } catch { /* plain text */ }
    }
    j.log += s.replace(ANSI, ''); if (j.log.length > 300000) j.log = j.log.slice(-200000); emit();
  };
  ws.onclose = () => { if (!done) { j.state = 'lost'; void refreshLangs(); emit(); } };
  emit(); return j;
}
