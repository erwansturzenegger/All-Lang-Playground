import { api, errText, type FsEntry } from './api';
import { t, tn } from './i18n';
import { h, icon, fileBadge, toast, confirmDlg, contextMenu, basename, dirname, join, store, progressToast, visible, SEP, type MenuItem } from './util';
import { commandLabel } from './commands';
import { showPanel } from './layout';
import { forgetRecent, renameRecent } from './recent';
import { ibtn, panelHead, tip } from './panels/ui';
import { terminalItems } from './panels/bottom';
import { openFile, closePath, renamePath, openPaths, reloadFromDisk } from './editor';
import { canFormat, formatPaths } from './format';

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

// Folders first, then names as people read them: "#2" before "#10", case ignored.
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const compareEntries = (a: FsEntry, b: FsEntry) => a.dir !== b.dir ? (a.dir ? -1 : 1) : collator.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

const cache = new Map<string, FsEntry[]>();
const expanded = new Set<string>(store.get<string[]>('tree.open', ['']));
const sel = new Set<string>(); let focus = ''; let anchor = '';
let clip: { cut: boolean; paths: string[] } | null = null;
const auto = { on: store.get('tree.autoRefresh', true) };
let treeEl: HTMLElement; let rootEl: HTMLElement; let welcome: HTMLElement;
// inline editing: a rename in place, or a temporary row at the top of the target folder
type Edit = { kind: 'rename'; path: string } | { kind: 'create'; dir: string; asDir: boolean };
let editing: Edit | null = null; let editEl: HTMLInputElement | null = null; let rendering = false; let committing = false;
const loading = new Map<string, Promise<void>>();

function load(dir: string): Promise<void> {
  const cur = loading.get(dir); if (cur) return cur;
  const p = (async () => {
    try { cache.set(dir, (await api.list(dir)).sort(compareEntries)); } catch (e) { toast(t('err.readDir', { dir: dir || '/', err: errText(e) }), 'err'); expanded.delete(dir); cache.delete(dir); }
    finally { loading.delete(dir); }
  })();
  loading.set(dir, p); return p;
}
export async function refreshTree(dir?: string): Promise<void> {
  const dirs = dir === undefined ? [...expanded] : [dir];
  await Promise.all(dirs.filter((d) => expanded.has(d) || d === '').map(load)); prune(); render();
}
const persistOpen = () => store.set('tree.open', [...expanded]);
const entry = (p: string) => cache.get(dirname(p))?.find((x) => x.path === p);
const isDir = (p: string) => p === '' || !!entry(p)?.dir;
/** Folder that receives new entries: the focused folder, or the folder of the focused file. */
function target(): string { return isDir(focus) ? focus : dirname(focus); }
const inside = (p: string, root: string) => root === '' || p === root || p.startsWith(root + '/');

/** Visible paths, in display order. */
function order(): string[] {
  const out: string[] = [];
  const walk = (d: string) => { for (const e of cache.get(d) ?? []) { out.push(e.path); if (e.dir && expanded.has(e.path)) walk(e.path); } };
  walk(''); return out;
}
/** Selected paths in display order, without those inside another selected folder. */
function selection(): string[] {
  const s = order().filter((p) => sel.has(p)); return s.filter((p) => !s.some((q) => q !== p && p.startsWith(q + '/')));
}
/** Drops selected or focused paths that no longer exist. */
function prune(): void {
  const known = new Set(order());
  for (const p of [...sel]) if (!known.has(p)) sel.delete(p);
  if (focus && !known.has(focus)) focus = [...sel][0] ?? '';
}
function selectOnly(p: string): void { sel.clear(); if (p) sel.add(p); focus = anchor = p; }
function selectRange(from: string, to: string): void {
  const rows = order(); let i = rows.indexOf(from); const j = rows.indexOf(to); if (j < 0) return; if (i < 0) i = j;
  sel.clear(); for (const p of rows.slice(Math.min(i, j), Math.max(i, j) + 1)) sel.add(p);
}
const focusRow = () => (treeEl.querySelector('.trow.focus') as HTMLElement | null)?.focus({ preventScroll: false });

