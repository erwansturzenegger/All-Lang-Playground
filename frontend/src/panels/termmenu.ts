// "Terminal here" menu: languages (detected one first), then a version list when several are installed.
import { api, type LangInfo } from '../api';
import { tx } from '../i18n-x';
import { state, langName } from '../state';
import { contextMenu } from '../util';
import { newTerminal } from './bottom';

export async function terminalHere(x: number, y: number, dir: string): Promise<void> {
  let det = ''; try { det = (await api.detect(dir)).lang; } catch { /* no detection for this folder */ }
  const all: Pick<LangInfo, 'id' | 'name' | 'icon' | 'versions' | 'defaultVersion'>[] = state.langs.some((l) => l.id === 'core') ? [...state.langs] : [{ id: 'core', name: tx('tm.core'), icon: '🐚' }, ...state.langs];
  if (det && !all.some((l) => l.id === det)) all.push({ id: det, name: langName(det), icon: '' });
  all.sort((a, b) => Number(b.id === det) - Number(a.id === det));
  contextMenu(x, y, all.map((l) => {
    const vs = (l.versions ?? []).filter((v) => v.installed); const known = state.langs.some((k) => k.id === l.id);
    const label = `${l.icon ? l.icon + ' ' : ''}${l.name}${vs.length > 1 ? ' ▸' : ''}${l.id === det ? ' · ' + tx('tm.detected') : known ? '' : ' · ' + tx('tm.notInstalled')}`;
    return { label, run: () => {
      if (vs.length < 2) { void newTerminal(l.id, dir); return; }
      contextMenu(x, y, vs.map((v) => ({ label: `${l.name} ${v.version}${v.isDefault ? ' · ' + tx('tm.default') : ''}`, run: () => void newTerminal(l.id, dir, v.version) })));
    } };
  }));
}
