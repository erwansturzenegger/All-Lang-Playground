// The debugger: a DAP session driven from the "Run and debug" panel. Loaded on demand.
import { useExtCss } from '../ext-css';
import { api, wsUrl, errText, ApiError } from '../api';
import { Dap, type DapMessage } from '../dap';
import { t } from '../i18n';
import { tx } from '../i18n-x';
import { h, icon, iconBtn, toast, store, basename } from '../util';
import { refreshSessions, langName } from '../state';
import { openFile, save, saveAll } from '../editor';
import { showPanel } from '../layout';
import { openSession, handleSessionErr, sessionForRun, setRun } from './bottom';
import { breakpointsOf, breakpointFiles, onBreakpoints, setBreakpoints, showExec, setHoverProvider, type Bp } from '../breakpoints';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
interface Frame { id: number; name: string; line: number; column: number; presentationHint?: string; source?: { path?: string; name?: string; presentationHint?: string } }
interface Thread { id: number; name: string }
interface Var { name: string; value: string; type?: string; variablesReference: number; evaluateName?: string }
export interface DebugTarget { path: string; lang: string; version?: string; memLimitMB?: number }

const WS = '/workspace/';
const toAbs = (rel: string) => WS + rel;
const toRel = (abs?: string) => abs && abs.startsWith(WS) ? abs.slice(WS.length) : null;

/** One adapter connection. Some adapters (js-debug) open a child session per debugged process through
 *  the startDebugging reverse request; each child is another connection to the same agent. */
interface Conn { dap: Dap; caps: Any; sent: Set<string>; child: boolean; ready: boolean }
interface Sess {
  root: Conn; conns: Conn[]; active: Conn; lang: string; target: DebugTarget; sessionId: string; state: 'starting' | 'running' | 'paused' | 'ended';
  threads: Thread[]; threadId: number; frames: Frame[]; frameId: number | null; scopes: { name: string; ref: number; expensive?: boolean }[];
  offBp: () => void;
}
let s: Sess | null = null;
const expanded = new Set<string>(); // variable paths open in the tree
const varCache = new Map<number, Var[]>();
let watches: string[] = store.get<string[]>('dbg.watch', []);
let exFilters: Record<string, boolean> = store.get<Record<string, boolean>>('dbg.ex', {});
const consoleLines: { text: string; cls: string }[] = [];
let el: HTMLElement | null = null;
const subs = new Set<() => void>();
/** Runbar and key bindings: notified when the session starts, pauses, resumes or ends. */
export const onDebugState = (f: () => void) => { subs.add(f); };
export const debugState = () => s?.state ?? 'idle';
const changed = () => { render(); subs.forEach((f) => f()); };

function log(text: string, cls = ''): void {
  consoleLines.push({ text, cls }); if (consoleLines.length > 2000) consoleLines.splice(0, 500);
  renderConsole();
}

// ---- lifecycle -------------------------------------------------------------------------------

export async function startDebug(tg: DebugTarget): Promise<void> {
  if (s) await stopDebug();
  if (!await save()) return; await saveAll();
  let det; try { det = await api.detect(tg.path, tg.lang, tg.version, true); } catch (e) { toast(errText(e), 'err'); return; }
  const prev = sessionForRun(tg.path); if (prev) await api.kill(prev.id).catch(() => undefined);
  let r;
  try { r = await api.debugStart({ lang: det.lang, cwd: det.cwd, command: det.command, version: det.version, memLimitMB: tg.memLimitMB, cols: 100, rows: 24 }); }
  catch (e) { if (e instanceof ApiError && e.status === 409) handleSessionErr(e, det.lang, det.version); else toast(errText(e), 'err'); return; }
  setRun(tg.path, r.session.id); openSession(r.session, false); void refreshSessions();
  consoleLines.length = 0; varCache.clear();
  log(tx('dbg.starting', { name: `${langName(det.lang)} ${det.version ?? ''}`.trim(), cmd: r.session.command }), 'dim');
  const root = newConn(r.session.id, false);
  const cur: Sess = s = { root, conns: [root], active: root, lang: det.lang, target: tg, sessionId: r.session.id, state: 'starting', threads: [], threadId: 0, frames: [], frameId: null, scopes: [], offBp: () => undefined };
  cur.offBp = onBreakpoints((p) => { if (s === cur) for (const c of cur.conns) if (c.ready) void sendBreakpoints(c, p); });
  showPanel('debug'); changed();
  try {
    await runConn(cur, root, r.request, r.config);
    if (s === cur && cur.state === 'starting') { cur.state = 'running'; changed(); }
  } catch (e) {
    if (s === cur) { log(errText(e), 'err'); toast(tx('dbg.failed', { err: errText(e) }), 'err'); await stopDebug(); }
  }
}

