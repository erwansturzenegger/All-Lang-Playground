import type { Extension } from '@codemirror/state';
import { basename, ext } from './util';
import { t } from './i18n';
import { state } from './state';

const extOf = (path: string) => basename(path).toLowerCase() === 'dockerfile' ? '.dockerfile' : ext(path);
/** Installed language plugin that claims this file extension. */
const pluginLang = (e: string) => state.langs.find((l) => l.extensions?.includes(e));
const NAMES: Record<string, string> = { '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.jsx': 'JSX', '.ts': 'TypeScript', '.tsx': 'TSX', '.py': 'Python', '.java': 'Java', '.c': 'C', '.h': 'C', '.cpp': 'C++', '.cc': 'C++', '.hpp': 'C++', '.rs': 'Rust', '.go': 'Go', '.php': 'PHP', '.rb': 'Ruby', '.kt': 'Kotlin', '.kts': 'Kotlin', '.scala': 'Scala', '.cs': 'C#', '.lua': 'Lua', '.sql': 'SQL', '.html': 'HTML', '.htm': 'HTML', '.css': 'CSS', '.json': 'JSON', '.md': 'Markdown', '.xml': 'XML', '.svg': 'SVG', '.yml': 'YAML', '.yaml': 'YAML', '.sh': 'Shell', '.bash': 'Shell', '.toml': 'TOML', '.dockerfile': 'Dockerfile' };
export function langLabel(path: string): string {
  const e = extOf(path); return NAMES[e] ?? pluginLang(e)?.name ?? t('lang.text');
}
/** Syntax mode plus language-aware completion (keywords, snippets, document words). */
export async function loadLanguage(path: string): Promise<Extension | null> {
  const e = extOf(path);
  try {
    const [m, c] = await Promise.all([import('./cm-modes'), import('./lang-complete')]); const pl = pluginLang(e);
    const pk = pl && (pl.codemirror ?? pl.id).toLowerCase();
    const key = pk && m.byKey[pk] ? pk : m.extKey[e] ?? null;
    const l = key ? m.byKey[key] : undefined;
    return [l ? await l() : [], c.completionsFor(key)];
  } catch { return null; }
}