function rowFor(e: FsEntry, depth: number): HTMLElement {
  const open = e.dir && expanded.has(e.path); const isSel = sel.has(e.path); const renaming = editing?.kind === 'rename' && editing.path === e.path && !!editEl;
  return h('div', { class: 'trow' + (isSel ? ' sel' : '') + (e.path === focus ? ' focus' : '') + (clip?.cut && clip.paths.includes(e.path) ? ' cut' : ''),
    role: 'treeitem', 'aria-expanded': e.dir ? String(open) : null, 'aria-selected': String(isSel), 'aria-level': String(depth + 1), 'data-path': e.path,
    tabindex: e.path === focus ? '0' : '-1', style: `padding-left:${8 + depth * 12}px;--d:${depth}`, draggable: renaming ? null : 'true', title: e.path,
    onClick: (ev: MouseEvent) => {
      if (ev.ctrlKey || ev.metaKey) { if (sel.has(e.path)) sel.delete(e.path); else sel.add(e.path); focus = anchor = e.path; render(); return; }
      if (ev.shiftKey) { selectRange(anchor || e.path, e.path); focus = e.path; render(); return; }
      selectOnly(e.path); if (e.dir) void toggle(e.path); else void openFile(e.path); render();
    },
    onContextmenu: (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); if (!sel.has(e.path)) selectOnly(e.path); else focus = e.path; render(); menu(ev.clientX, ev.clientY, false); },
    onDragstart: (ev: DragEvent) => {
      const paths = sel.has(e.path) ? selection() : [e.path];
      ev.dataTransfer?.setData('text/x-paths', JSON.stringify(paths)); ev.dataTransfer?.setData('text/plain', paths.join('\n'));
    },
    onDragover: (ev: DragEvent) => { if (e.dir) { ev.preventDefault(); (ev.currentTarget as HTMLElement).classList.add('drop'); } },
    onDragleave: (ev: DragEvent) => { (ev.currentTarget as HTMLElement).classList.remove('drop'); },
    onDrop: (ev: DragEvent) => { if (e.dir) { ev.preventDefault(); ev.stopPropagation(); (ev.currentTarget as HTMLElement).classList.remove('drop'); void dropOn(ev, e.path); } },
  }, e.dir ? h('span', { class: 'chev' + (open ? ' open' : '') }, icon('chev', 12)) : h('span', { class: 'chev' }),
    e.dir ? h('span', { class: 'fb dir' }, icon('folder', 14)) : fileBadge(e.name), renaming ? editEl : h('span', { class: 'tn' }, e.name));
}
function createRow(depth: number, asDir: boolean): HTMLElement {
  return h('div', { class: 'trow editing', role: 'treeitem', 'aria-selected': 'false', 'aria-level': String(depth + 1), style: `padding-left:${8 + depth * 12}px;--d:${depth}` },
    h('span', { class: 'chev' }), asDir ? h('span', { class: 'fb dir' }, icon('folder', 14)) : h('span', { class: 'fb' }, icon('file', 14)), editEl);
}
function build(dir: string, depth: number, out: HTMLElement[]): void {
  if (editing?.kind === 'create' && editing.dir === dir && editEl) out.push(createRow(depth, editing.asDir));
  for (const e of cache.get(dir) ?? []) { out.push(rowFor(e, depth)); if (e.dir && expanded.has(e.path)) build(e.path, depth + 1, out); }
}
export function render(): void {
  if (!treeEl) return; const rows: HTMLElement[] = []; build('', 0, rows);
  const had = treeEl.contains(document.activeElement); const inEdit = !!editEl && document.activeElement === editEl; const caret = inEdit ? [editEl!.selectionStart ?? 0, editEl!.selectionEnd ?? 0] as const : null;
  rendering = true; treeEl.replaceChildren(...rows); rendering = false;
  treeEl.setAttribute('tabindex', rows.some((r) => r.tabIndex === 0) ? '-1' : '0');
  if (inEdit) { editEl!.focus({ preventScroll: true }); editEl!.setSelectionRange(caret![0], caret![1]); }
  else if (had) (treeEl.querySelector('.trow.focus') as HTMLElement | null)?.focus({ preventScroll: true });
  welcome.classList.toggle('hidden', !(cache.has('') && cache.get('')!.length === 0 && !editing));
}
async function toggle(p: string): Promise<void> {
  if (expanded.has(p)) expanded.delete(p); else { expanded.add(p); if (!cache.has(p)) await load(p); }
  persistOpen(); render();
}
function collapseAll(): void { expanded.clear(); expanded.add(''); persistOpen(); if (focus.includes('/')) selectOnly(focus.slice(0, focus.indexOf('/'))); prune(); render(); }
async function expandTo(p: string): Promise<void> { const ds: string[] = []; for (let d = dirname(p); d; d = dirname(d)) ds.unshift(d); for (const d of ds) { expanded.add(d); if (!cache.has(d)) await load(d); } persistOpen(); }