const newConn = (sessionId: string, child: boolean): Conn => ({ dap: new Dap(wsUrl(`/_/ws/debug/${sessionId}`)), caps: {}, sent: new Set(), child, ready: false });

/** initialize, then attach/launch; breakpoints and exception filters go out once the adapter says initialized. */
async function runConn(cur: Sess, c: Conn, request: string, config: Record<string, unknown>): Promise<void> {
  const dap = c.dap;
  let initialized!: () => void; const init = new Promise<void>((ok) => { initialized = ok; });
  dap.onEvent = (m) => { if (s === cur) onEvent(cur, c, m, initialized); };
  dap.onRequest = (m) => {
    if (m.command !== 'startDebugging' || s !== cur) return null;
    const a = m.arguments ?? {}; const child = newConn(cur.sessionId, true);
    cur.conns.push(child); cur.active = child;
    void runConn(cur, child, a.request ?? 'launch', a.configuration ?? {}).catch((e: unknown) => log(errText(e), 'err'));
    return Promise.resolve({});
  };
  dap.onClose = (reason) => { if (s !== cur) return; if (!c.child) { if (reason) log(reason, 'err'); end(); } else dropConn(cur, c); };
  await dap.opened;
  c.caps = await dap.request('initialize', { clientID: 'alllang', clientName: 'All-Lang Playground', adapterID: (config.type as string | undefined) ?? cur.lang, pathFormat: 'path',
    linesStartAt1: true, columnsStartAt1: true, supportsVariableType: true, supportsVariablePaging: false, supportsRunInTerminalRequest: false,
    supportsStartDebuggingRequest: true, supportsProgressReporting: false, locale: document.documentElement.lang || 'en' }, 70000);
  // some adapters (js-debug) read the request kind from the arguments, as VS Code sends it
  const attach = dap.request(request, { request, ...config }, 70000);
  await Promise.race([init, attach]);
  for (const p of breakpointFiles()) await sendBreakpoints(c, p);
  await sendExceptionFilters(c);
  c.ready = true;
  if (c.caps.supportsConfigurationDoneRequest) await dap.request('configurationDone');
  await attach;
}

function dropConn(cur: Sess, c: Conn): void {
  cur.conns = cur.conns.filter((x) => x !== c); c.dap.close();
  if (cur.active === c) { cur.active = cur.conns[cur.conns.length - 1] ?? cur.root; if (cur.state === 'paused') resumed(); else changed(); }
}

async function sendBreakpoints(c: Conn, path: string): Promise<void> {
  const list = breakpointsOf(path); const on = list.filter((b) => !b.disabled);
  if (!on.length && !c.sent.has(path)) return;
  c.sent.add(path);
  try {
    const res = await c.dap.request<{ breakpoints: { verified: boolean; line?: number; message?: string }[] }>('setBreakpoints', {
      source: { path: toAbs(path), name: basename(path) }, lines: on.map((b) => b.line),
      breakpoints: on.map((b) => ({ line: b.line, ...(b.condition ? { condition: b.condition } : {}), ...(b.hitCondition ? { hitCondition: b.hitCondition } : {}), ...(b.logMessage ? { logMessage: b.logMessage } : {}) })),
    });
    const now = breakpointsOf(path); if (now.length !== list.length) return; // edited meanwhile: the next call marks them
    let i = 0;
    setBreakpoints(path, now.map((b) => b.disabled ? b : { ...b, verified: res.breakpoints?.[i++]?.verified ?? true }), false); render();
  } catch (e) { log(`${path}: ${errText(e)}`, 'err'); }
}

async function sendExceptionFilters(c: Conn): Promise<void> {
  const fs: { filter: string; default?: boolean }[] = c.caps.exceptionBreakpointFilters ?? []; if (!fs.length) return;
  await c.dap.request('setExceptionBreakpoints', { filters: fs.filter((f) => exFilters[f.filter] ?? !!f.default).map((f) => f.filter) }).catch((e: unknown) => log(errText(e), 'err'));
}

