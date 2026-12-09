// "Format": runs the formatter declared by each language plugin (manifest `format`) on files or folders.
import { api, errText } from './api';
import { t, tn } from './i18n';
import { toast, ext } from './util';
import { saveUnder, openPaths, reloadFromDisk } from './editor';
import { state } from './state';

const formattable = () => new Set(state.langs.filter((l) => l.installed).flatMap((l) => l.formats ?? []));

/** True when at least one of the entries could be formatted (folders always qualify). */
export function canFormat(entries: { path: string; dir: boolean }[]): boolean {
  const exts = formattable(); return entries.some((e) => e.dir || exts.has(ext(e.path)));
}

let busy = false;
export async function formatPaths(paths: string[]): Promise<void> {
  if (!paths.length || busy) return;
  busy = true;
  try {
    if (!await saveUnder(paths)) return;
    toast(t('fmt.running'), 'info', 1500);
    let res; try { res = await api.format(paths); } catch (e) { toast(t('fmt.failed', { err: errText(e) }), 'err', 6000); return; }
    const under = (p: string) => paths.some((r) => r === '' || p === r || p.startsWith(r + '/'));
    await Promise.all(openPaths().filter(under).map((p) => reloadFromDisk(p)));
    for (const f of res.failed) toast(t('fmt.langFailed', { lang: f.lang, err: f.error.split('\n').slice(0, 6).join('\n') }), 'err', 8000);
    if (res.formatted.length) toast(tn('fmt.done', res.formatted.length), 'ok');
    else if (!res.failed.length) toast(res.unsupported.length ? t('fmt.unsupported', { exts: res.unsupported.join(', ') }) : t('fmt.nothing'));
  } finally { busy = false; }
}
