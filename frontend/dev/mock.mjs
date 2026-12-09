// Mock backend: node dev/mock.mjs [port]  (serves ../server/web + subset of CONTRACT API, workspace in dev/.ws)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
const here = path.dirname(fileURLToPath(import.meta.url)); const WEB = path.resolve(here, '../../server/web'); const WS = path.join(here, '.ws');
fs.mkdirSync(WS, { recursive: true }); const PORT = +(process.argv[2] || 7000);
const safe = (p = '') => { const r = path.resolve(WS, '.' + path.sep + path.normalize(p)); if (!r.startsWith(WS)) throw Object.assign(new Error('forbidden'), { code: 400 }); return r; };
// ---- plugin registry simulation (docs/PLUGINS.md §6-§9). Scenarios: GET /_/mock/set?firstRun=1&offline=1  (reset with /_/mock/reset)
const scn = { firstRun: false, offline: false };
const V = (...a) => a.map(([version, label, lts]) => ({ version, label, lts: !!lts }));
// id, name, icon, tiobe, bundles, tags, versions, sizeMB, extensions, defaultVersion, flags
const REG = [
  ['python', 'Python', '🐍', 1, ['data', 'scripting'], ['scripting', 'interpreted'], V(['3.13', 'CPython 3.13'], ['3.12', 'CPython 3.12'], ['3.11', 'CPython 3.11']), 180, ['.py'], '3.13', { b: 1 }],
  ['cpp', 'C / C++', '⚙️', 2, ['systems'], ['compiled', 'systems'], V(['14', 'GCC 14'], ['13', 'GCC 13']), 420, ['.c', '.cpp', '.h'], '14', { b: 1 }],
  ['java', 'Java', '☕', 3, ['jvm'], ['jvm', 'compiled'], V(['25', 'Temurin 25 (LTS)', 1], ['21', 'Temurin 21 (LTS)', 1], ['17', 'Temurin 17 (LTS)', 1]), 210, ['.java'], '25', { b: 1 }],
  ['csharp', 'C#', '♯', 4, ['dotnet'], ['dotnet', 'compiled'], V(['10', '.NET 10 (LTS)', 1], ['8', '.NET 8 (LTS)', 1]), 780, ['.cs'], '10', {}],
  ['js', 'JavaScript / Node.js', '⬢', 5, ['web'], ['web', 'interpreted'], V(['24', 'Node.js 24', 1], ['22', 'Node.js 22 (LTS)', 1], ['20', 'Node.js 20 (LTS)', 1]), 240, ['.js', '.mjs', '.ts'], '24', { b: 1 }],
  ['go', 'Go', '🐹', 7, ['systems'], ['compiled', 'systems'], V(['1.27', 'Go 1.27'], ['1.26', 'Go 1.26']), 520, ['.go'], '1.27', { b: 1 }],
  ['sql', 'SQL (SQLite)', '🗄️', 8, ['data'], ['database'], V(['3', 'SQLite 3']), 40, ['.sql'], '3', {}],
  ['vbnet', 'Visual Basic .NET', 'VB', 9, ['dotnet', 'legacy'], ['dotnet'], V(['10', '.NET 10']), 790, ['.vb'], '10', {}],
  ['perl', 'Perl', '🐪', 11, ['scripting'], ['scripting'], V(['5.42', 'Perl 5.42']), 120, ['.pl'], '5.42', {}],
  ['swift', 'Swift', '🐦', 12, ['mobile'], ['compiled'], V(['6.2', 'Swift 6.2']), 900, ['.swift'], '6.2', {}],
  ['php', 'PHP', '🐘', 13, ['web', 'scripting'], ['web', 'interpreted'], V(['8.4', 'PHP 8.4'], ['8.3', 'PHP 8.3']), 200, ['.php'], '8.4', {}],
  ['ruby', 'Ruby', '💎', 14, ['scripting'], ['scripting'], V(['3.4', 'Ruby 3.4']), 220, ['.rb'], '3.4', {}],
  ['rust', 'Rust', '🦀', 15, ['systems'], ['compiled', 'systems'], V(['1.9', 'Rust 1.9 stable']), 1100, ['.rs'], '1.9', {}],
  ['kotlin', 'Kotlin', '🅺', 16, ['jvm', 'mobile'], ['jvm'], V(['2.3', 'Kotlin 2.3']), 450, ['.kt'], '2.3', {}],
  ['fortran', 'Fortran', 'F', 18, ['legacy'], ['compiled', 'scientific'], V(['14', 'gfortran 14']), 180, ['.f90'], '14', {}],
  ['prolog', 'Prolog', '∀', 24, ['logic'], ['logic'], V(['9', 'SWI-Prolog 9']), 150, ['.pro'], '9', {}],
  ['cobol', 'COBOL', 'CB', 27, ['legacy'], ['legacy'], V(['3', 'GnuCOBOL 3']), 160, ['.cob'], '3', { incompat: 1 }],
  ['ada', 'Ada', 'Ad', 29, ['legacy'], ['compiled'], V(['14', 'GNAT 14']), 300, ['.adb'], '14', {}],
];
const plug = new Map(REG.map(([id, name, icon, tiobe, bundles, tags, versions, sizeMB, exts, def, f]) => [id, { id, name, icon, tiobe, bundles, tags, versions, sizeMB, exts, def, f,
  inst: new Set(), idef: def, mem: {}, ver: '1.0.0', latest: '1.0.0', source: f.b ? 'bundled' : 'registry', updateAvail: false, building: new Set() }]));
