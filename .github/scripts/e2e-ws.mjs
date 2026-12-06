// End-to-end check: log in, run a command in a language sidecar through a session,
// read the terminal over the WebSocket and compare the output.
// Usage: node e2e-ws.mjs --base URL --password P --lang L --command C --expect-file F [--cwd D] [--timeout S]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://127.0.0.1:7000');
const password = arg('password');
const lang = arg('lang');
const command = arg('command');
const cwd = arg('cwd', '');
const expected = readFileSync(arg('expect-file'), 'utf8').replace(/\s+$/, '');
const timeout = Number(arg('timeout', '120')) * 1000;
if (!password || !lang || !command) { console.error('missing --password/--lang/--command'); process.exit(2); }

// `ws` is a devDependency of the frontend (installed by `npm ci` there).
const require = createRequire(new URL('../../frontend/package.json', import.meta.url));
const WebSocket = require('ws');

const fail = (m) => { console.error('e2e FAILED: ' + m); process.exit(1); };
const json = { 'Content-Type': 'application/json' };

const login = await fetch(base + '/_/api/login', { method: 'POST', headers: json, body: JSON.stringify({ password }) });
if (login.status !== 204) fail('login returned ' + login.status);
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

const res = await fetch(base + '/_/api/sessions', {
  method: 'POST', headers: { ...json, Cookie: cookie },
  body: JSON.stringify({ kind: 'run', lang, cwd, command, cols: 120, rows: 30 }),
});
if (!res.ok) fail('create session: ' + res.status + ' ' + (await res.text()));
const info = await res.json();

const ws = new WebSocket(base.replace(/^http/, 'ws') + '/_/ws/sessions/' + info.id, { headers: { Cookie: cookie }, origin: base });
const chunks = [];
let exit;
const timer = setTimeout(() => fail('timeout waiting for the session to end; output so far: ' + JSON.stringify(Buffer.concat(chunks).toString())), timeout);
ws.on('error', (e) => fail('websocket: ' + e.message));
ws.on('message', (data, isBinary) => {
  if (isBinary) chunks.push(Buffer.from(data));
  else { try { const m = JSON.parse(data.toString()); if (m.type === 'exit') exit = m; } catch { /* ignore */ } }
});
ws.on('close', () => {
  clearTimeout(timer);
  // strip ANSI escapes and carriage returns added by the pty
  const out = Buffer.concat(chunks).toString('utf8').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '').replace(/\s+$/, '');
  if (!exit) fail('connection closed without an exit frame; output: ' + JSON.stringify(out));
  if (exit.exitCode !== 0) fail('exit code ' + exit.exitCode + '; output: ' + JSON.stringify(out));
  if (out !== expected) fail('output mismatch\n--- expected ---\n' + expected + '\n--- got ---\n' + out);
  console.log('e2e OK: ' + JSON.stringify(out.split('\n')[0]));
  process.exit(0);
});
