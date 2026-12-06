import { api, ApiError, errText, type Detect } from '../api';
import { t } from '../i18n';
import { state, on, refreshSessions, langName } from '../state';
import { h, icon, store, toast, debounce } from '../util';
import { activePath, onEditor, save, saveAll } from '../editor';
import { openSession, handleSessionErr, sessionForRun, setRun, restart } from './bottom';
import { commandPalette } from '../palette';

let bar: HTMLElement, langEl: HTMLSelectElement, verEl: HTMLSelectElement, srcEl: HTMLElement, pinB: HTMLButtonElement, instB: HTMLButtonElement, cmd: HTMLInputElement, mem: HTMLInputElement, runB: HTMLButtonElement, stopB: HTMLButtonElement, rstB: HTMLButtonElement;
let det: (Detect & { path: string }) | null = null; let seq = 0;
const cmdKey = (p: string) => 'cmd.' + p;
const dets = new Set<() => void>(); export const onDetect = (f: () => void) => { dets.add(f); };
export const getDetect = () => det;
const vlist = (): { version: string; installed?: boolean }[] => (det?.versions ?? []).map((v) => typeof v === 'string' ? { version: v } : v);

async function detect(lang?: string, version?: string): Promise<void> {
  const p = activePath(); const my = ++seq;
  if (!p) { det = null; render(); return; }
  const forced = lang ?? store.get<string | null>('lang.' + p, null) ?? undefined;
  const fv = version ?? store.get<string | null>('ver.' + p, null) ?? undefined;
  try { const d = await api.detect(p, forced, fv); if (my !== seq) return; det = { ...d, path: p }; } catch { if (my !== seq) return; det = null; }
  render();
}
const srcText = (s?: string) => !s ? '' : (['request', 'default', 'alllang.json'].includes(s) ? t(('run.src.' + s) as 'run.src.default') : s);
const lname = () => `${langName(det!.lang)} ${det!.version ?? ''}`.trim();
async function saveProject(version: string): Promise<void> {
  const p = activePath(); if (!p || !det) return;
  try { const { px } = await import('../api-x'); await px.projectVersion(p, det.lang, version); try { localStorage.removeItem('pg.ver.' + p); } catch { /* */ } toast(t('run.projSaved'), 'ok'); await detect(); }
  catch (e) { toast(errText(e), 'err'); }
}
/** Palette command / status bar chip: choose the version used by this project. */
export function changeProjectVersion(): void {
  const vs = vlist(); if (!det || !vs.length) { toast(t('run.noVersions'), 'err'); return; }
  commandPalette(vs.map((v) => ({ id: v.version, label: `${langName(det!.lang)} ${v.version}${v.installed === false ? ' (' + t('lang.notInstalled') + ')' : ''}${v.version === det!.version ? ' ✓' : ''}`, run: () => void saveProject(v.version) })));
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
  const vs = vlist(); const cv = det?.version;
  const vo = vs.map((v) => h('option', { value: v.version, selected: v.version === cv }, v.version + (v.installed === false ? ' (' + t('lang.notInstalled') + ')' : '')));
  if (cv && !vs.some((v) => v.version === cv)) vo.unshift(h('option', { value: cv, selected: true }, cv));
  verEl.replaceChildren(...vo); verEl.classList.toggle('hidden', !vo.length); srcEl.textContent = srcText(det?.versionSource); srcEl.classList.toggle('hidden', !vo.length || !det?.versionSource);
  srcEl.title = det?.versionSource ?? ''; verEl.classList.toggle('warn', det?.versionInstalled === false);
  pinB.classList.toggle('hidden', !cv || det?.versionSource === 'alllang.json'); instB.classList.toggle('hidden', det?.versionInstalled !== false || !det);
  if (det && det.versionInstalled === false) instB.textContent = t('run.installVersion', { name: lname() });
  cmd.value = saved ?? det?.command ?? ''; cmd.placeholder = det?.command ?? t('run.command').toLowerCase();
  mem.value = String(store.get('mem.' + p, '') || '');
  const run = sessionForRun(p); stopB.disabled = !run; rstB.disabled = !run; dets.forEach((f) => f());
}
export async function run(): Promise<void> {
  const p = activePath(); if (!p) return;
  if (!det || det.path !== p) await detect();
  if (!det) { toast(t('toast.noLang'), 'err'); return; }
  if (det.versionInstalled === false) { void import('./langs').then((m) => m.offerInstall(det!.lang, det!.version)); return; }
  if (!await save()) return; await saveAll();
  const prev = sessionForRun(p); if (prev) await api.kill(prev.id).catch(() => undefined);
  const command = cmd.value.trim() || det.command; const memLimitMB = parseInt(mem.value, 10) || 0;
  try {
    const s = await api.createSession({ kind: 'run', lang: det.lang, cwd: det.cwd, command, memLimitMB, version: det.version, cols: 100, rows: 24 });
    setRun(p, s.id); openSession(s); await refreshSessions(); render();
  } catch (e) { if (e instanceof ApiError && e.status === 409) handleSessionErr(e, det.lang, det.version); else toast(errText(e), 'err'); }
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
  langEl.addEventListener('change', () => { const p = activePath(); if (p) { store.set('lang.' + p, langEl.value); try { localStorage.removeItem('pg.' + cmdKey(p)); } catch { /* */ } try { localStorage.removeItem('pg.ver.' + p); } catch { /* */ } void detect(langEl.value); } });
  verEl = h('select', { class: 'rb-ver', 'aria-label': t('run.version'), title: t('run.verTitle') }); srcEl = h('span', { class: 'rb-src dim' });
  verEl.addEventListener('change', () => { const p = activePath(); if (p) { store.set('ver.' + p, verEl.value); void detect(undefined, verEl.value); } });
  pinB = h('button', { class: 'rb-pin', title: t('run.useProjectTitle'), onClick: () => { if (verEl.value) void saveProject(verEl.value); } }, icon('pin', 13), ' ' + t('run.useProject'));
  instB = h('button', { class: 'primary rb-inst', onClick: () => { if (det) void import('./langs').then((m) => m.offerInstall(det!.lang, det!.version)); } });
  cmd = h('input', { class: 'rb-cmd', spellcheck: 'false', 'aria-label': t('run.command'), onKeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') void run(); } });
  const persistCmd = debounce(() => { const p = activePath(); if (!p) return; const v = cmd.value.trim(); if (!v || v === det?.command) try { localStorage.removeItem('pg.' + cmdKey(p)); } catch { /* */ } else store.set(cmdKey(p), v); }, 300);
  cmd.addEventListener('input', persistCmd);
  mem = h('input', { class: 'rb-mem', type: 'number', min: '0', step: '64', placeholder: t('unit.mb'), 'aria-label': t('lang.memLimit'), title: t('run.memTitle') });
  mem.addEventListener('input', () => { const p = activePath(); if (p) store.set('mem.' + p, mem.value); });
  runB = h('button', { class: 'primary rb-run', title: t('run.runTitle'), onClick: () => void run() }, icon('play', 12), ' ' + t('run.run'));
  stopB = h('button', { class: 'danger', title: t('run.stop'), onClick: () => void stop() }, icon('stop', 12), ' ' + t('run.stop'));
  rstB = h('button', { title: t('sess.restart'), onClick: () => void rerun() }, icon('restart', 13));
  bar.append(langEl, verEl, srcEl, pinB, instB, cmd, mem, runB, stopB, rstB);
  onEditor('active', () => void detect()); on('sessions', () => { if (activePath()) { const p = activePath()!; const r = sessionForRun(p); stopB.disabled = !r; rstB.disabled = !r; } }); on('langs', render);
  void detect();
}
