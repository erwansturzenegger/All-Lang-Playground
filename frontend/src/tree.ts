import { api, errText, type FsEntry } from './api';
import { t } from './i18n';
import { h, icon, iconBtn, fileBadge, toast, confirmDlg, promptDlg, contextMenu, basename, dirname, join, store, progressToast } from './util';
import { openFile, closePath, renamePath } from './editor';

function examples(): Record<string, string> {
  const G = t('example.greeting'), W = t('example.world'), B = t('example.bang'); const hi = `${G}, ${W}${B}`;
  return {
    'examples/hello.js': `const name = process.argv[2] ?? "${W}";\nconsole.log(\`${G}, \${name}${B}\`);\n`,
    'examples/hello.py': `import sys\n\nname = sys.argv[1] if len(sys.argv) > 1 else "${W}"\nprint(f"${G}, {name}${B}")\n`,
    'examples/Hello.java': `public class Hello {\n    public static void main(String[] args) {\n        System.out.println("${hi}");\n    }\n}\n`,
    'examples/hello.go': `package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("${hi}")\n}\n`,
    'examples/hello.rs': `fn main() {\n    println!("${hi}");\n}\n`,
    'examples/hello.c': `#include <stdio.h>\n\nint main(void) {\n    printf("${hi}\\n");\n    return 0;\n}\n`,
  };
}
const cache = new Map<string, FsEntry[]>();
const expanded = new Set<string>(store.get<string[]>('tree.open', ['']));
let selected = ''; let treeEl: HTMLElement; let rootEl: HTMLElement; let welcome: HTMLElement;
const loading = new Set<string>();

async function load(dir: string): Promise<void> {
  if (loading.has(dir)) return; loading.add(dir);
  try { cache.set(dir, await api.list(dir)); } catch (e) { toast(t('err.readDir', { dir: dir || '/', err: errText(e) }), 'err'); expanded.delete(dir); }
  finally { loading.delete(dir); }
}
export async function refreshTree(dir?: string): Promise<void> {
  const dirs = dir === undefined ? [...expanded] : [dir];
  await Promise.all(dirs.filter((d) => expanded.has(d) || d === '').map(load)); render();
}
const parentOf = (p: string) => dirname(p);
function target(): string { const e = cache.get(dirname(selected))?.find((x) => x.path === selected); return e?.dir ? selected : parentOf(selected); }