function onEvent(cur: Sess, c: Conn, m: DapMessage, initialized: () => void): void {
  const b = m.body ?? {};
  switch (m.event) {
    case 'initialized': initialized(); break;
    case 'stopped': cur.active = c; void paused(b.threadId ?? cur.threadId, b.reason, b.description ?? b.text); break;
    case 'continued': if (c === cur.active && (b.allThreadsContinued !== false || b.threadId === cur.threadId)) resumed(); break;
    case 'output': if (b.category !== 'telemetry' && b.output) log(String(b.output).replace(/\n$/, ''), b.category === 'stderr' ? 'err' : b.category === 'console' ? 'dim' : ''); break;
    case 'breakpoint': { // the adapter bound (or moved) a breakpoint after the fact
      const bp = b.breakpoint ?? {}; const rel = toRel(bp.source?.path);
      if (rel && bp.line && b.reason === 'changed') { const l = breakpointsOf(rel); if (l.some((x) => x.line === bp.line && x.verified !== !!bp.verified)) { setBreakpoints(rel, l.map((x) => x.line === bp.line ? { ...x, verified: !!bp.verified } : x), false); render(); } }
      break;
    }
    case 'exited': log(tx('dbg.exited', { code: b.exitCode ?? '?' }), 'dim'); break;
    case 'terminated': if (c.child) dropConn(cur, c); else end(); break;
    default: break;
  }
}

function resumed(): void {
  showAllFrames = false;
  if (!s) return; s.state = 'running'; s.frames = []; s.frameId = null; s.scopes = []; varCache.clear();
  showExec(null); setHoverProvider(null); changed();
}

async function paused(threadId: number, reason?: string, desc?: string): Promise<void> {
  const cur = s; if (!cur) return;
  cur.state = 'paused'; cur.threadId = threadId; varCache.clear();
  try {
    const th = await cur.active.dap.request<{ threads: Thread[] }>('threads'); cur.threads = th.threads ?? [];
    const st = await cur.active.dap.request<{ stackFrames: Frame[] }>('stackTrace', { threadId, startFrame: 0, levels: 64 });
    cur.frames = st.stackFrames ?? [];
  } catch (e) { log(errText(e), 'err'); }
  if (reason === 'exception') log(tx('dbg.exception', { msg: desc ?? '' }), 'err');
  setHoverProvider(async (expr) => {
    if (s !== cur || cur.state !== 'paused') return null;
    try { const r = await cur.active.dap.request<{ result: string }>('evaluate', { expression: expr, frameId: cur.frameId ?? undefined, context: 'hover' }, 5000); return r.result; } catch { return null; }
  });
  const top = cur.frames.find((f) => toRel(f.source?.path)) ?? cur.frames[0];
  await selectFrame(top ?? null, true);
}

async function selectFrame(f: Frame | null, reveal: boolean): Promise<void> {
  const cur = s; if (!cur) return;
  cur.frameId = f?.id ?? null; cur.scopes = []; varCache.clear();
  if (f) {
    try { const sc = await cur.active.dap.request<{ scopes: { name: string; variablesReference: number; expensive?: boolean }[] }>('scopes', { frameId: f.id });
      cur.scopes = (sc.scopes ?? []).map((x) => ({ name: x.name, ref: x.variablesReference, expensive: x.expensive })); } catch (e) { log(errText(e), 'err'); }
    for (const sc of cur.scopes) if (!sc.expensive) { await loadVars(sc.ref); if (!expanded.has('s:' + sc.name) && !expanded.has('-s:' + sc.name)) expanded.add('s:' + sc.name); }
    const rel = toRel(f.source?.path);
    if (rel) { if (reveal) await openFile(rel, f.line, f.column); showExec(rel, f.line); } else showExec(null);
  } else showExec(null);
  await evalWatches();
  changed();
}

async function loadVars(ref: number): Promise<Var[]> {
  if (!s || !ref) return []; const hit = varCache.get(ref); if (hit) return hit;
  try { const r = await s.active.dap.request<{ variables: Var[] }>('variables', { variablesReference: ref }); varCache.set(ref, r.variables ?? []); return r.variables ?? []; }
  catch (e) { log(errText(e), 'err'); return []; }
}