// ---- file operations ----
function openEdit(ed: Edit, value: string, label: string): void {
  endEdit(); editing = ed;
  const inp = editEl = h('input', { class: 'tedit', value, spellcheck: 'false', autocomplete: 'off', 'aria-label': label,
    onClick: (e: Event) => e.stopPropagation(), onDblclick: (e: Event) => e.stopPropagation(), onContextmenu: (e: Event) => e.stopPropagation(), onMousedown: (e: Event) => e.stopPropagation(),
    onInput: () => inp.removeAttribute('aria-invalid'),
    onKeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); void commitEdit(); } else if (e.key === 'Escape') { e.preventDefault(); endEdit(); render(); focusRow(); } },
    onBlur: () => { if (!rendering && !committing && editEl === inp) void commitEdit(); } });
  render();
  requestAnimationFrame(() => { if (editEl !== inp) return; inp.focus(); const dot = ed.kind === 'rename' && !isDir(ed.path) ? value.lastIndexOf('.') : -1; inp.setSelectionRange(0, dot > 0 ? dot : value.length); inp.scrollIntoView({ block: 'nearest' }); });
}
function endEdit(): void { editing = null; editEl = null; }
async function commitEdit(): Promise<void> {
  const ed = editing, inp = editEl; if (!ed || !inp || committing) return;
  const v = inp.value.trim(); const invalid = (msg: string) => { inp.setAttribute('aria-invalid', 'true'); toast(msg, 'err'); inp.focus(); return false; };
  if (!v || (ed.kind === 'rename' && v === basename(ed.path))) { endEdit(); render(); return; }
  committing = true;
  try {
    const ok = ed.kind === 'create' ? await commitCreate(ed.dir, ed.asDir, v, invalid) : await commitRename(ed.path, v, invalid);
    if (ok && editEl === inp) endEdit();
  } finally { committing = false; }
}
const taken = (dir: string, name: string) => (cache.get(dir) ?? []).some((x) => x.name.toLowerCase() === name.toLowerCase());
async function commitCreate(dir: string, asDir: boolean, name: string, invalid: (m: string) => boolean): Promise<boolean> {
  const rel = name.replace(/^\/+|\/+$/g, ''); if (!rel) return invalid(t('pn.nameEmpty'));
  if (!rel.includes('/') && taken(dir, rel)) return invalid(t('pn.exists', { name: rel }));
  const p = join(dir, rel);
  try { if (asDir) await api.mkdir(p); else await api.write(p, ''); } catch (e) { return invalid(errText(e)); }
  endEdit(); if (dir) expanded.add(dir); await load(dir); await expandTo(p); if (asDir) { expanded.add(p); await load(p); } await refreshTree();
  selectOnly(p); render(); if (!asDir) await openFile(p); return true;
}
async function commitRename(p: string, name: string, invalid: (m: string) => boolean): Promise<boolean> {
  if (name.includes('/')) return invalid(t('pn.nameEmpty'));
  if (taken(dirname(p), name)) return invalid(t('pn.exists', { name }));
  const to = join(dirname(p), name);
  try { await api.rename(p, to); } catch (x) { return invalid(errText(x)); }
  endEdit(); renamePath(p, to); renameRecent(p, to); movedTree(p, to); selectOnly(to); await refreshTree(dirname(p)); focusRow(); return true;
}
/** New file or folder: an input row appears in the target folder (the Explorer is shown first). */
export async function startCreate(asDir: boolean, dir = target()): Promise<void> {
  showPanel('explorer');
  if (dir) { expanded.add(dir); persistOpen(); if (!cache.has(dir)) await load(dir); }
  openEdit({ kind: 'create', dir, asDir }, '', t(asDir ? 'tree.newFolderName' : 'tree.newFileName'));
}
function rename(p: string): void { if (entry(p)) openEdit({ kind: 'rename', path: p }, basename(p), t('tree.rename')); }
/** Keeps the open state of folders that moved. */
function movedTree(from: string, to: string): void {
  for (const d of [...expanded]) if (inside(d, from) && from !== '') { expanded.delete(d); expanded.add(to + d.slice(from.length)); }
  for (const d of [...cache.keys()]) if (from !== '' && inside(d, from)) cache.delete(d);
  persistOpen();
}
async function del(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const one = paths.length === 1 ? paths[0] : null;
  const msg = one ? t(isDir(one) ? 'confirm.deleteFolder' : 'confirm.deleteFile', { name: basename(one) }) : tn('confirm.deleteMany', paths.length);
  if (!await confirmDlg(msg, t('common.delete'), true)) return;
  const rows = order(); const next = rows.slice(rows.indexOf(paths[paths.length - 1]) + 1).find((p) => !paths.some((q) => inside(p, q)));
  let ok = 0;
  for (const p of paths) {
    try { await api.remove(p); ok++; closePath(p); forgetRecent(p); movedTree(p, p); for (const d of [...expanded]) if (inside(d, p)) expanded.delete(d); } catch (x) { toast(`${basename(p)}: ${errText(x)}`, 'err'); }
  }
  persistOpen(); await refreshTree(); selectOnly(next ?? dirname(paths[0])); prune(); render();
  if (ok) toast(one ? t('toast.deleted') : tn('toast.deletedMany', ok), 'ok');
}
function download(paths: string[]): void {
  const a = h('a', { href: api.downloadUrl(paths.length ? paths : ''), download: paths.length === 1 ? basename(paths[0]) : 'selection.tar.gz' });
  document.body.append(a); a.click(); a.remove();
}
function copyText(s: string): void { void navigator.clipboard?.writeText(s).then(() => toast(t('toast.copied'), 'ok', 1500), () => toast(t('err.clipboard'), 'err')); }
function setClip(cut: boolean, paths: string[]): void { if (!paths.length) return; clip = { cut, paths }; render(); toast(tn(cut ? 'toast.cut' : 'toast.copiedItems', paths.length), 'info', 1500); }
/** "name copy.ext", "name copy 2.ext"… free in dir. */
function freeName(dir: string, name: string, folder: boolean): string {
  const taken = new Set((cache.get(dir) ?? []).map((e) => e.name.toLowerCase())); if (!taken.has(name.toLowerCase())) return name;
  const i = folder ? -1 : name.lastIndexOf('.'); const base = i > 0 ? name.slice(0, i) : name, ext = i > 0 ? name.slice(i) : '';
  for (let n = 1; ; n++) { const c = `${base} ${t('tree.copySuffix')}${n > 1 ? ' ' + n : ''}${ext}`; if (!taken.has(c.toLowerCase())) return c; }
}
/** Copies (or moves, for a cut) paths into dir. */
async function transfer(paths: string[], dir: string, move: boolean): Promise<void> {
  await load(dir); const done: string[] = [];
  for (const p of paths) {
    if (move && (dirname(p) === dir || inside(dir, p))) continue;
    const to = join(dir, move ? basename(p) : freeName(dir, basename(p), isDir(p)));
    try {
      if (move) { await api.rename(p, to); renamePath(p, to); renameRecent(p, to); movedTree(p, to); } else await api.copy(p, to);
      done.push(to); if (!move) cache.get(dir)?.push({ name: basename(to), path: to, dir: isDir(p), size: 0, mtime: 0 });
    } catch (x) { toast(`${basename(p)}: ${errText(x)}`, 'err'); }
  }
  if (dir) expanded.add(dir); await expandTo(join(dir, 'x')); await refreshTree();
  if (done.length) { sel.clear(); for (const p of done) sel.add(p); focus = anchor = done[0]; render(); }
}
async function paste(dir: string): Promise<void> {
  if (!clip) return; const c = clip; if (c.cut) clip = null;
  await transfer(c.paths, dir, c.cut);
}
async function duplicate(paths: string[]): Promise<void> {
  for (const p of paths) await transfer([p], dirname(p), false);
}