function rowFor(e: FsEntry, depth: number): HTMLElement {
  const open = e.dir && expanded.has(e.path);
  const r = h('div', { class: 'trow' + (e.path === selected ? ' sel' : ''), role: 'treeitem', 'aria-expanded': e.dir ? String(open) : null, 'data-path': e.path, 'data-dir': e.dir ? '1' : '0',
    tabindex: e.path === selected ? '0' : '-1', style: `padding-left:${8 + depth * 12}px`, draggable: 'true',
    onClick: () => { selected = e.path; if (e.dir) void toggle(e.path); else void openFile(e.path); render(); },
    onContextmenu: (ev: MouseEvent) => { ev.preventDefault(); selected = e.path; render(); menu(ev.clientX, ev.clientY, e); },
    onDragstart: (ev: DragEvent) => { ev.dataTransfer?.setData('text/x-path', e.path); },
    onDragover: (ev: DragEvent) => { if (e.dir) { ev.preventDefault(); (ev.currentTarget as HTMLElement).classList.add('drop'); } },
    onDragleave: (ev: DragEvent) => { (ev.currentTarget as HTMLElement).classList.remove('drop'); },
    onDrop: (ev: DragEvent) => { if (e.dir) { ev.preventDefault(); ev.stopPropagation(); (ev.currentTarget as HTMLElement).classList.remove('drop'); void dropOn(ev, e.path); } },
  }, e.dir ? h('span', { class: 'chev' + (open ? ' open' : '') }, icon('chev', 12)) : h('span', { class: 'chev' }),
    e.dir ? h('span', { class: 'fb dir' }, icon('folder', 14)) : fileBadge(e.name), h('span', { class: 'tn' }, e.name));
  return r;
}
function build(dir: string, depth: number, out: HTMLElement[]): void {
  for (const e of cache.get(dir) ?? []) { out.push(rowFor(e, depth)); if (e.dir && expanded.has(e.path)) build(e.path, depth + 1, out); }
}
export function render(): void {
  if (!treeEl) return; const rows: HTMLElement[] = []; build('', 0, rows);
  const had = treeEl.contains(document.activeElement);
  treeEl.replaceChildren(...rows);
  if (had) (treeEl.querySelector('.trow.sel') as HTMLElement | null)?.focus({ preventScroll: true });
  welcome.classList.toggle('hidden', !(cache.has('') && cache.get('')!.length === 0));
}
async function toggle(p: string): Promise<void> {
  if (expanded.has(p)) expanded.delete(p); else { expanded.add(p); if (!cache.has(p)) await load(p); }
  store.set('tree.open', [...expanded]); render();
}
async function newEntry(dir: string, isDir: boolean): Promise<void> {
  const n = await promptDlg(t(isDir ? 'tree.newFolderName' : 'tree.newFileName')); if (!n?.trim()) return;
  const p = join(dir, n.trim());
  try { if (isDir) await api.mkdir(p); else await api.write(p, ''); } catch (e) { toast(errText(e), 'err'); return; }
  expanded.add(dir); await load(dir); if (!isDir) { for (let d = dirname(p); d; d = dirname(d)) expanded.add(d); await refreshTree(); await openFile(p); } else { await load(dir); expanded.add(p); await load(p); }
  selected = p; render();
}
async function rename(e: FsEntry): Promise<void> {
  const n = await promptDlg(t('tree.rename'), e.name); if (!n?.trim() || n === e.name) return;
  const to = join(dirname(e.path), n.trim());
  try { await api.rename(e.path, to); } catch (x) { toast(errText(x), 'err'); return; }
  renamePath(e.path, to); selected = to; cache.delete(e.path); await refreshTree(dirname(e.path));
}
async function del(e: FsEntry): Promise<void> {
  if (!await confirmDlg(t(e.dir ? 'confirm.deleteFolder' : 'confirm.deleteFile', { name: e.name }), t('common.delete'), true)) return;
  try { await api.remove(e.path); } catch (x) { toast(errText(x), 'err'); return; }
  closePath(e.path); cache.delete(e.path); await refreshTree(dirname(e.path)); toast(t('toast.deleted'), 'ok');
}
function download(p: string): void { const a = h('a', { href: api.downloadUrl(p), download: basename(p) || 'workspace' }); document.body.append(a); a.click(); a.remove(); }
interface UItem { file: File; rel: string }
const SKIP = new Set(['node_modules', '.git', 'target', '.venv', '__pycache__']);
const BATCH_N = 200, BATCH_B = 50 * 1024 * 1024;
async function upload(dir: string, items: UItem[]): Promise<void> {
  if (!items.length) return;
  const skipped = items.filter((i) => i.rel.split('/').slice(0, -1).some((s) => SKIP.has(s)));
  if (skipped.length) {
    const names = [...new Set(skipped.flatMap((i) => i.rel.split('/').slice(0, -1).filter((s) => SKIP.has(s))))].join(', ');
    if (await confirmDlg(t('confirm.skipIgnored', { n: skipped.length, names }), t('common.ignore'))) { const set = new Set(skipped); items = items.filter((i) => !set.has(i)); }
  }
  if (!items.length) return;
  const total = items.reduce((a, i) => a + i.file.size, 0) || 1; let done = 0, sent = 0; const pt = progressToast(t('upload.sending', { n: items.length }));
  try {
    for (let i = 0; i < items.length;) {
      const batch: UItem[] = []; let sz = 0;
      while (i < items.length && batch.length < BATCH_N && (batch.length === 0 || sz + items[i].file.size <= BATCH_B)) { sz += items[i].file.size; batch.push(items[i++]); }
      await api.upload(dir, batch); done += sz; sent += batch.length; pt.set(t('upload.progress', { sent, total: items.length }), done / total);
    }
    pt.set(t('upload.done', { n: items.length }), 1); pt.close();
  } catch (e) { pt.close(0); toast(errText(e), 'err'); }
  expanded.add(dir); await refreshTree(); await refreshTree(dir);
}
const filesToItems = (fs: File[]): UItem[] => fs.map((f) => ({ file: f, rel: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name }));
function pickUpload(dir: string): void { const inp = h('input', { type: 'file', multiple: true }); inp.onchange = () => void upload(dir, filesToItems([...inp.files ?? []])); inp.click(); }
export function pickFolder(dir = target()): void { const inp = h('input', { type: 'file', webkitdirectory: true, multiple: true }); inp.onchange = () => void upload(dir, filesToItems([...inp.files ?? []])); inp.click(); }
const readAll = (r: FileSystemDirectoryReader): Promise<FileSystemEntry[]> => new Promise((res, rej) => { const out: FileSystemEntry[] = [];
  const next = () => r.readEntries((es) => { if (!es.length) res(out); else { out.push(...es); next(); } }, rej); next(); });