const watchVals = new Map<string, { value: string; ref: number; err?: boolean }>();
async function evalWatches(): Promise<void> {
  watchVals.clear(); const cur = s; if (!cur || cur.state !== 'paused') return;
  for (const w of watches) {
    try { const r = await cur.active.dap.request<{ result: string; variablesReference: number }>('evaluate', { expression: w, frameId: cur.frameId ?? undefined, context: 'watch' }, 10000);
      watchVals.set(w, { value: r.result, ref: r.variablesReference ?? 0 }); } catch (e) { watchVals.set(w, { value: errText(e), ref: 0, err: true }); }
  }
}

function end(): void {
  const cur = s; if (!cur) return;
  cur.offBp(); s = null; showExec(null); setHoverProvider(null); varCache.clear(); watchVals.clear();
  for (const f of breakpointFiles()) setBreakpoints(f, breakpointsOf(f).map(({ verified: _v, ...b }) => b), false);
  log(tx('dbg.ended'), 'dim'); for (const c of cur.conns) c.dap.close(); void refreshSessions(); changed();
}

export async function stopDebug(): Promise<void> {
  const cur = s; if (!cur) return;
  try { await cur.root.dap.request('disconnect', { terminateDebuggee: true, restart: false }, 3000); } catch { /* the program may already be gone */ }
  await api.kill(cur.sessionId).catch(() => undefined);
  if (s === cur) end();
}
export async function restartDebug(): Promise<void> { const tg = s?.target; if (!tg) return; await stopDebug(); await startDebug(tg); }

/** Toolbar and keys: continue, pause, step over/into/out. */
export async function control(cmd: 'continue' | 'pause' | 'next' | 'stepIn' | 'stepOut'): Promise<void> {
  const cur = s; if (!cur) return;
  if (cmd === 'pause' ? cur.state !== 'running' : cur.state !== 'paused') return;
  try { await cur.active.dap.request(cmd, { threadId: cur.threadId || cur.threads[0]?.id || 1 }); if (cmd !== 'pause') resumed(); } catch (e) { log(errText(e), 'err'); }
}

async function setVar(parentRef: number, v: Var, value: string): Promise<void> {
  const cur = s; if (!cur) return;
  try {
    const c = cur.active;
    if (c.caps.supportsSetVariable !== false && parentRef) {
      const r = await c.dap.request<{ value: string; variablesReference?: number }>('setVariable', { variablesReference: parentRef, name: v.name, value });
      v.value = r.value; v.variablesReference = r.variablesReference ?? v.variablesReference;
    } else if (c.caps.supportsSetExpression && v.evaluateName) {
      const r = await c.dap.request<{ value: string }>('setExpression', { expression: v.evaluateName, value, frameId: cur.frameId ?? undefined }); v.value = r.value;
    } else { toast(tx('dbg.noSet'), 'err'); return; }
    varCache.clear(); await selectFrame(cur.frames.find((f) => f.id === cur.frameId) ?? null, false);
  } catch (e) { toast(errText(e), 'err'); }
}

async function repl(expr: string): Promise<void> {
  const cur = s; if (!cur) { log(tx('dbg.notRunning'), 'err'); return; }
  log('› ' + expr, 'in');
  try { const r = await cur.active.dap.request<{ result: string }>('evaluate', { expression: expr, frameId: cur.frameId ?? undefined, context: 'repl' }, 20000); if (r.result) log(r.result); }
  catch (e) { log(errText(e), 'err'); }
  if (cur.state === 'paused') { varCache.clear(); await selectFrame(cur.frames.find((f) => f.id === cur.frameId) ?? null, false); }
}

// ---- view ------------------------------------------------------------------------------------

let body: HTMLElement, bar: HTMLElement, stateEl: HTMLElement, consoleEl: HTMLElement;
const collapsed = new Set<string>(store.get<string[]>('dbg.closed', []));

function section(id: string, title: string, content: HTMLElement[], actions: HTMLElement[] = []): HTMLElement {
  const open = !collapsed.has(id);
  const head = h('div', { class: 'dbg-sh', role: 'button', tabindex: '0', 'aria-expanded': String(open) },
    h('span', { class: 'tw' + (open ? ' open' : '') }, icon('chev', 12)), h('span', { class: 'grow' }, title), ...actions);
  const toggle = () => { if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id); store.set('dbg.closed', [...collapsed]); render(); };
  head.addEventListener('click', (e) => { if (!(e.target as Element).closest('.ib')) toggle(); });
  head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  return h('div', { class: 'dbg-sec' }, head, open ? h('div', { class: 'dbg-sb' }, ...content) : null);
}

