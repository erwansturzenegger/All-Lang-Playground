import { api, ApiError, errText, type Detect } from '../api';
import { t } from '../i18n';
import { state, on, refreshSessions, langName } from '../state';
import { h, icon, store, toast, debounce } from '../util';
import { activePath, onEditor, save, saveAll } from '../editor';
import { openSession, handleSessionErr, sessionForRun, setRun, restart } from './bottom';

let bar: HTMLElement, langEl: HTMLSelectElement, cmd: HTMLInputElement, mem: HTMLInputElement, runB: HTMLButtonElement, stopB: HTMLButtonElement, rstB: HTMLButtonElement;
let det: (Detect & { path: string }) | null = null; let seq = 0;
const cmdKey = (p: string) => 'cmd.' + p;

async function detect(lang?: string): Promise<void> {
  const p = activePath(); const my = ++seq;
  if (!p) { det = null; render(); return; }
  const forced = lang ?? store.get<string | null>('lang.' + p, null) ?? undefined;
  try { const d = await api.detect(p, forced); if (my !== seq) return; det = { ...d, path: p }; } catch { if (my !== seq) return; det = null; }
  render();
}
function render(): void {
  const p = activePath(); bar.classList.toggle('hidden', !p);
  if (!p) return;
  const saved = store.get<string | null>(cmdKey(p), null);
  const opts = state.langs.map((l) => h('option', { value: l.id, selected: det?.lang === l.id }, `${l.icon ?? ''} ${l.name}${l.installed ? '' : ' (' + t('lang.notInstalled') + ')'}`));
  if (det && !state.langs.some((l) => l.id === det!.lang)) opts.push(h('option', { value: det.lang, selected: true }, langName(det.lang)));
  langEl.replaceChildren(...opts); if (!det) langEl.value = '';
  const inst = !det || state.langs.find((l) => l.id === det!.lang)?.installed !== false;
  langEl.classList.toggle('warn', !inst); langEl.title = inst ? t('run.langEditable') : t('run.langNotInstalled');
  cmd.value = saved ?? det?.command ?? ''; cmd.placeholder = det?.command ?? t('run.command').toLowerCase();
  mem.value = String(store.get('mem.' + p, '') || '');
  const run = sessionForRun(p); stopB.disabled = !run; rstB.disabled = !run;
}
export async function run(): Promise<void> {
  const p = activePath(); if (!p) return;
  if (!det || det.path !== p) await detect();
  if (!det) { toast(t('toast.noLang'), 'err'); return; }
  if (!await save()) return; await saveAll();
  const prev = sessionForRun(p); if (prev) await api.kill(prev.id).catch(() => undefined);
  const command = cmd.value.trim() || det.command; const memLimitMB = parseInt(mem.value, 10) || 0;
  try {
    const s = await api.createSession({ kind: 'run', lang: det.lang, cwd: det.cwd, command, memLimitMB, cols: 100, rows: 24 });
    setRun(p, s.id); openSession(s); await refreshSessions(); render();
  } catch (e) { if (e instanceof ApiError && e.status === 409) handleSessionErr(e, det.lang); else toast(errText(e), 'err'); }
}
export async function stop(): Promise<void> {
  const p = activePath(); const s = p && sessionForRun(p); if (s) { await api.kill(s.id).catch((e: unknown) => toast(errText(e), 'err')); await refreshSessions(); render(); }
}
export async function rerun(): Promise<void> {
  const p = activePath(); const s = p && sessionForRun(p); if (s) { const n = await restart(s); if (n && p) setRun(p, n.id); } else await run();
}
export function mountRunbar(el: HTMLElement): void {
  bar = el; bar.classList.add('runbar', 'hidden');
  langEl = h('select', { class: 'rb-lang', 'aria-label': t('run.lang') });
  langEl.addEventListener('change', () => { const p = activePath(); if (p) { store.set('lang.' + p, langEl.value); try { localStorage.removeItem('pg.' + cmdKey(p)); } catch { /* */ } void detect(langEl.value); } });
  cmd = h('input', { class: 'rb-cmd', spellcheck: 'false', 'aria-label': t('run.command'), onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') void run(); } });
  const persistCmd = debounce(() => { const p = activePath(); if (!p) return; const v = cmd.value.trim(); if (!v || v === det?.command) try { localStorage.removeItem('pg.' + cmdKey(p)); } catch { /* */ } else store.set(cmdKey(p), v); }, 300);
  cmd.addEventListener('input', persistCmd);
  mem = h('input', { class: 'rb-mem', type: 'number', min: '0', step: '64', placeholder: t('unit.mb'), 'aria-label': t('lang.memLimit'), title: t('run.memTitle') });
  mem.addEventListener('input', () => { const p = activePath(); if (p) store.set('mem.' + p, mem.value); });
  runB = h('button', { class: 'primary rb-run', title: t('run.runTitle'), onClick: () => void run() }, icon('play', 12), ' ' + t('run.run'));
  stopB = h('button', { class: 'danger', title: t('run.stop'), onClick: () => void stop() }, icon('stop', 12), ' ' + t('run.stop'));
  rstB = h('button', { title: t('sess.restart'), onClick: () => void rerun() }, icon('restart', 13));
  bar.append(langEl, cmd, mem, runB, stopB, rstB);
  onEditor('active', () => void detect()); on('sessions', () => { if (activePath()) { const p = activePath()!; const r = sessionForRun(p); stopB.disabled = !r; rstB.disabled = !r; } }); on('langs', render);
  void detect();
}