const setInst = (id, ...vs) => { const p = plug.get(id); vs.forEach((v) => p.inst.add(v)); };
const seed = () => { for (const p of plug.values()) { p.inst.clear(); p.updateAvail = false; p.ver = p.latest = '1.0.0'; p.idef = p.def; p.building.clear(); }
  if (!scn.firstRun) { setInst('js', '24', '22'); setInst('java', '25', '21'); setInst('python', '3.13'); setInst('go', '1.26'); const g = plug.get('go'); g.updateAvail = true; g.latest = '1.1.0'; } };
seed();
const fmt = (p) => ({ id: 'lang-' + p.id, type: 'language', name: p.name, icon: p.icon, description: { en: `${p.name} runtime, compiler and tools.`, fr: `Runtime, compilateur et outils ${p.name}.` }, tags: p.tags, bundles: p.bundles, tiobe: p.tiobe,
  latestVersion: p.latest, installedVersion: p.inst.size ? p.ver : null, source: p.source, updateAvailable: p.updateAvail, compatible: !p.f.incompat, sizeMB: p.sizeMB,
  language: { id: p.id, defaultVersion: p.def, versions: p.versions.map((v) => ({ ...v, installed: p.inst.has(v.version), prebuilt: !(p.id === 'perl' && v.version === '5.42') })) } });
const pluginsResp = () => ({ registry: scn.offline ? { url: 'https://erwansturzenegger.github.io/All-Lang-Playground/plugins/', ok: false, error: 'dial tcp: lookup erwansturzenegger.github.io: no such host', fetchedAt: new Date(Date.now() - 3600e3).toISOString(), signed: false, verified: false }
    : { url: 'https://erwansturzenegger.github.io/All-Lang-Playground/plugins/', ok: true, release: 'v1.0.0', fetchedAt: new Date().toISOString(), signed: true, verified: true },
  firstRun: scn.firstRun, coreVersion: '1.0.0', plugins: [...plug.values()].filter((p) => !scn.offline || p.inst.size || p.source === 'bundled').map(fmt) });
const langVersions = (p) => p.versions.filter((v) => p.inst.has(v.version) || p.building.has(v.version)).map((v) => ({ version: v.version, label: v.label, installed: p.inst.has(v.version), building: p.building.has(v.version), running: p.mem[v.version]?.running ?? false,
  imageSizeMB: Math.round(p.sizeMB * (0.9 + (+v.version.replace(/\D/g, '') % 7) / 40)), memLimitMB: p.mem[v.version]?.limit ?? 512, memUsedBytes: p.mem[v.version]?.running ? 60e6 : 0, toolVersion: v.label, isDefault: v.version === p.idef }));
const core = { id: 'core', name: 'Core (bash)', icon: '🐚', description: 'Bash shell and tools', installed: true, building: false, running: true, imageSizeMB: 60, memLimitMB: 512, memUsedBytes: 20e6, extensions: ['.sh'], version: '1.0.0' };
const langsList = () => [core, ...[...plug.values()].filter((p) => p.inst.size || p.building.size).map((p) => ({ id: p.id, pluginId: 'lang-' + p.id, name: p.name, icon: p.icon, description: `${p.name} runtime, compiler and tools.`, descriptionFr: `Runtime, compilateur et outils ${p.name}.`,
  installed: p.inst.size > 0, building: p.building.size > 0, running: Object.values(p.mem).some((m) => m.running), imageSizeMB: p.sizeMB, memLimitMB: 512, memUsedBytes: 0, extensions: p.exts, version: p.ver, defaultVersion: p.idef, codemirror: p.id, formats: FMTS[p.id] ?? [], versions: langVersions(p) }))];