function valueEl(v: { value: string; type?: string }, onEdit?: (val: string) => void): HTMLElement {
  const span = h('span', { class: 'dv-val', title: v.type ? `${v.type}: ${v.value}` : v.value }, v.value);
  if (onEdit) {
    span.classList.add('editable'); span.title += '\n' + tx('dbg.editHint');
    span.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const inp = h('input', { class: 'dv-edit', value: v.value, spellcheck: 'false', 'aria-label': tx('dbg.newValue') });
      const done = (ok: boolean) => { if (ok && inp.value !== v.value) onEdit(inp.value); else inp.replaceWith(span); };
      inp.addEventListener('keydown', (k) => { if (k.key === 'Enter') done(true); else if (k.key === 'Escape') done(false); k.stopPropagation(); });
      inp.addEventListener('blur', () => done(false));
      span.replaceWith(inp); inp.focus(); inp.select();
    });
  }
  return span;
}

function varTree(ref: number, path: string, depth: number, out: HTMLElement[]): void {
  const vars = varCache.get(ref); if (!vars) { void loadVars(ref).then(render); out.push(h('div', { class: 'dv dim', style: `padding-left:${12 + depth * 12}px` }, '…')); return; }
  for (const v of vars) {
    const key = path + '/' + v.name; const open = expanded.has(key); const can = v.variablesReference > 0;
    const row = h('div', { class: 'dv', style: `padding-left:${12 + depth * 12}px`, role: 'treeitem', 'aria-expanded': can ? String(open) : null },
      h('span', { class: 'tw' + (open ? ' open' : '') + (can ? '' : ' leaf') }, icon('chev', 11)),
      h('span', { class: 'dv-name' }, v.name), h('span', { class: 'dim' }, ': '),
      valueEl(v, s?.state === 'paused' ? (val) => void setVar(ref, v, val) : undefined));
    if (can) row.addEventListener('click', () => { if (open) expanded.delete(key); else expanded.add(key); render(); });
    out.push(row);
    if (can && open) varTree(v.variablesReference, key, depth + 1, out);
  }
  if (!vars.length) out.push(h('div', { class: 'dv dim', style: `padding-left:${24 + depth * 12}px` }, tx('dbg.noVars')));
}

function variablesView(): HTMLElement[] {
  if (!s || s.state !== 'paused') return [h('div', { class: 'empty' }, tx(s ? 'dbg.notPaused' : 'dbg.notRunning'))];
  const out: HTMLElement[] = [];
  for (const sc of s.scopes) {
    const key = 's:' + sc.name; const open = expanded.has(key);
    const row = h('div', { class: 'dv dv-scope', role: 'treeitem', 'aria-expanded': String(open) }, h('span', { class: 'tw' + (open ? ' open' : '') }, icon('chev', 11)), h('b', null, sc.name));
    row.addEventListener('click', () => { if (open) { expanded.delete(key); expanded.add('-' + key); } else { expanded.add(key); expanded.delete('-' + key); } render(); });
    out.push(row); if (open) varTree(sc.ref, key, 1, out);
  }
  return out.length ? out : [h('div', { class: 'empty' }, tx('dbg.noVars'))];
}

function watchView(): HTMLElement[] {
  const rows: HTMLElement[] = watches.map((w, i) => {
    const r = watchVals.get(w); const key = 'w:' + w; const open = expanded.has(key);
    const row = h('div', { class: 'dv' }, h('span', { class: 'tw' + (open ? ' open' : '') + (r?.ref ? '' : ' leaf') }, icon('chev', 11)),
      h('span', { class: 'dv-name' }, w), h('span', { class: 'dim' }, ': '),
      r ? h('span', { class: 'dv-val' + (r.err ? ' err' : ''), title: r.value }, r.value) : h('span', { class: 'dim' }, s?.state === 'paused' ? '…' : tx('dbg.notAvailable')),
      iconBtn('x', tx('dbg.removeWatch'), (e) => { e.stopPropagation(); watches.splice(i, 1); store.set('dbg.watch', watches); render(); }, 'dv-x'));
    if (r?.ref) row.addEventListener('click', () => { if (open) expanded.delete(key); else expanded.add(key); render(); });
    const out = [row]; if (r?.ref && open) varTree(r.ref, key, 1, out);
    return out;
  }).flat();
  const inp = h('input', { class: 'dbg-in', placeholder: tx('dbg.addWatchPh'), spellcheck: 'false', 'aria-label': tx('dbg.addWatch') });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) { watches.push(inp.value.trim()); store.set('dbg.watch', watches); void evalWatches().then(render); } });
  return [...rows, inp];
}