// ---- upload ----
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
  if (dir) expanded.add(dir); await refreshTree(); await refreshTree(dir);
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
  const raw = ev.dataTransfer?.getData('text/x-paths');
  if (raw) { let paths: string[] = []; try { paths = JSON.parse(raw) as string[]; } catch { /* not ours */ }
    await transfer(paths, dir, !(ev.ctrlKey || ev.altKey)); return; }
  if (!ev.dataTransfer) return;
  try { await upload(dir, await collectDrop(ev.dataTransfer)); } catch (e) { toast(errText(e), 'err'); }
}

// ---- menu ----
function menu(x: number, y: number, onRoot: boolean): void {
  const paths = onRoot ? [] : selection(); const ents = paths.map((p) => ({ path: p, dir: isDir(p) }));
  const one = ents.length === 1 ? ents[0] : null; const dir = onRoot ? '' : one ? (one.dir ? one.path : dirname(one.path)) : target();
  const folderCtx = onRoot || one?.dir; const L = commandLabel;
  const create: MenuItem[] = []; const edit: MenuItem[] = []; const danger: MenuItem[] = [];
  if (one && !one.dir) create.push({ label: t('menu.open'), run: () => void openFile(one.path) });
  if (folderCtx) create.push({ label: L('file.newFile'), run: () => void startCreate(false, dir) }, { label: L('file.newFolder'), run: () => void startCreate(true, dir) },
    { label: L('file.importFiles'), run: () => pickUpload(dir) }, { label: L('file.importFolder'), run: () => pickFolder(dir) });
  if (paths.length) edit.push({ label: t('menu.cut'), run: () => setClip(true, paths) }, { label: t('menu.copy'), run: () => setClip(false, paths) });
  edit.push({ label: clip ? tn('menu.pasteN', clip.paths.length) : t('menu.paste'), disabled: !clip, run: () => void paste(dir) });
  if (paths.length) edit.push({ label: t('menu.duplicate'), run: () => void duplicate(paths) });
  if (one) edit.push({ label: t('menu.rename'), run: () => rename(one.path) });
  if (canFormat(onRoot ? [{ path: '', dir: true }] : ents)) edit.push({ label: t(onRoot || paths.length > 1 || one?.dir ? 'menu.formatAll' : 'menu.format'), run: () => void formatPaths(onRoot ? [''] : paths) });
  edit.push({ label: paths.length > 1 ? tn('menu.downloadN', paths.length) : onRoot ? L('file.downloadWorkspace') : t('menu.download'), run: () => download(paths) });
  if (paths.length) edit.push({ label: t(paths.length > 1 ? 'menu.copyPaths' : 'menu.copyPath'), run: () => copyText(paths.join('\n')) });
  if (onRoot || one) edit.push({ label: t('menu.terminalHere'), run: () => undefined, sub: terminalItems(dir) });
  if (paths.length) danger.push({ label: paths.length > 1 ? tn('menu.deleteN', paths.length) : t('common.delete'), danger: true, run: () => void del(paths) });
  contextMenu(x, y, [create, edit, danger].filter((g) => g.length).flatMap((g, i) => (i ? [SEP, ...g] : g)));
}
function moreMenu(btn: HTMLElement): void {
  const r = btn.getBoundingClientRect(); const L = commandLabel;
  contextMenu(r.left, r.bottom + 2, [{ label: L('file.importFiles'), run: () => pickUpload(target()) }, { label: L('file.importFolder'), run: () => pickFolder(target()) }, { label: L('file.downloadWorkspace'), run: () => download([]) },
    SEP, { label: t('menu.autoRefresh'), checked: auto.on, run: () => setAutoRefresh(!auto.on) }]);
}
export const importFiles = () => { showPanel('explorer'); pickUpload(target()); };
export const importFolder = () => { showPanel('explorer'); pickFolder(target()); };
export const downloadWorkspace = () => download([]);

