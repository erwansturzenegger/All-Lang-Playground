// Mock backend: node dev/mock.mjs [port]  (serves ../server/web + subset of CONTRACT API, workspace in dev/.ws)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
const here = path.dirname(fileURLToPath(import.meta.url)); const WEB = path.resolve(here, '../../server/web'); const WS = path.join(here, '.ws');
fs.mkdirSync(WS, { recursive: true }); const PORT = +(process.argv[2] || 7000);
const safe = (p = '') => { const r = path.resolve(WS, '.' + path.sep + path.normalize(p)); if (!r.startsWith(WS)) throw Object.assign(new Error('forbidden'), { code: 400 }); return r; };
const langs = [['core','Core (bash)','🐚',true],['node','Node.js','⬢',true],['python','Python 3','🐍',false],['java','Java 21','☕',false],['go','Go','🐹',false],['rust','Rust','🦀',false]]
  .map(([id,name,icon,installed]) => ({ id, name, icon, description: `Runtime ${name}`, installed, building: false, running: id === 'core', imageSizeMB: installed ? 300 : 0, memLimitMB: 512, memUsedBytes: 0, extensions: [], version: '1.0' }));
const sessions = new Map(); let sid = 0; const jobs = new Map(); const clients = new Set();
const stats = () => ({ memUsedBytes: 180e6 + Math.random() * 20e6, memLimitBytes: 1e9, hostMemTotalBytes: 8e9, cpuCount: 4, load1: 0.3, coreRssBytes: 15e6, langs: langs.filter(l => l.running).map(l => ({ id: l.id, running: true, memUsedBytes: 40e6, memLimitMB: l.memLimitMB })), diskWorkspaceBytes: 0 });
const ports = () => [{ port: 8080, pid: 123, comm: 'node', session: 's1', url: '/8080/' }];
const procs = () => [...sessions.values()].filter(s => s.state === 'running').map((s, i) => ({ pid: 200 + i, ppid: 1, pgid: 200, comm: 'bash', cmdline: s.command || 'bash -l', rss: 8e6 + Math.random() * 1e6, cpuPct: Math.random() * 5, session: s.id, lang: s.lang }));
const live = () => JSON.stringify({ type: 'live', stats: stats(), sessions: [...sessions.values()].map(({ conns, ...s }) => ({ ...s, rssBytes: 8e6 })), ports: ports(), langs });
const body = (req) => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const send = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(o === undefined ? undefined : JSON.stringify(o)); };
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); const p = u.pathname; const q = (k) => u.searchParams.get(k) ?? '';
  try {
    if (p.startsWith('/_/api/')) {
      const a = p.slice(7); const m = req.method; let m2;
      if (a === 'fs/list') { const d = safe(q('path')); const es = fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).map(e => { const st = fs.statSync(path.join(d, e.name)); return { name: e.name, path: path.posix.join(q('path'), e.name), dir: e.isDirectory(), size: st.size, mtime: st.mtimeMs }; }) : [];
        return send(res, 200, es.sort((x, y) => (y.dir - x.dir) || x.name.localeCompare(y.name))); }
      if (a === 'fs/file' && m === 'GET') { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end(fs.readFileSync(safe(q('path')))); }
      if (a === 'fs/file' && m === 'PUT') { const f = safe(q('path')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, await body(req)); return send(res, 204); }
      if (a === 'fs/mkdir') { fs.mkdirSync(safe(JSON.parse(await body(req)).path), { recursive: true }); return send(res, 204); }
      if (a === 'fs/rename') { const j = JSON.parse(await body(req)); fs.renameSync(safe(j.from), safe(j.to)); return send(res, 204); }
      if (a === 'fs' && m === 'DELETE') { fs.rmSync(safe(q('path')), { recursive: true }); return send(res, 204); }
      if (a === 'fs/upload') return send(res, 204);
      if (a === 'fs/search') { const out = []; const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = path.posix.join(rel, e.name); e.isDirectory() ? walk(path.join(d, e.name), r) : r.toLowerCase().includes(q('q').toLowerCase()) && out.push(r); } }; walk(WS, ''); return send(res, 200, out.slice(0, 200)); }
      if (a === 'fs/grep') { const out = []; const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = path.posix.join(rel, e.name); if (e.isDirectory()) walk(path.join(d, e.name), r); else fs.readFileSync(path.join(d, e.name), 'utf8').split('\n').forEach((t, i) => t.includes(q('q')) && out.push({ path: r, line: i + 1, text: t })); } }; walk(WS, ''); return send(res, 200, out.slice(0, 500)); }
      if (a === 'langs') return send(res, 200, langs);
      if ((m2 = a.match(/^langs\/(\w+)\/(\w+)$/))) { const l = langs.find(x => x.id === m2[1]); if (!l) return send(res, 404, { error: 'unknown' });
        if (m2[2] === 'install') { l.building = true; const id = 'j' + Date.now(); jobs.set(id, l); return send(res, 200, { jobId: id }); }
        if (m2[2] === 'uninstall') { l.installed = l.running = false; } if (m2[2] === 'start') l.running = true; if (m2[2] === 'stop') l.running = false;
        if (m2[2] === 'config') l.memLimitMB = JSON.parse(await body(req)).memLimitMB; return send(res, 204); }
      if (a === 'detect') { const ext = path.extname(q('path')); const map = { '.js': ['node', 'node'], '.py': ['python', 'python'], '.java': ['java', 'jbang'], '.go': ['go', 'go run'], '.rs': ['rust', 'rustc'], '.sh': ['core', 'bash'] }; const [lang, c] = map[ext] ?? ['core', 'cat']; const l = q('lang') || lang;
        return send(res, 200, { lang: l, cwd: path.posix.dirname(q('path')).replace(/^\.$/, ''), command: `${c} ${path.basename(q('path'))}`, project: false }); }
      if (a === 'sessions' && m === 'POST') { const j = JSON.parse(await body(req)); const l = langs.find(x => x.id === j.lang); if (l && !l.installed) return send(res, 409, { error: 'lang not installed' });
        const s = { id: 's' + ++sid, kind: j.kind, lang: j.lang, cwd: j.cwd, command: j.command || '', title: (j.command || 'bash').split(' ').pop(), state: 'running', exitCode: 0, startedAt: Date.now(), endedAt: 0, rssBytes: 0, peakRssBytes: 0, cpuPct: 0, memLimitMB: j.memLimitMB || 0, pids: [1] }; sessions.set(s.id, s); return send(res, 200, s); }
      if (a === 'sessions') return send(res, 200, [...sessions.values()]);
      if ((m2 = a.match(/^sessions\/(\w+)(?:\/(\w+))?$/))) { const s = sessions.get(m2[1]); if (!s) return send(res, 404, { error: 'nf' });
        if (m === 'DELETE') { sessions.delete(s.id); return send(res, 204); } if (m2[2] === 'kill') { s.state = 'killed'; s.conns?.forEach(c => c.send(JSON.stringify({ type: 'exit', state: 'killed', exitCode: 137 }))); return send(res, 204); }
        if (m2[2] === 'restart') { const n = { ...s, id: 's' + ++sid, state: 'running', startedAt: Date.now() }; delete n.conns; sessions.set(n.id, n); return send(res, 200, n); } }
      if (a === 'procs') return send(res, 200, procs()); if (a === 'stats') return send(res, 200, stats()); if (a === 'ports') return send(res, 200, ports());
      if (a.startsWith('procs/')) return send(res, 204); if (a === 'logout' || a === 'login') return send(res, 204);
      return send(res, 404, { error: 'not found' });
    }
    if (p === '/_/login') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('login'); }
    let f = p.startsWith('/_/') ? path.join(WEB, p.slice(3)) : p === '/' ? path.join(WEB, 'index.html') : null;
    if (f && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'Content-Type': mime[path.extname(f)] ?? 'application/octet-stream' }); return fs.createReadStream(f).pipe(res); }
    if (/^\/\d+\//.test(p)) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(`<h1>Mock app on ${p}</h1>`); }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, e.code === 'ENOENT' ? 404 : e.code === 400 ? 400 : 500, { error: String(e.message) }); }
});
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, sock, head) => wss.handleUpgrade(req, sock, head, (ws) => {
  const p = new URL(req.url, 'http://x').pathname; let m;
  if (p === '/_/ws/live') { clients.add(ws); ws.send(live()); ws.on('close', () => clients.delete(ws)); }
  else if ((m = p.match(/^\/_\/ws\/jobs\/(\w+)$/))) { const l = jobs.get(m[1]); let i = 0; const t = setInterval(() => { if (++i <= 8) ws.send(`Step ${i}/8 : RUN apt-get install ...\n`); else { clearInterval(t); l.building = false; l.installed = true; ws.send(JSON.stringify({ type: 'done', ok: true })); ws.close(); } }, 400); ws.on('close', () => clearInterval(t)); }
  else if ((m = p.match(/^\/_\/ws\/sessions\/(\w+)$/))) { const s = sessions.get(m[1]); if (!s) return ws.close(); (s.conns ??= new Set()).add(ws);
    ws.send(Buffer.from(s.kind === 'run' ? `$ ${s.command}\r\nBonjour, monde !\r\n` : 'mock bash$ ')); if (s.kind === 'run' && s.state === 'running') setTimeout(() => { s.state = 'exited'; ws.send(JSON.stringify({ type: 'exit', state: 'exited', exitCode: 0 })); }, 1200);
    ws.on('message', (d, bin) => { if (bin) ws.send(Buffer.from(String(d) === '\r' ? '\r\nmock bash$ ' : d)); }); ws.on('close', () => s.conns?.delete(ws)); }
  else ws.close();
}));
setInterval(() => { if (clients.size) { const m = live(); clients.forEach(c => c.send(m)); } }, 1500);
server.listen(PORT, () => console.log(`mock on http://localhost:${PORT}`));