async function walk(e: FileSystemEntry, prefix: string, out: UItem[]): Promise<void> {
  if (e.isFile) { const file = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej)); out.push({ file, rel: prefix + e.name }); }
  else if (e.isDirectory) for (const c of await readAll((e as FileSystemDirectoryEntry).createReader())) await walk(c, prefix + e.name + '/', out);
}
async function collectDrop(dt: DataTransfer): Promise<UItem[]> {
  const entries = [...dt.items].filter((i) => i.kind === 'file').map((i) => i.webkitGetAsEntry?.() ?? null); // must be read synchronously
  const out: UItem[] = [];
  if (entries.some((e) => e)) { for (const e of entries) if (e) await walk(e, '', out); } else out.push(...filesToItems([...dt.files]));
  return out;
}
async function dropOn(ev: DragEvent, dir: string): Promise<void> {
  const mv = ev.dataTransfer?.getData('text/x-path');
  if (mv) { if (mv === dir || dirname(mv) === dir || dir.startsWith(mv + '/')) return; const to = join(dir, basename(mv));
    try { await api.rename(mv, to); renamePath(mv, to); await refreshTree(); await refreshTree(dir); } catch (e) { toast(errText(e), 'err'); } return; }
  if (!ev.dataTransfer) return;
  try { await upload(dir, await collectDrop(ev.dataTransfer)); } catch (e) { toast(errText(e), 'err'); }
}
function menu(x: number, y: number, e: FsEntry | null): void {
  const dir = e ? (e.dir ? e.path : dirname(e.path)) : '';
  contextMenu(x, y, [
    { label: t('menu.newFile'), run: () => void newEntry(dir, false) }, { label: t('menu.newFolder'), run: () => void newEntry(dir, true) },
    { label: t('menu.importFiles'), run: () => pickUpload(dir) }, { label: t('menu.importFolder'), run: () => pickFolder(dir) },
    ...(e ? [{ label: '', sep: true, run: () => undefined }, { label: t('menu.rename'), run: () => void rename(e) }, { label: t('menu.download'), run: () => download(e.path) },
      { label: t('menu.copyPath'), run: () => void navigator.clipboard?.writeText(e.path) }, { label: t('menu.terminalHere') + ' ▸', run: () => void import('./panels/termmenu').then((m) => m.terminalHere(x, y, dir)) },
      { label: '', sep: true, run: () => undefined }, { label: t('common.delete'), danger: true, run: () => void del(e) }] : []),
    { label: '', sep: true, run: () => undefined }, { label: t('common.refresh'), run: () => void refreshTree() }]);
}
async function createExamples(): Promise<void> {
  try { for (const [p, c] of Object.entries(examples())) await api.write(p, c); } catch (e) { toast(errText(e), 'err'); return; }
  expanded.add('examples'); await refreshTree(''); await load('examples'); render(); await openFile('examples/hello.py'); toast(t('toast.examplesCreated'), 'ok');
}
function key(ev: KeyboardEvent): void {
  const rows = [...treeEl.querySelectorAll<HTMLElement>('.trow')]; const i = rows.findIndex((r) => r.dataset.path === selected);
  const find = (p: string) => cache.get(dirname(p))?.find((x) => x.path === p);
  const go = (n: number) => { const r = rows[Math.max(0, Math.min(rows.length - 1, n))]; if (r) { selected = r.dataset.path!; render(); (treeEl.querySelector('.trow.sel') as HTMLElement)?.focus(); } };
  const cur = find(selected);
  switch (ev.key) {
    case 'ArrowDown': ev.preventDefault(); go(i + 1); break; case 'ArrowUp': ev.preventDefault(); go(i - 1); break;
    case 'ArrowRight': if (cur?.dir && !expanded.has(cur.path)) { ev.preventDefault(); void toggle(cur.path); } break;
    case 'ArrowLeft': if (cur?.dir && expanded.has(cur.path)) { ev.preventDefault(); void toggle(cur.path); } else if (cur && dirname(cur.path)) { selected = dirname(cur.path); render(); (treeEl.querySelector('.trow.sel') as HTMLElement)?.focus(); } break;
    case 'Enter': if (cur) { if (cur.dir) void toggle(cur.path); else void openFile(cur.path); } break;
    case 'F2': if (cur) { ev.preventDefault(); void rename(cur); } break;
    case 'Delete': if (cur) void del(cur); break;
  }
}
export function revealPath(p: string): void {
  for (let d = dirname(p); d; d = dirname(d)) expanded.add(d); selected = p; void refreshTree().then(() => (treeEl.querySelector('.trow.sel') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }));
}
export function newFileHere(): void { void newEntry(target(), false); }
export function mountTree(el: HTMLElement): void {
  treeEl = h('div', { class: 'tree', role: 'tree', 'aria-label': t('aria.files'), onKeydown: key });
  welcome = h('div', { class: 'welcome hidden' }, h('p', null, t('welcome.empty')), h('p', { class: 'dim' }, t('welcome.offer')), h('button', { class: 'primary', onClick: () => void createExamples() }, t('welcome.create')));
  rootEl = h('div', { class: 'explorer-body', onContextmenu: (e: MouseEvent) => { if (e.target === rootEl || e.target === treeEl) { e.preventDefault(); menu(e.clientX, e.clientY, null); } },
    onDragover: (e: DragEvent) => { e.preventDefault(); }, onDrop: (e: DragEvent) => { e.preventDefault(); void dropOn(e, ''); } }, treeEl, welcome);
  el.append(h('div', { class: 'ph' }, h('span', null, t('panel.explorer').toUpperCase()), h('span', { class: 'grow' }),
    iconBtn('newfile', t('tip.newFile'), () => void newEntry(target(), false)), iconBtn('newfolder', t('tip.newFolder'), () => void newEntry(target(), true)),
    iconBtn('upload', t('tip.importFiles'), () => pickUpload(target())), iconBtn('uploadfolder', t('tip.importFolder'), () => pickFolder(target())), iconBtn('refresh', t('common.refresh'), () => void refreshTree())), rootEl);
  void refreshTree().then(async () => { await Promise.all([...expanded].filter((d) => d && !cache.has(d)).map(load)); render(); });
}
