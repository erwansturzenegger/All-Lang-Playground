// Recently opened files (File > Open Recent, Welcome). Most recent first, at most 15.
import { store } from './util';

let list: string[] = store.get<string[]>('recent', []);
const subs = new Set<() => void>();
export const recentFiles = (): readonly string[] => list;
export const onRecent = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const set = (l: string[]) => { list = l; store.set('recent', l); subs.forEach((f) => f()); };
export const pushRecent = (path: string) => set([path, ...list.filter((p) => p !== path)].slice(0, 15));
export const forgetRecent = (path: string) => set(list.filter((p) => p !== path && !p.startsWith(path + '/')));
export const renameRecent = (from: string, to: string) => set(list.map((p) => (p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p)));
export const clearRecent = () => set([]);
