import * as esbuild from 'esbuild';
import { rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
const out = resolve(root, '../server/web');
rmSync(out, { recursive: true, force: true });
mkdirSync(out + '/assets', { recursive: true });
const watch = process.argv.includes('--watch');
const opts = {
  entryPoints: { app: resolve(root, 'src/main.ts') },
  outdir: out + '/assets', bundle: true, format: 'esm', splitting: true, minify: true,
  target: 'es2022', entryNames: watch ? '[name]' : '[name]-[hash]', chunkNames: 'c-[name]-[hash]', assetNames: 'a-[name]-[hash]',
  publicPath: '/_/assets', metafile: true, legalComments: 'linked', sourcemap: false,
  loader: { '.ttf': 'file', '.woff2': 'file' }, logLevel: 'warning',
  // lazy-screen styles: minified and embedded as a string, injected on first use (keeps the initial CSS small)
  plugins: [{ name: 'xcss', setup(b) { b.onLoad({ filter: /\.xcss$/ }, async (a) => ({ contents: 'export default ' + JSON.stringify((await esbuild.build({ entryPoints: [a.path], bundle: true, write: false, minify: true, loader: { '.xcss': 'css' }, logLevel: 'warning' })).outputFiles[0].text), loader: 'js' })); } }],
};

// --- THIRD_PARTY_LICENSES.txt (prod npm deps + Go modules) ---
function collectProd() {
  const pkgs = new Map(); const rootPkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const find = (name, from) => { for (let d = from; ; d = dirname(d)) { const p = resolve(d, 'node_modules', name); if (existsSync(resolve(p, 'package.json'))) return p; if (d === dirname(d) || d.length < root.length - 1) return null; } };
  (function walk(deps, from) {
    for (const n of Object.keys(deps ?? {})) {
      const dir = find(n, from); if (!dir) continue;
      const pj = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')); const key = pj.name + '@' + pj.version;
      if (pkgs.has(key)) continue; pkgs.set(key, { pj, dir });
      walk({ ...pj.dependencies, ...pj.optionalDependencies }, dir);
    }
  })(rootPkg.dependencies, root);
  return [...pkgs.entries()].sort(([a], [b]) => a.localeCompare(b));
}
function licText(dir) {
  const f = readdirSync(dir).find((n) => /^(licen[sc]e|copying)(\..*)?$/i.test(n));
  return f ? readFileSync(resolve(dir, f), 'utf8').trim() : null;
}
function writeLicenses() {
  const sep = '\n' + '='.repeat(78) + '\n';
  const goMods = [['github.com/creack/pty v1.1.24', 'MIT', 'creack-pty.LICENSE'], ['github.com/gorilla/websocket v1.5.3', 'BSD-2-Clause', 'gorilla-websocket.LICENSE']];
  let o = 'Third-party licenses bundled in allLang Playground\n\n== Go modules embedded in the server binary ==\n';
  for (const [n, l, f] of goMods) o += `${sep}${n}\nLicense: ${l}\n\n${readFileSync(resolve(root, '../server/licenses', f), 'utf8').trim()}\n`;
  o += '\n\n== npm packages (production dependencies of the frontend) ==\n';
  for (const [key, { pj, dir }] of collectProd()) {
    const lic = typeof pj.license === 'string' ? pj.license : pj.license?.type ?? (pj.licenses ?? []).map((x) => x.type).join(' OR ') ?? 'UNKNOWN';
    o += `${sep}${key}\nLicense: ${lic || 'UNKNOWN'}\n\n${licText(dir) ?? `(no license file in package; license declared in package.json: ${lic || 'UNKNOWN'})`}\n`;
  }
  writeFileSync(out + '/assets/THIRD_PARTY_LICENSES.txt', o);
}
writeLicenses();
const res = await esbuild.build(opts);
const outs = res.metafile.outputs; const rel = (k) => k.split('server/web')[1] ?? '/' + k.replace(/^.*?_\/assets/, '_/assets');
let js, css;
// the app stylesheet is the entry's cssBundle (lazy chunks that import CSS get their own .css files)
for (const [k, o] of Object.entries(outs)) if (o.entryPoint && o.entryPoint.endsWith('src/main.ts')) { js = k; css = o.cssBundle; }
// a .css imported from a non-entry chunk is never linked: import startup CSS from main.ts, lazy CSS as .xcss
const strayCss = Object.keys(outs).filter((k) => k.endsWith('.css') && k !== css);
if (strayCss.length) { console.error('CSS outside the app stylesheet (never loaded): ' + strayCss.join(', ')); process.exit(1); }
const url = (k) => '/_/assets/' + k.split('/').pop();
writeFileSync(out + '/index.html', `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>allLang Playground</title><meta name="color-scheme" content="dark light"><meta name="theme-color" content="#26272b" media="(prefers-color-scheme: dark)"><meta name="theme-color" content="#e9eaed" media="(prefers-color-scheme: light)">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='3' fill='%234f8cff'/%3E%3Cpath d='M5 5l-3 3 3 3M11 5l3 3-3 3' stroke='%23fff' fill='none' stroke-width='1.6'/%3E%3C/svg%3E">
${css ? `<link rel="stylesheet" href="${url(css)}">` : ''}
<script>try{var d=document.documentElement,t=(localStorage.getItem('pg.theme')||'system').replace(/"/g,'');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.dataset.theme=t;var a=localStorage.getItem('pg.accent');if(a&&a!=='blue')d.dataset.accent=a}catch(e){document.documentElement.dataset.theme='dark'}</script>
</head><body><div id="app"></div><script type="module" src="${url(js)}"></script></body></html>`);
// initial size: entry + static import closure + css
const seen = new Set(); let total = 0;
(function walk(k) { if (seen.has(k) || !outs[k]) return; seen.add(k); total += outs[k].bytes;
  for (const i of outs[k].imports) if (i.kind === 'import-statement') walk(i.path); })(js);
if (css) total += outs[css].bytes;
const lazy = Object.entries(outs).filter(([k]) => !seen.has(k) && k !== css).reduce((a, [, o]) => a + o.bytes, 0);
console.log(`initial: ${(total / 1024).toFixed(1)} KiB (${[...seen].length} js chunk(s)${css ? ' + css' : ''}) ; lazy chunks: ${(lazy / 1024).toFixed(1)} KiB`);

if (watch) {
  const ctx = await esbuild.context({ ...opts, plugins: [...opts.plugins, { name: 'rebuild', setup(b) { b.onEnd(() => console.log('rebuilt', new Date().toLocaleTimeString())); } }] });
  await ctx.watch(); console.log('watching… (index.html reflects the first build; hashes change -> rerun build for index)');
}