function stackView(): HTMLElement[] {
  if (!s || s.state !== 'paused' || !s.frames.length) return [h('div', { class: 'empty' }, tx(s ? 'dbg.notPaused' : 'dbg.notRunning'))];
  const cur = s; const th = cur.threads.find((x) => x.id === cur.threadId);
  const out: HTMLElement[] = cur.threads.length > 1 && th ? [h('div', { class: 'dv dim' }, th.name)] : [];
  // frames outside the workspace (runtime internals, libraries) fold into one row, as in VS Code
  const minor = (f: Frame) => f.presentationHint === 'subtle' || f.presentationHint === 'label' || f.source?.presentationHint === 'deemphasize' || !toRel(f.source?.path);
  let i = 0;
  while (i < cur.frames.length) {
    const f = cur.frames[i];
    if (!showAllFrames && minor(f) && f.id !== cur.frameId) {
      let j = i; while (j < cur.frames.length && minor(cur.frames[j]) && cur.frames[j].id !== cur.frameId) j++;
      if (j - i > 1) {
        const n = j - i;
        const more = h('div', { class: 'dframe more', role: 'button', tabindex: '0' }, h('span', { class: 'dim' }, tx('dbg.moreFrames', { n })));
        const open = () => { showAllFrames = true; render(); };
        more.addEventListener('click', open); more.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
        out.push(more); i = j; continue;
      }
    }
    if (f.presentationHint === 'label') { out.push(h('div', { class: 'dframe label dim' }, f.name)); i++; continue; }
    const rel = toRel(f.source?.path);
    const where = `${basename(f.source?.path ?? f.source?.name ?? '')}:${f.line}`;
    const row = h('div', { class: 'dframe' + (f.id === cur.frameId ? ' on' : '') + (rel ? '' : ' ext'), role: 'button', tabindex: '0', title: `${f.source?.path ?? ''}:${f.line}` },
      h('span', { class: 'df-name' }, f.name), h('span', { class: 'df-loc dim' }, where));
    const go = () => void selectFrame(f, true);
    row.addEventListener('click', go); row.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    out.push(row); i++;
  }
  return out;
}
let showAllFrames = false;

function breakpointsView(): HTMLElement[] {
  const out: HTMLElement[] = [];
  const fs: { filter: string; label: string; default?: boolean; description?: string }[] = s?.active.caps.exceptionBreakpointFilters ?? [];
  for (const f of fs) {
    const cb = h('input', { type: 'checkbox', checked: exFilters[f.filter] ?? !!f.default });
    cb.addEventListener('change', () => { exFilters[f.filter] = cb.checked; store.set('dbg.ex', exFilters); if (s) for (const c of s.conns) if (c.ready) void sendExceptionFilters(c); });
    out.push(h('label', { class: 'dbp', title: f.description ?? '' }, cb, h('span', null, f.label)));
  }
  for (const p of breakpointFiles()) for (const b of breakpointsOf(p)) {
    const cb = h('input', { type: 'checkbox', checked: !b.disabled, 'aria-label': tx('dbg.enabled') });
    cb.addEventListener('change', () => setBreakpoints(p, breakpointsOf(p).map((x): Bp => x.line === b.line ? { ...x, disabled: cb.checked ? undefined : true } : x)));
    const detail = b.logMessage ? tx('dbg.logDetail', { msg: b.logMessage }) : b.condition ? tx('dbg.condDetail', { cond: b.condition }) : b.hitCondition ? tx('dbg.hitDetail', { n: b.hitCondition }) : '';
    const row = h('div', { class: 'dbp' + (b.verified === false ? ' unverified' : ''), title: b.verified === false ? tx('dbg.unverified') : p },
      cb, h('span', { class: 'cm-bp' + (b.logMessage ? ' log' : b.condition || b.hitCondition ? ' cond' : '') + (b.disabled ? ' off' : '') }),
      h('span', { class: 'grow dbp-loc' }, basename(p), h('span', { class: 'dim' }, ` ${p.includes('/') ? p.slice(0, p.lastIndexOf('/')) + ' ' : ''}`), h('b', null, String(b.line)), detail ? h('span', { class: 'dim' }, ' ' + detail) : null),
      iconBtn('x', tx('dbg.removeBp'), (e) => { e.stopPropagation(); setBreakpoints(p, breakpointsOf(p).filter((x) => x.line !== b.line)); render(); }, 'dv-x'));
    row.addEventListener('click', (e) => { if ((e.target as Element).closest('input,.ib')) return; void openFile(p, b.line, 1); });
    out.push(row);
  }
  return out.length ? out : [h('div', { class: 'empty' }, tx('dbg.noBps'))];
}

