import { useExtCss } from './ext-css';
import { Terminal, type ITheme, type ILink } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import xtermCss from './xterm.xcss';

document.head.append(Object.assign(document.createElement('style'), { textContent: xtermCss }));
import type { SearchAddon } from '@xterm/addon-search';
import { api, wsUrl } from './api';
import { on } from './state';
import { tx } from './i18n-x';
import { h, icon, contextMenu, toast, basename, dirname, join } from './util';
import { openFile } from './editor';

useExtCss();
/** Resolved color of a token as [r,g,b,a]: custom properties may hold color-mix(), which xterm cannot parse as is. */
let probe: HTMLElement | null = null;
function tokenRgba(name: string): [number, number, number, number] {
  probe ??= document.documentElement.appendChild(Object.assign(document.createElement('i'), { hidden: true }));
  probe.style.color = ''; probe.style.color = `var(${name})`;
  const c = getComputedStyle(probe).color; const n = c.match(/-?\d*\.?\d+(?:e-?\d+)?/g)?.map(Number) ?? [0, 0, 0];
  const k = c.startsWith('color(') ? 255 : 1; return [Math.round(n[0] * k), Math.round(n[1] * k), Math.round(n[2] * k), n[3] ?? 1];
}
const css = (name: string): string => { const [r, g, b, a] = tokenRgba(name); return a < 1 ? `rgba(${r},${g},${b},${+a.toFixed(3)})` : '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join(''); };
/** xterm theme from the CSS tokens (re-read on appearance and accent changes). */
export function termTheme(): ITheme {
  const v = css; const ansi = ['--t0', '--t1', '--t2', '--t3', '--t4', '--t5', '--t6', '--t7'].map(v);
  return { background: v('--term-bg'), foreground: v('--term-fg'), cursor: v('--accent'), cursorAccent: v('--term-bg'), selectionBackground: v('--sel'), selectionInactiveBackground: v('--sel-blur'),
    black: ansi[0], red: ansi[1], green: ansi[2], yellow: ansi[3], blue: ansi[4], magenta: ansi[5], cyan: ansi[6], white: ansi[7],
    brightBlack: v('--t8'), brightRed: ansi[1], brightGreen: ansi[2], brightYellow: ansi[3], brightBlue: ansi[4], brightMagenta: ansi[5], brightCyan: ansi[6], brightWhite: v('--term-fg') };
}
const termFont = () => getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'ui-monospace, Menlo, Consolas, monospace';
const hex = (n: string) => { const [r, g, b] = tokenRgba(n); return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join(''); };
const enc = new TextEncoder();

/** xterm bound to a session websocket, with auto-reconnect and lazy fit. */
export class SessionTerm {
  readonly el = document.createElement('div');
  private term: Terminal; private fit = new FitAddon(); private ws: WebSocket | null = null;
  private shown = false; private disposed = false; private done = false; private retry?: number; private delay = 300; private ro: ResizeObserver;
  private gl: { dispose(): void } | null = null; private offTheme: () => void; private pendingFit = false;
  constructor(public readonly sid: string, private cwd: string, private onExit: (state: string, code: number) => void, private onConn: (ok: boolean) => void) {
    this.el.className = 'term-el';
    this.term = new Terminal({ scrollback: 5000, fontFamily: termFont(), fontSize: 13, lineHeight: 1.25, cursorBlink: true, allowProposedApi: true, theme: termTheme(), convertEol: false });
    this.term.loadAddon(this.fit); this.term.loadAddon(new WebLinksAddon());
    this.term.open(this.el);
    this.term.attachCustomKeyEventHandler((e) => this.key(e));
    this.el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.menu(e.clientX, e.clientY); });
    this.term.registerLinkProvider({ provideLinks: (y, cb) => cb(this.fileLinks(y)) });
    this.term.onData((d) => this.send(enc.encode(d)));
    this.term.onBinary((d) => this.send(Uint8Array.from(d, (c) => c.charCodeAt(0))));
    this.term.onResize(({ cols, rows }) => { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'resize', cols, rows })); });
    this.ro = new ResizeObserver(() => { if (this.shown && !this.pendingFit) { this.pendingFit = true; requestAnimationFrame(() => { this.pendingFit = false; this.doFit(); }); } });
    this.ro.observe(this.el);
    const retheme = () => { this.term.options.theme = termTheme(); this.term.options.fontFamily = termFont(); };
    const offState = on('theme', retheme);
    // the accent changes without a 'theme' event: watch the attributes that carry both
    const mo = new MutationObserver(retheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    this.offTheme = () => { offState(); mo.disconnect(); };
    this.connect();
  }
  get cols() { return this.term.cols; } get rows() { return this.term.rows; }
  private send(d: Uint8Array<ArrayBuffer>): void { if (this.ws?.readyState === 1) this.ws.send(d); }
  private doFit(): void {
    if (this.disposed || !this.shown || !this.el.clientWidth) return;
    try { this.fit.fit(); } catch { /* not laid out yet */ }
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'resize', cols: this.term.cols, rows: this.term.rows }));
  }
  setVisible(v: boolean): void {
    if (v === this.shown) return; this.shown = v;
    if (v) { this.doFit(); void this.attachGl(); } else { this.gl?.dispose(); this.gl = null; }
  }
  private async attachGl(): Promise<void> {
    try {
      const { WebglAddon } = await import('@xterm/addon-webgl'); if (!this.shown || this.disposed || this.gl) return;
      const a = new WebglAddon(); a.onContextLoss(() => { a.dispose(); this.gl = null; }); this.term.loadAddon(a); this.gl = a;
    } catch { this.gl = null; /* canvas/DOM renderer fallback */ }
  }
  focus(): void { this.term.focus(); }
  clear(): void { this.term.clear(); }

  // --- clipboard -------------------------------------------------------------------------
  private copy(): void { const s = this.term.getSelection(); if (s) void navigator.clipboard?.writeText(s).catch(() => toast(tx('tm.clipDenied'), 'err')); }
  private paste(): void { void navigator.clipboard?.readText().then((x) => { if (x) this.term.paste(x); }).catch(() => toast(tx('tm.clipDenied'), 'err')); }
  private key(e: KeyboardEvent): boolean {
    if (e.type !== 'keydown') return true; const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
    if (mod && !e.shiftKey && !e.altKey && k === 'f') { e.preventDefault(); void this.openSearch(); return false; }
    if (mod && e.shiftKey && k === 'c') { e.preventDefault(); this.copy(); return false; }
    if (mod && e.shiftKey && k === 'v') { e.preventDefault(); this.paste(); return false; }
    return true;
  }
  private menu(x: number, y: number): void {
    contextMenu(x, y, [...(this.term.hasSelection() ? [{ label: tx('tm.copy'), run: () => this.copy() }] : []),
      { label: tx('tm.paste'), run: () => this.paste() }, { label: tx('tm.selectAll'), run: () => this.term.selectAll() },
      { label: '', sep: true, run: () => undefined }, { label: tx('tm.find'), run: () => void this.openSearch() }, { label: tx('tm.clear'), run: () => this.term.clear() }]);
  }

  // --- search (addon loaded on first use) ------------------------------------------------
  private sa: SearchAddon | null = null; private bar: HTMLElement | null = null; private sInput!: HTMLInputElement; private sCount!: HTMLElement; private sCase = false; private sRe = false;
  private async openSearch(): Promise<void> {
    if (!this.sa) {
      const { SearchAddon } = await import('@xterm/addon-search'); if (this.disposed) return; this.sa = new SearchAddon(); this.term.loadAddon(this.sa);
      this.sa.onDidChangeResults(({ resultIndex, resultCount }) => { this.sCount.textContent = !this.sInput.value ? '' : resultCount ? tx('tm.matches', { i: resultIndex + 1, n: resultCount }) : tx('tm.noMatch'); this.sCount.classList.toggle('none', !!this.sInput.value && !resultCount); });
      this.buildBar();
    }
    this.bar!.classList.remove('hidden'); this.sInput.focus(); this.sInput.select();
  }
  private find(dir: 1 | -1, incremental = false): void {
    const q = this.sInput.value; if (!q) { this.sa?.clearDecorations(); this.sCount.textContent = ''; return; }
    const o = { caseSensitive: this.sCase, regex: this.sRe, incremental, decorations: { matchOverviewRuler: hex('--label-3'), activeMatchColorOverviewRuler: hex('--accent'), matchBackground: hex('--match-bd'), activeMatchBackground: hex('--warn') } };
    if (dir > 0) this.sa!.findNext(q, o); else this.sa!.findPrevious(q, o);
  }
  private closeSearch(): void { this.bar?.classList.add('hidden'); this.sa?.clearDecorations(); this.term.focus(); }
  private buildBar(): void {
    const tog = (txt: string, title: string, get: () => boolean, set: (v: boolean) => void) => { const b = h('button', { class: 'icon-btn sm tsb-t', type: 'button', title, 'aria-label': title, 'aria-pressed': 'false' }, txt);
      b.addEventListener('click', () => { set(!get()); b.setAttribute('aria-pressed', String(get())); this.find(1); this.sInput.focus(); }); return b; };
    this.sInput = h('input', { class: 'tsb-in', placeholder: tx('tm.findPh'), 'aria-label': tx('tm.findAria'), spellcheck: 'false' });
    this.sCount = h('span', { class: 'tsb-n dim' });
    this.sInput.addEventListener('input', () => this.find(1, true));
    this.sInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); this.find(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.preventDefault(); this.closeSearch(); } });
    const ib = (n: string, title: string, f: () => void) => h('button', { class: 'icon-btn sm', type: 'button', title, 'aria-label': title, onClick: f }, icon(n, 13));
    this.bar = h('div', { class: 'tsb', role: 'search' }, this.sInput, tog('Aa', tx('tm.case'), () => this.sCase, (v) => { this.sCase = v; }), tog('.*', tx('tm.regex'), () => this.sRe, (v) => { this.sRe = v; }), this.sCount,
      ib('up', tx('tm.prev'), () => this.find(-1)), ib('down', tx('tm.next'), () => this.find(1)), ib('x', tx('tm.closeFind'), () => this.closeSearch()));
    this.el.append(this.bar);
  }

  // --- file:line:col links ---------------------------------------------------------------
  private fileLinks(y: number): ILink[] {
    const line = this.term.buffer.active.getLine(y - 1)?.translateToString(true); if (!line) return [];
    const out: ILink[] = []; const re = /(?:^|[\s("'\[=])((?:\.{0,2}\/)?(?:[\w.@+~-]+\/)*[\w.@+-]*\.[A-Za-z0-9_+-]+):(\d+)(?::(\d+))?/g; let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      const path = m[1]; const text = m[0].slice(m[0].indexOf(path)); const start = m.index + m[0].indexOf(path);
      out.push({ range: { start: { x: start + 1, y }, end: { x: start + text.length, y } }, text, decorations: { underline: true, pointerCursor: true },
        activate: () => void this.openAt(path, +m![2], m![3] ? +m![3] : 1) });
    }
    return out;
  }
  /** Resolve a path printed by a tool (relative to the session cwd, or absolute inside the container) to a workspace file. */
  private async openAt(raw: string, line: number, col: number): Promise<void> {
    const norm = (p: string) => { const o: string[] = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') o.pop(); else o.push(s); } return o.join('/'); };
    const cands: string[] = [];
    if (raw.startsWith('/')) { const parts = norm(raw).split('/'); for (let i = 0; i < Math.min(parts.length, 4); i++) cands.push(parts.slice(i).join('/')); }
    else cands.push(norm(join(this.cwd, raw)), norm(raw));
    for (const c of [...new Set(cands)]) {
      try { const es = await api.list(dirname(c)); if (es.some((e) => !e.dir && e.name === basename(c))) { await openFile(c, line, col); return; } } catch { /* try next */ }
    }
    toast(tx('tm.fileMissing', { path: raw }), 'err');
  }
  private connect(): void {
    if (this.disposed || this.done) return;
    const ws = this.ws = new WebSocket(wsUrl(`/_/ws/sessions/${this.sid}`)); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.delay = 300; this.term.reset(); this.onConn(true); if (this.shown) this.doFit(); };
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') {
        try { const m = JSON.parse(e.data) as { type: string; state: string; exitCode: number };
          if (m.type === 'exit') { this.done = true; this.onExit(m.state, m.exitCode); } } catch { /* ignore */ }
      } else this.term.write(new Uint8Array(e.data as ArrayBuffer));
    };
    ws.onclose = () => { if (this.ws === ws) this.ws = null; if (this.disposed) return; this.onConn(false);
      if (!this.done) { this.retry = window.setTimeout(() => { if (!document.hidden) this.connect(); else document.addEventListener('visibilitychange', () => this.connect(), { once: true }); }, this.delay); this.delay = Math.min(this.delay * 2, 5000); } };
    ws.onerror = () => ws.close();
  }
  /** mark finished externally (state poll says not running) so we stop reconnecting after buffer replay */
  markDone(): void { this.done = true; }
  dispose(): void {
    this.disposed = true; clearTimeout(this.retry); this.ro.disconnect(); this.offTheme(); this.gl?.dispose();
    if (this.ws) { this.ws.onclose = null; this.ws.close(); } this.term.dispose(); this.el.remove();
  }
}