// ---- auto-refresh: polls the mtime of the shown folders and of the open files ----
const mtimes = new Map<string, number>(); const warned = new Map<string, number>(); let polling = false;
function setAutoRefresh(v: boolean): void { auto.on = v; store.set('tree.autoRefresh', v); toast(t(v ? 'toast.autoRefreshOn' : 'toast.autoRefreshOff')); if (v) void poll(); }
async function poll(): Promise<void> {
  if (!auto.on || !visible() || polling || !treeEl) return; polling = true;
  try {
    const dirs = [...expanded].filter((d) => d === '' || cache.has(d)); const files = openPaths();
    const st = await api.stat([...new Set([...dirs, ...files])]);
    const changedDirs: string[] = []; const changedFiles: string[] = [];
    for (const e of st) {
      const cur = e.exists ? e.mtime : -1; const prev = mtimes.get(e.path); mtimes.set(e.path, cur);
      const isDirPath = dirs.includes(e.path);
      // a file seen for the first time may have changed between its opening and this poll: compare its content once
      if (prev === undefined && !isDirPath && e.exists) { changedFiles.push(e.path); continue; }
      if (prev === undefined || prev === cur) continue;
      if (isDirPath) { if (e.exists) changedDirs.push(e.path); else if (e.path) { expanded.delete(e.path); cache.delete(e.path); } }
      else if (e.exists) changedFiles.push(e.path);
    }
    if (changedDirs.length) { await Promise.all(changedDirs.map(load)); prune(); render(); }
    for (const p of changedFiles) {
      if (await reloadFromDisk(p) === 'conflict' && warned.get(p) !== mtimes.get(p)) { warned.set(p, mtimes.get(p)!); toast(t('toast.changedOnDisk', { name: basename(p) }), 'err', 8000); }
    }
  } catch { /* offline: next tick */ } finally { polling = false; }
}

