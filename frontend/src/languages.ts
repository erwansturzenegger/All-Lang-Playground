import type { Extension } from '@codemirror/state';
import type { LanguageSupport, StreamParser } from '@codemirror/language';
import { basename, ext } from './util';
import { t } from './i18n';

type Loader = () => Promise<Extension>;
const legacy = (load: () => Promise<StreamParser<unknown>>): Loader => async () => {
  const { StreamLanguage } = await import('@codemirror/language'); return StreamLanguage.define(await load());
};
const L = (p: Promise<LanguageSupport>): Promise<Extension> => p;
const clike = (k: 'kotlin' | 'scala' | 'csharp'): Loader => legacy(async () => (await import('@codemirror/legacy-modes/mode/clike'))[k] as StreamParser<unknown>);

const byExt: Record<string, Loader> = {
  '.js': () => L(import('@codemirror/lang-javascript').then((m) => m.javascript())),
  '.mjs': () => byExt['.js'](), '.cjs': () => byExt['.js'](),
  '.jsx': () => L(import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true }))),
  '.ts': () => L(import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true }))),
  '.tsx': () => L(import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true, jsx: true }))),
  '.py': () => L(import('@codemirror/lang-python').then((m) => m.python())),
  '.java': () => L(import('@codemirror/lang-java').then((m) => m.java())),
  '.c': () => L(import('@codemirror/lang-cpp').then((m) => m.cpp())), '.h': () => byExt['.c'](), '.cpp': () => byExt['.c'](), '.cc': () => byExt['.c'](), '.hpp': () => byExt['.c'](),
  '.rs': () => L(import('@codemirror/lang-rust').then((m) => m.rust())),
  '.go': () => L(import('@codemirror/lang-go').then((m) => m.go())),
  '.php': () => L(import('@codemirror/lang-php').then((m) => m.php())),
  '.html': () => L(import('@codemirror/lang-html').then((m) => m.html())), '.htm': () => byExt['.html'](),
  '.css': () => L(import('@codemirror/lang-css').then((m) => m.css())),
  '.json': () => L(import('@codemirror/lang-json').then((m) => m.json())),
  '.md': () => L(import('@codemirror/lang-markdown').then((m) => m.markdown())),
  '.sql': () => L(import('@codemirror/lang-sql').then((m) => m.sql())),
  '.xml': () => L(import('@codemirror/lang-xml').then((m) => m.xml())), '.svg': () => byExt['.xml'](),
  '.yml': () => L(import('@codemirror/lang-yaml').then((m) => m.yaml())), '.yaml': () => byExt['.yml'](),
  '.sh': legacy(async () => (await import('@codemirror/legacy-modes/mode/shell')).shell), '.bash': () => byExt['.sh'](),
  '.rb': legacy(async () => (await import('@codemirror/legacy-modes/mode/ruby')).ruby),
  '.kt': clike('kotlin'), '.kts': clike('kotlin'), '.scala': clike('scala'), '.cs': clike('csharp'),
  '.lua': legacy(async () => (await import('@codemirror/legacy-modes/mode/lua')).lua),
  '.toml': legacy(async () => (await import('@codemirror/legacy-modes/mode/toml')).toml),
  '.dockerfile': legacy(async () => (await import('@codemirror/legacy-modes/mode/dockerfile')).dockerFile),
};
export function langLabel(path: string): string {
  const b = basename(path).toLowerCase(); const e = b === 'dockerfile' ? '.dockerfile' : ext(path);
  const names: Record<string, string> = { '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.jsx': 'JSX', '.ts': 'TypeScript', '.tsx': 'TSX', '.py': 'Python', '.java': 'Java', '.c': 'C', '.h': 'C', '.cpp': 'C++', '.cc': 'C++', '.hpp': 'C++', '.rs': 'Rust', '.go': 'Go', '.php': 'PHP', '.html': 'HTML', '.htm': 'HTML', '.css': 'CSS', '.json': 'JSON', '.md': 'Markdown', '.sql': 'SQL', '.xml': 'XML', '.svg': 'SVG', '.yml': 'YAML', '.yaml': 'YAML', '.sh': 'Shell', '.bash': 'Shell', '.rb': 'Ruby', '.kt': 'Kotlin', '.kts': 'Kotlin', '.scala': 'Scala', '.cs': 'C#', '.lua': 'Lua', '.toml': 'TOML', '.dockerfile': 'Dockerfile' };
  return names[e] ?? t('lang.text');
}
export async function loadLanguage(path: string): Promise<Extension | null> {
  const b = basename(path).toLowerCase(); const e = b === 'dockerfile' ? '.dockerfile' : ext(path);
  const l = byExt[e]; if (!l) return null;
  try { return await l(); } catch { return null; }
}