function renderConsole(): void {
  if (!consoleEl) return;
  const stick = consoleEl.scrollTop + consoleEl.clientHeight >= consoleEl.scrollHeight - 4;
  consoleEl.replaceChildren(...consoleLines.map((l) => h('div', { class: 'dc-line ' + l.cls }, l.text)));
  if (stick) consoleEl.scrollTop = consoleEl.scrollHeight;
}

function render(): void {
  if (!el) return;
  const st = debugState();
  stateEl.textContent = st === 'idle' ? '' : tx(('dbg.st.' + st) as 'dbg.st.running');
  stateEl.className = 'dbg-state ' + st;
  const btn = (ic: string, title: string, f: () => void, on: boolean, cls = '') => { const b = iconBtn(ic, title, f, cls); b.disabled = !on; return b; };
  const paused = st === 'paused', running = st === 'running', live = !!s;
  bar.replaceChildren(
    live ? (paused ? btn('play', tx('dbg.continue'), () => void control('continue'), true, 'ok') : btn('pause', tx('dbg.pause'), () => void control('pause'), running))
      : btn('bug', t('cmd.debug'), () => void import('./runbar').then((m) => m.debug()), true, 'ok'),
    btn('stepover', tx('dbg.stepOver'), () => void control('next'), paused), btn('stepin', tx('dbg.stepIn'), () => void control('stepIn'), paused),
    btn('stepout', tx('dbg.stepOut'), () => void control('stepOut'), paused),
    btn('restart', tx('dbg.restart'), () => void restartDebug(), live), btn('stop', tx('dbg.stop'), () => void stopDebug(), live, 'danger'),
  );
  const replIn = h('input', { class: 'dbg-in', placeholder: tx('dbg.replPh'), spellcheck: 'false', 'aria-label': tx('dbg.repl') });
  replIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && replIn.value.trim()) { const v = replIn.value.trim(); replIn.value = ''; void repl(v); } });
  const ae = document.activeElement as HTMLInputElement | null; const keep = ae?.classList.contains('dbg-in') ? { ph: ae.placeholder, v: ae.value } : null;
  consoleEl = h('div', { class: 'dc', role: 'log' });
  body.replaceChildren(
    section('vars', tx('dbg.variables'), variablesView()),
    section('watch', tx('dbg.watch'), watchView()),
    section('stack', tx('dbg.callStack'), stackView()),
    section('bps', tx('dbg.breakpoints'), breakpointsView(), [iconBtn('trash', tx('dbg.removeAll'), () => { for (const p of breakpointFiles()) setBreakpoints(p, []); render(); })]),
    section('console', tx('dbg.console'), [consoleEl, replIn]),
  );
  renderConsole();
  const back = keep && body.querySelector<HTMLInputElement>(`input[placeholder="${CSS.escape(keep.ph)}"]`); if (back) { back.value = keep.v; back.focus(); }
}

export function mountDebug(root: HTMLElement): void {
  useExtCss();
  el = root;
  stateEl = h('span', { class: 'dbg-state' }); bar = h('div', { class: 'dbg-bar', role: 'toolbar', 'aria-label': tx('dbg.controls') });
  body = h('div', { class: 'dbg-body' });
  root.append(h('div', { class: 'ph' }, h('span', { class: 'grow' }, t('panel.debug').toUpperCase()), stateEl), bar, body);
  onBreakpoints(() => render());
  render();
}
