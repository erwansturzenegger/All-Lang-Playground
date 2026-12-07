// Minimal Debug Adapter Protocol client. The core relays the adapter's raw byte stream over a
// WebSocket; messages are framed with a Content-Length header as in the specification.

export interface DapMessage { seq: number; type: 'request' | 'response' | 'event'; command?: string; event?: string; request_seq?: number;
  success?: boolean; message?: string; body?: any; arguments?: any }

export class DapError extends Error {}

const enc = new TextEncoder(), dec = new TextDecoder();
const HDR_END = [13, 10, 13, 10];

function indexOfSeq(buf: Uint8Array, seq: number[], from = 0): number {
  outer: for (let i = from; i <= buf.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (buf[i + j] !== seq[j]) continue outer;
    return i;
  }
  return -1;
}

/** Splits a byte stream into DAP messages. Exported for tests. */
export class Framer {
  private buf = new Uint8Array(0);
  push(chunk: Uint8Array): DapMessage[] {
    const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
    const out: DapMessage[] = [];
    for (;;) {
      const end = indexOfSeq(this.buf, HDR_END); if (end < 0) break;
      const head = dec.decode(this.buf.subarray(0, end));
      const m = /Content-Length:\s*(\d+)/i.exec(head);
      if (!m) { this.buf = this.buf.subarray(end + 4); continue; } // junk before a header: skip it
      const len = parseInt(m[1], 10), start = end + 4;
      if (this.buf.length < start + len) break;
      const body = dec.decode(this.buf.subarray(start, start + len)); this.buf = this.buf.slice(start + len);
      try { out.push(JSON.parse(body) as DapMessage); } catch { /* malformed message: dropped */ }
    }
    return out;
  }
}
export function frame(msg: object): Uint8Array<ArrayBuffer> {
  const body = enc.encode(JSON.stringify(msg)); const head = enc.encode(`Content-Length: ${body.length}\r\n\r\n`);
  const out = new Uint8Array(head.length + body.length); out.set(head); out.set(body, head.length); return out;
}

export class Dap {
  private ws: WebSocket; private seq = 1; private framer = new Framer();
  private pending = new Map<number, { ok: (v: any) => void; ko: (e: Error) => void; timer: number }>();
  private closed = false;
  readonly opened: Promise<void>;
  onEvent: (m: DapMessage) => void = () => undefined;
  onClose: (reason: string) => void = () => undefined;
  /** Reverse requests from the adapter (startDebugging…): return the response body, or null when not supported. */
  onRequest: (m: DapMessage) => Promise<object> | null = () => null;

  constructor(url: string) {
    const ws = this.ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
    this.opened = new Promise((ok, ko) => { ws.onopen = () => ok(); ws.onerror = () => ko(new DapError('connection failed')); });
    let reason = '';
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') { try { const j = JSON.parse(e.data) as { type?: string; error?: string }; if (j.type === 'error') reason = j.error ?? ''; } catch { /* */ } return; }
      for (const m of this.framer.push(new Uint8Array(e.data as ArrayBuffer))) this.dispatch(m);
    };
    ws.onclose = (e) => this.finish(reason || e.reason || '');
  }
  private finish(reason: string): void {
    if (this.closed) return; this.closed = true;
    for (const [, p] of this.pending) { clearTimeout(p.timer); p.ko(new DapError(reason || 'debugger disconnected')); }
    this.pending.clear(); this.onClose(reason);
  }
  private send(m: object): void { if (!this.closed && this.ws.readyState === WebSocket.OPEN) this.ws.send(frame(m)); }
  private dispatch(m: DapMessage): void {
    if (m.type === 'response') {
      const p = this.pending.get(m.request_seq!); if (!p) return; this.pending.delete(m.request_seq!); clearTimeout(p.timer);
      if (m.success) p.ok(m.body ?? {}); else p.ko(new DapError(m.body?.error?.format ?? m.message ?? m.command ?? 'request failed'));
    } else if (m.type === 'event') this.onEvent(m);
    else if (m.type === 'request') {
      const reply = (success: boolean, body?: object, message?: string) => this.send({ seq: this.seq++, type: 'response', request_seq: m.seq, command: m.command, success, ...(body ? { body } : {}), ...(message ? { message } : {}) });
      const r = this.onRequest(m);
      if (!r) reply(false, undefined, 'not supported');
      else r.then((b) => reply(true, b), (e: unknown) => reply(false, undefined, e instanceof Error ? e.message : String(e)));
    }
  }
  request<T = any>(command: string, args?: object, timeoutMs = 30000): Promise<T> {
    if (this.closed) return Promise.reject(new DapError('debugger disconnected'));
    const seq = this.seq++;
    return new Promise<T>((ok, ko) => {
      const timer = window.setTimeout(() => { this.pending.delete(seq); ko(new DapError(`${command}: no answer`)); }, timeoutMs);
      this.pending.set(seq, { ok, ko, timer });
      this.send({ seq, type: 'request', command, arguments: args ?? {} });
    });
  }
  get isClosed() { return this.closed; }
  close(): void { try { this.ws.close(); } catch { /* */ } this.finish(''); }
}