async function createExamples(): Promise<void> {
  try { for (const [p, c] of Object.entries(examples())) await api.write(p, c); } catch (e) { toast(errText(e), 'err'); return; }
  expanded.add('examples'); await refreshTree(''); await load('examples'); render(); await openFile('examples/hello.py'); toast(t('toast.examplesCreated'), 'ok');
}

function key(ev: KeyboardEvent): void {
  const rows = order(); const i = rows.indexOf(focus); const mod = ev.ctrlKey || ev.metaKey; const k = ev.key.toLowerCase();
  const go = (n: number) => { const p = rows[Math.max(0, Math.min(rows.length - 1, n))]; if (!p) return;
    if (ev.shiftKey) { selectRange(anchor || p, p); focus = p; } else if (mod) focus = p; else selectOnly(p);
    render(); focusRow(); (treeEl.querySelector('.trow.focus') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }); };
  const cur = focus ? entry(focus) : undefined; const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
  if (ev.shiftKey && ev.altKey && ev.code === 'KeyF') { stop(); void formatPaths(selection().length ? selection() : ['']); return; }
  if (mod && ev.altKey && ev.code === 'KeyC') { stop(); copyText(selection().join('\n')); return; }
  if (mod && !ev.altKey && !ev.shiftKey) {
    switch (k) {
      case 'a': stop(); for (const p of rows) sel.add(p); render(); return;
      case 'c': stop(); setClip(false, selection()); return;
      case 'x': stop(); setClip(true, selection()); return;
      case 'v': stop(); void paste(target()); return;
      case 'd': stop(); void duplicate(selection()); return;
      case ' ': stop(); if (focus) { if (sel.has(focus)) sel.delete(focus); else sel.add(focus); anchor = focus; render(); } return;
    }
  }
  switch (ev.key) {
    case 'ArrowDown': stop(); go(i + 1); break; case 'ArrowUp': stop(); go(i < 0 ? 0 : i - 1); break;
    case 'Home': stop(); go(0); break; case 'End': stop(); go(rows.length - 1); break;
    case 'ArrowRight': if (cur?.dir) { stop(); if (!expanded.has(cur.path)) void toggle(cur.path); else go(i + 1); } break;
    case 'ArrowLeft': stop(); if (cur?.dir && expanded.has(cur.path)) void toggle(cur.path); else if (cur && dirname(cur.path)) { selectOnly(dirname(cur.path)); render(); focusRow(); } break;
    case 'Enter': if (cur) { stop(); if (cur.dir) void toggle(cur.path); else void openFile(cur.path); } break;
    case 'F2': if (cur) { stop(); rename(cur.path); } break;
    case 'Delete': if (sel.size) { stop(); void del(selection()); } break;
    case 'Escape': if (clip || sel.size > 1) { stop(); clip = null; selectOnly(focus); render(); } break;
    case 'ContextMenu': { stop(); const r = treeEl.querySelector('.trow.focus')?.getBoundingClientRect(); if (r) { if (!sel.has(focus)) selectOnly(focus); menu(r.left + 24, r.bottom, false); } break; }
  }
}
/** Shows the Explorer, expands the parents of p, selects it and scrolls it into view. */
export function revealPath(p: string): void {
  showPanel('explorer');
  void expandTo(p).then(() => { selectOnly(p); return refreshTree(); }).then(() => (treeEl.querySelector('.trow.focus') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' }));
}
export function newFileHere(): void { void startCreate(false); }
export function mountTree(el: HTMLElement): void {
  treeEl = h('div', { class: 'tree', role: 'tree', 'aria-label': t('aria.files'), 'aria-multiselectable': 'true', tabindex: '0', onKeydown: key,
    onFocus: (e: FocusEvent) => { if (e.target === treeEl && !focus) { const first = order()[0]; if (first) { selectOnly(first); render(); focusRow(); } } } });
  welcome = h('div', { class: 'empty-state hidden' }, h('div', { class: 'es-t' }, t('pn.emptyTitle')), h('div', { class: 'es-h' }, t('pn.emptyHint')),
    h('div', { class: 'es-b' }, h('button', { class: 'btn', type: 'button', onClick: () => void startCreate(false, '') }, icon('newfile', 14), commandLabel('file.newFile')),
      h('button', { class: 'btn', type: 'button', onClick: () => pickFolder('') }, icon('uploadfolder', 14), commandLabel('file.importFolder'))),
    h('button', { class: 'btn quiet sm', type: 'button', onClick: () => void createExamples() }, t('pn.examples')));
  rootEl = h('div', { class: 'explorer-body',
    onClick: (e: MouseEvent) => { if (e.target === rootEl || e.target === treeEl) { sel.clear(); focus = anchor = ''; render(); } },
    onContextmenu: (e: MouseEvent) => { if (e.target === rootEl || e.target === treeEl) { e.preventDefault(); sel.clear(); focus = ''; render(); menu(e.clientX, e.clientY, true); } },
    onDragover: (e: DragEvent) => { e.preventDefault(); }, onDrop: (e: DragEvent) => { e.preventDefault(); void dropOn(e, ''); } }, treeEl, welcome);
  const more = ibtn('more', t('pn.more'), () => moreMenu(more)); more.setAttribute('aria-haspopup', 'menu');
  el.append(panelHead(t('pn.workspace'), ibtn('newfile', tip('file.newFile'), () => void startCreate(false)), ibtn('newfolder', tip('file.newFolder'), () => void startCreate(true)),
    ibtn('refresh', t('common.refresh'), () => void refreshTree()), ibtn('collapse', t('menu.collapseAll'), collapseAll), more), rootEl);
  void refreshTree().then(async () => { await Promise.all([...expanded].filter((d) => d && !cache.has(d)).map(load)); render(); });
  window.setInterval(() => void poll(), 2000);
  document.addEventListener('visibilitychange', () => void poll()); window.addEventListener('focus', () => void poll());
}