// formatter extensions per language (manifest `format`); the mock formatter pretty-prints JSON and trims trailing spaces
const FMTS = { js: ['.js', '.mjs', '.ts', '.json'], python: ['.py'], go: ['.go'] };
const langs = { get length() { return langsList().length; } };
// sample detection: [versionFile source, version] per language
const VSRC = { js: ['.nvmrc', '22'], java: ['alllang.json', '17'], python: ['default', null], go: ['default', null] };
const mkJob = (p, vs, upd) => { const id = 'j' + Date.now() + Math.floor(Math.random() * 1e4); vs.forEach((v) => p.building.add(v)); jobs.set(id, { p, vs, upd }); return id; };
// same rules as the Go backend (server/runconfigs.go), simplified: returns an error message or ''
const checkEnv = (env = {}) => { const e = Object.entries(env ?? {}); if (e.length > 64) return 'env: at most 64 variables';
  for (const [k, v] of e) { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) || k.length > 128) return `env: invalid name "${k}"`; if (['TERM', 'PG_SESSION', 'COLUMNS', 'LINES'].includes(k)) return `env: ${k} is set by the server and cannot be overridden`;
    if (typeof v !== 'string' || v.length > 4096 || v.includes('\0')) return `env: invalid value for ${k}`; } return ''; };
const relOk = (p) => !p || (typeof p === 'string' && !/[\0\\:]/.test(p) && !p.startsWith('/') && !p.split('/').includes('..'));
const checkConfigs = (l) => { if (!Array.isArray(l)) return 'bad json'; if (l.length > 200) return 'at most 200 run configurations'; const ids = new Set(), names = new Set();
  for (const c of l) { if (!/^[A-Za-z0-9_-]{1,64}$/.test(c?.id ?? '')) return 'id must be 1 to 64 characters among letters, digits, - and _'; if (ids.has(c.id)) return 'duplicate id ' + c.id; const n = String(c.name ?? '').trim(); if (!n || n.length > 120) return 'name must be 1 to 120 characters';
    if (names.has(n.toLowerCase())) return 'duplicate name ' + n; if (c.kind !== 'file' && c.kind !== 'command') return 'kind must be file or command'; ids.add(c.id); names.add(n.toLowerCase());
    if (!relOk(c.path) || !relOk(c.cwd)) return 'path and cwd must stay inside the workspace'; if ((c.lang ?? '').length > 64 || (c.version ?? '').length > 64 || (c.command ?? '').length > 4096 || (c.args ?? '').length > 4096) return 'a field is too long';
    if (c.memLimitMB !== undefined && !(Number.isInteger(c.memLimitMB) && c.memLimitMB >= 0 && c.memLimitMB <= 65536)) return 'memLimitMB must be between 0 and 65536'; const e = checkEnv(c.env); if (e) return e; } return ''; };
