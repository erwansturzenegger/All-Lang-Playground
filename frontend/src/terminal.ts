import { Terminal, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { wsUrl } from './api';
import { on } from './state';

export function termTheme(): ITheme {
  const c = getComputedStyle(document.documentElement); const v = (n: string) => c.getPropertyValue(n).trim();
  return { background: v('--term-bg'), foreground: v('--term-fg'), cursor: v('--accent'), selectionBackground: v('--sel'),
    black: v('--t0'), red: v('--t1'), green: v('--t2'), yellow: v('--t3'), blue: v('--t4'), magenta: v('--t5'), cyan: v('--t6'), white: v('--t7'),
    brightBlack: v('--t8'), brightRed: v('--t1'), brightGreen: v('--t2'), brightYellow: v('--t3'), brightBlue: v('--t4'), brightMagenta: v('--t5'), brightCyan: v('--t6'), brightWhite: v('--fg') };
}
export const TERM_FONT = 'ui-monospace, "JetBrains Mono", "Cascadia Code", Menlo, monospace';
const enc = new TextEncoder();

/** xterm bound to a session websocket, with auto-reconnect and lazy fit. */
export class SessionTerm {
  readonly el = document.createElement('div');
  private term: Terminal; private fit = new FitAddon(); private ws: WebSocket | null = null;
  private shown = false; private disposed = false; private done = false; private retry?: number; private delay = 300; private ro: ResizeObserver;
  private gl: { dispose(): void } | null = null; private offTheme: () => void; private pendingFit = false;
  constructor(public readonly sid: string, private onExit: (state: string, code: number) => void, private onConn: (ok: boolean) => void) {
    this.el.className = 'term-el';
    this.term = new Terminal({ scrollback: 5000, fontFamily: TERM_FONT, fontSize: 13, cursorBlink: true, allowProposedApi: true, theme: termTheme(), convertEol: false });
    this.term.loadAddon(this.fit); this.term.loadAddon(new WebLinksAddon());
    this.term.open(this.el);
    this.term.onData((d) => this.send(enc.encode(d)));
    this.term.onBinary((d) => this.send(Uint8Array.from(d, (c) => c.charCodeAt(0))));
    this.term.onResize(({ cols, rows }) => { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'resize', cols, rows })); });
    this.ro = new ResizeObserver(() => { if (this.shown && !this.pendingFit) { this.pendingFit = true; requestAnimationFrame(() => { this.pendingFit = false; this.doFit(); }); } });
    this.ro.observe(this.el);
    this.offTheme = on('theme', () => { this.term.options.theme = termTheme(); });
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