const sessions = new Map(); let sid = 0; const jobs = new Map(); const clients = new Set();
const stats = () => ({ memUsedBytes: 180e6 + Math.random() * 20e6, memLimitBytes: 1e9, hostMemTotalBytes: 8e9, cpuCount: 4, load1: 0.3, coreRssBytes: 15e6, langs: [{ id: 'core', running: true, memUsedBytes: 20e6, memLimitMB: 512 }, ...[...plug.values()].flatMap((p) => Object.entries(p.mem).filter(([, m]) => m.running).map(() => ({ id: p.id, running: true, memUsedBytes: 60e6, memLimitMB: 512 })))], diskWorkspaceBytes: 0 });
const ports = () => [{ port: 8080, pid: 123, comm: 'node', session: 's1', url: '/8080/' }];
const procs = () => [...sessions.values()].filter(s => s.state === 'running').map((s, i) => ({ pid: 200 + i, ppid: 1, pgid: 200, comm: 'bash', cmdline: s.command || 'bash -l', rss: 8e6 + Math.random() * 1e6, cpuPct: Math.random() * 5, session: s.id, lang: s.lang }));
const live = () => JSON.stringify({ type: 'live', stats: stats(), sessions: [...sessions.values()].map(({ conns, ...s }) => ({ ...s, rssBytes: 8e6 })), ports: ports(), langs: langsList() });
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
      if (a === 'fs/stat') { const j = JSON.parse(await body(req)); return send(res, 200, j.paths.map((x) => { try { const st = fs.statSync(safe(x)); return { path: x, exists: true, dir: st.isDirectory(), size: st.size, mtime: Math.floor(st.mtimeMs) }; } catch { return { path: x, exists: false, dir: false, size: 0, mtime: 0 }; } })); }
      if (a === 'fs/copy') { const j = JSON.parse(await body(req)); if (fs.existsSync(safe(j.to))) return send(res, 409, { error: 'destination exists' }); fs.cpSync(safe(j.from), safe(j.to), { recursive: true }); return send(res, 204); }
      if (a === 'fs/format') { const j = JSON.parse(await body(req)); const files = []; const walk = (r) => { const f = safe(r); if (fs.statSync(f).isDirectory()) { for (const e of fs.readdirSync(f)) if (e !== 'node_modules' && !e.startsWith('.')) walk(path.posix.join(r, e)); } else files.push(r); };
        j.paths.forEach(walk); const ok = new Set(Object.values(FMTS).flat()); const res2 = { formatted: [], failed: [], unsupported: [] };
        for (const f of new Set(files)) { const e = path.extname(f).toLowerCase(); if (!ok.has(e)) { if (!res2.unsupported.includes(e || f)) res2.unsupported.push(e || f); continue; }
          const src = fs.readFileSync(safe(f), 'utf8'); let out = src.replace(/[ 	]+$/gm, '');
          if (e === '.json') { try { out = JSON.stringify(JSON.parse(src), null, 2) + '\n'; } catch (x) { res2.failed.push({ lang: 'js', files: [f], error: f + ': ' + x.message }); continue; } }
          if (out !== src) fs.writeFileSync(safe(f), out); res2.formatted.push(f); }
        return send(res, 200, res2); }
      if (a === 'fs/search') { const out = []; const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = path.posix.join(rel, e.name); e.isDirectory() ? walk(path.join(d, e.name), r) : r.toLowerCase().includes(q('q').toLowerCase()) && out.push(r); } }; walk(WS, ''); return send(res, 200, out.slice(0, 200)); }
      if (a === 'fs/grep') { const out = []; const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = path.posix.join(rel, e.name); if (e.isDirectory()) walk(path.join(d, e.name), r); else fs.readFileSync(path.join(d, e.name), 'utf8').split('\n').forEach((t, i) => t.includes(q('q')) && out.push({ path: r, line: i + 1, text: t })); } }; walk(WS, ''); return send(res, 200, out.slice(0, 500)); }
      if (a === 'langs') return send(res, 200, langsList());
      if (a === 'plugins' || (a === 'plugins/refresh' && m === 'POST')) { if (a === 'plugins/refresh') await new Promise((r) => setTimeout(r, 700)); return send(res, 200, pluginsResp()); }
      if ((m2 = a.match(/^plugins\/lang-(\w+)\/(install|update|uninstall)$/))) { const p = plug.get(m2[1]); if (!p) return send(res, 404, { error: 'unknown plugin' }); const j = await body(req).then((b) => b.length ? JSON.parse(b) : {});
        if (m2[2] === 'uninstall') { p.inst.clear(); p.mem = {}; return send(res, 200, { ok: true }); }
        const vs = m2[2] === 'update' ? [...p.inst] : j.versions?.length ? j.versions : [p.def]; return send(res, 200, { jobId: mkJob(p, vs, m2[2] === 'update') }); }
      if (a === 'firstrun' && m === 'POST') { const j = JSON.parse(await body(req)); scn.firstRun = false; return send(res, 200, { jobIds: (j.plugins ?? []).map((id) => mkJob(plug.get(id.replace('lang-', '')), [plug.get(id.replace('lang-', '')).def], false)) }); }
      if ((m2 = a.match(/^langs\/(\w+)\/(\w+)$/))) { const p = plug.get(m2[1]); if (!p) return send(res, 404, { error: 'unknown' }); const j = await body(req).then((b) => b.length ? JSON.parse(b) : {});
        if (m2[2] === 'install') return send(res, 200, { jobId: mkJob(p, [j.version], false) });
        if (m2[2] === 'uninstall') { p.inst.delete(j.version); delete p.mem[j.version]; if (p.idef === j.version) p.idef = [...p.inst][0] ?? p.def; return send(res, 200, { ok: true }); }
        if (m2[2] === 'start' || m2[2] === 'stop') { (p.mem[j.version] ??= {}).running = m2[2] === 'start'; return send(res, 200, { ok: true }); }
        if (m2[2] === 'config') { if (j.memLimitMB) (p.mem[j.version] ??= {}).limit = j.memLimitMB; if (j.default) p.idef = j.version; return send(res, 200, { ok: true }); } }
      if (a === 'project/version' && m === 'POST') { const j = JSON.parse(await body(req)); VSRC[j.lang] = ['alllang.json', j.version]; return send(res, 200, { ok: true }); }
      if (a === 'detect') { const ext = path.extname(q('path')); const map = { '.js': ['js', 'node'], '.py': ['python', 'python'], '.java': ['java', 'jbang'], '.go': ['go', 'go run'], '.rs': ['rust', 'rustc'], '.sh': ['core', 'bash'], '.md': ['core', 'cat'] }; let [lang, c] = map[ext] ?? ['core', 'cat'];
        if (!ext && q('path') !== 'demo') [lang, c] = ['core', 'bash']; if (q('path') === 'demo') [lang, c] = ['java', 'jbang']; lang = q('lang') || lang;
        const p = plug.get(lang); const [src0, v0] = VSRC[lang] ?? ['default', null]; const version = q('version') || v0 || p?.idef; const source = q('version') ? 'request' : v0 ? src0 : 'default';
        return send(res, 200, { lang, cwd: path.posix.dirname(q('path')).replace(/^\.$/, ''), command: `${c} ${path.basename(q('path'))}`, project: false, ...(p ? { version, versionSource: source, versionInstalled: p.inst.has(version), versions: p.versions.map((v) => ({ version: v.version, label: v.label, installed: p.inst.has(v.version) })) } : {}) }); }
      if (a === 'runconfigs') { const f = safe('.alllang/run.json');
        if (m === 'GET') { if (!fs.existsSync(f)) return send(res, 200, { configs: [] }); try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return send(res, 200, { configs: Array.isArray(d.configs) ? d.configs : [] }); } catch { return send(res, 409, { error: 'Run configurations could not be read: fix or delete .alllang/run.json in the workspace' }); } }
        if (m === 'PUT') { const raw = await body(req); if (raw.length > 256 << 10) return send(res, 413, { error: 'run configurations are limited to 256 KiB' }); let j; try { j = JSON.parse(raw); } catch { return send(res, 400, { error: 'bad json' }); }
          const err = checkConfigs(j.configs); if (err) return send(res, 400, { error: err });
          const list = j.configs.map((c) => { const o = { id: c.id, name: c.name.trim(), kind: c.kind }; for (const k of ['path', 'lang', 'version', 'cwd', 'command', 'args']) if (c[k]) o[k] = c[k]; if (c.env && Object.keys(c.env).length) o.env = c.env; if (c.memLimitMB) o.memLimitMB = c.memLimitMB; return o; });
          fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify({ configs: list }, null, 2) + '\n'); fs.renameSync(f + '.tmp', f); return send(res, 200, { configs: list }); } }
      if (a === 'sessions' && m === 'POST') { const j = JSON.parse(await body(req)); const pl = plug.get(j.lang); if (pl && !(j.version ? pl.inst.has(j.version) : pl.inst.size)) return send(res, 409, { error: 'lang not installed' });
        const eerr = checkEnv(j.env); if (eerr) return send(res, 400, { error: eerr });
        const s = { id: 's' + ++sid, kind: j.kind, lang: j.lang, cwd: j.cwd, command: j.command || '', version: j.version || (pl ? pl.idef : ''), title: j.title || (j.command || 'bash').split(' ').pop(), env: j.env || {}, state: 'running', exitCode: 0, startedAt: Date.now(), endedAt: 0, rssBytes: 0, peakRssBytes: 0, cpuPct: 0, memLimitMB: j.memLimitMB || 0, pids: [1] }; sessions.set(s.id, s); return send(res, 200, s); }
      if (a === 'sessions') return send(res, 200, [...sessions.values()]);
      if ((m2 = a.match(/^sessions\/(\w+)(?:\/(\w+))?$/))) { const s = sessions.get(m2[1]); if (!s) return send(res, 404, { error: 'nf' });
        if (m === 'DELETE') { sessions.delete(s.id); return send(res, 204); } if (m === 'PATCH') { s.title = JSON.parse(await body(req)).title; return send(res, 200, { ...s, conns: undefined }); } if (m2[2] === 'kill') { s.state = 'killed'; s.conns?.forEach(c => c.send(JSON.stringify({ type: 'exit', state: 'killed', exitCode: 137 }))); return send(res, 204); }
        if (m2[2] === 'restart') { const n = { ...s, id: 's' + ++sid, state: 'running', startedAt: Date.now() }; delete n.conns; sessions.set(n.id, n); return send(res, 200, n); } }
      if (a === 'procs') return send(res, 200, procs()); if (a === 'stats') return send(res, 200, stats()); if (a === 'ports') return send(res, 200, ports());
      if (a.startsWith('procs/')) return send(res, 204); if (a === 'logout' || a === 'login') return send(res, 204);
      return send(res, 404, { error: 'not found' });
    }
    if (p === '/_/mock/set') { scn.firstRun = q('firstRun') === '1'; scn.offline = q('offline') === '1'; seed(); return send(res, 200, scn); }
    if (p === '/_/login') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('login'); }
    let f = p.startsWith('/_/') ? path.join(WEB, p.slice(3)) : p === '/' ? path.join(WEB, 'index.html') : null;
    if (f && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'Content-Type': mime[path.extname(f)] ?? 'application/octet-stream' }); return fs.createReadStream(f).pipe(res); }
    if (/^\/\d+\//.test(p)) { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(`<h1>Mock app on ${p}</h1>`); }
    send(res, 404, { error: 'not found' });
  } catch (e) { if (res.headersSent) { res.destroy(); return; } send(res, e.code === 'ENOENT' ? 404 : e.code === 400 ? 400 : 500, { error: String(e.message) }); }
});
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, sock, head) => wss.handleUpgrade(req, sock, head, (ws) => {
  const p = new URL(req.url, 'http://x').pathname; let m;
  if (p === '/_/ws/live') { clients.add(ws); ws.send(live()); ws.on('close', () => clients.delete(ws)); }
  else if ((m = p.match(/^\/_\/ws\/jobs\/(\w+)$/))) { const jb = jobs.get(m[1]); if (!jb) return ws.close(); let i = 0; const { p: pl, vs } = jb; const t = setInterval(() => {
      if (++i <= 8) ws.send(`#${i} [${pl.id}:${vs[0]}] pulling layer ${i}/8 ...\x1b[32mok\x1b[0m\n`);
      else { clearInterval(t); vs.forEach((v) => { pl.building.delete(v); pl.inst.add(v); }); if (jb.upd) { pl.updateAvail = false; pl.ver = pl.latest; } ws.send(JSON.stringify({ type: 'done', ok: true })); ws.close(); } }, 350); ws.on('close', () => clearInterval(t)); }
  else if ((m = p.match(/^\/_\/ws\/sessions\/(\w+)$/))) { const s = sessions.get(m[1]); if (!s) return ws.close(); (s.conns ??= new Set()).add(ws);
    ws.send(Buffer.from(s.kind === 'run' ? `$ ${s.command}\r\nBonjour, monde !\r\n` : `mock bash$ javac demo/Hello.java\r\ndemo/Hello.java:3:9: error: cannot find symbol\r\n  at /workspace/demo/Hello.java:3:9\r\nmock bash$ `)); if (s.kind === 'run' && s.state === 'running') setTimeout(() => { s.state = 'exited'; ws.send(JSON.stringify({ type: 'exit', state: 'exited', exitCode: 0 })); }, 1200);
    ws.on('message', (d, bin) => { if (bin) ws.send(Buffer.from(String(d) === '\r' ? '\r\nmock bash$ ' : d)); }); ws.on('close', () => s.conns?.delete(ws)); }
  else ws.close();
}));
setInterval(() => { if (clients.size) { const m = live(); clients.forEach(c => c.send(m)); } }, 1500);
server.listen(PORT, () => console.log(`mock on http://localhost:${PORT}`));
