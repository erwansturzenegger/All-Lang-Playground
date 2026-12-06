// CodeMirror language loaders, all lazy. Keys are the `language.codemirror` values of plugins (falling back to the language id).
import type { Extension } from '@codemirror/state';
import type { LanguageSupport, StreamParser, StringStream } from '@codemirror/language';

export type Loader = () => Promise<Extension>;
const legacy = (load: () => Promise<StreamParser<unknown>>): Loader => async () => {
  const { StreamLanguage } = await import('@codemirror/language'); return StreamLanguage.define(await load());
};
const L = (p: Promise<LanguageSupport>): Promise<Extension> => p;
type Clike = Record<string, StreamParser<unknown>>;
const clike = (k: string): Loader => legacy(async () => (await import('@codemirror/legacy-modes/mode/clike') as unknown as Clike)[k]);
const js = (o?: { jsx?: boolean; typescript?: boolean }): Loader => () => L(import('@codemirror/lang-javascript').then((m) => m.javascript(o)));

/** Tiny Prolog tokenizer (no official CodeMirror mode exists). */
const prolog: Loader = legacy(async () => ({
  name: 'prolog', startState: () => ({ c: false }) as unknown,
  token(s: StringStream, state: unknown) {
    const st = state as { c: boolean };
    if (st.c) { if (s.match(/^.*?\*\//)) st.c = false; else s.skipToEnd(); return 'comment'; }
    if (s.eatSpace()) return null;
    if (s.match('/*')) { st.c = true; return 'comment'; }
    if (s.peek() === '%') { s.skipToEnd(); return 'comment'; }
    if (s.match(/^"(?:[^"\\]|\\.)*"/) || s.match(/^'(?:[^'\\]|\\.)*'/)) return 'string';
    if (s.match(/^\d+(?:\.\d+)?/)) return 'number';
    if (s.match(/^[A-Z_][A-Za-z0-9_]*/)) return 'variableName';
    if (s.match(/^[a-z][A-Za-z0-9_]*(?=\()/)) return 'function';
    if (s.match(/^[a-z][A-Za-z0-9_]*/)) return 'atom';
    if (s.match(/^(?::-|-->|\\\+|=\.\.|[=\\<>]=?|is\b|[+\-*/])/)) return 'operator';
    s.next(); return null;
  },
}));

export const byKey: Record<string, Loader> = {
  javascript: js(), js: js(), jsx: js({ jsx: true }), typescript: js({ typescript: true }), ts: js({ typescript: true }), tsx: js({ typescript: true, jsx: true }),
  python: () => L(import('@codemirror/lang-python').then((m) => m.python())),
  java: () => L(import('@codemirror/lang-java').then((m) => m.java())),
  c: () => L(import('@codemirror/lang-cpp').then((m) => m.cpp())), cpp: () => byKey.c(),
  rust: () => L(import('@codemirror/lang-rust').then((m) => m.rust())),
  go: () => L(import('@codemirror/lang-go').then((m) => m.go())),
  php: () => L(import('@codemirror/lang-php').then((m) => m.php())),
  html: () => L(import('@codemirror/lang-html').then((m) => m.html())),
  css: () => L(import('@codemirror/lang-css').then((m) => m.css())),
  json: () => L(import('@codemirror/lang-json').then((m) => m.json())),
  markdown: () => L(import('@codemirror/lang-markdown').then((m) => m.markdown())),
  sql: () => L(import('@codemirror/lang-sql').then((m) => m.sql())),
  xml: () => L(import('@codemirror/lang-xml').then((m) => m.xml())),
  yaml: () => L(import('@codemirror/lang-yaml').then((m) => m.yaml())),
  shell: legacy(async () => (await import('@codemirror/legacy-modes/mode/shell')).shell), bash: () => byKey.shell(),
  ruby: legacy(async () => (await import('@codemirror/legacy-modes/mode/ruby')).ruby),
  kotlin: clike('kotlin'), scala: clike('scala'), csharp: clike('csharp'), dart: clike('dart'), objectivec: clike('objectiveC'), objc: clike('objectiveC'),
  lua: legacy(async () => (await import('@codemirror/legacy-modes/mode/lua')).lua),
  toml: legacy(async () => (await import('@codemirror/legacy-modes/mode/toml')).toml),
  dockerfile: legacy(async () => (await import('@codemirror/legacy-modes/mode/dockerfile')).dockerFile),
  r: legacy(async () => (await import('@codemirror/legacy-modes/mode/r')).r),
  perl: legacy(async () => (await import('@codemirror/legacy-modes/mode/perl')).perl),
  swift: legacy(async () => (await import('@codemirror/legacy-modes/mode/swift')).swift),
  fortran: legacy(async () => (await import('@codemirror/legacy-modes/mode/fortran')).fortran),
  pascal: legacy(async () => (await import('@codemirror/legacy-modes/mode/pascal')).pascal),
  julia: legacy(async () => (await import('@codemirror/legacy-modes/mode/julia')).julia),
  octave: legacy(async () => (await import('@codemirror/legacy-modes/mode/octave')).octave),
  cobol: legacy(async () => (await import('@codemirror/legacy-modes/mode/cobol')).cobol),
  asm: legacy(async () => (await import('@codemirror/legacy-modes/mode/gas')).gas), gas: () => byKey.asm(), nasm: () => byKey.asm(),
  vb: legacy(async () => (await import('@codemirror/legacy-modes/mode/vb')).vb), vbnet: () => byKey.vb(),
  prolog,
  // ada, zig...: no mode available, left as plain text
};
/** File extension -> key, for files whose language plugin is not installed (or has no `codemirror` key). */
export const extKey: Record<string, string> = {
  '.js': 'js', '.mjs': 'js', '.cjs': 'js', '.jsx': 'jsx', '.ts': 'ts', '.tsx': 'tsx', '.py': 'python', '.java': 'java',
  '.c': 'c', '.h': 'c', '.cpp': 'c', '.cc': 'c', '.hpp': 'c', '.rs': 'rust', '.go': 'go', '.php': 'php', '.html': 'html', '.htm': 'html', '.css': 'css',
  '.json': 'json', '.md': 'markdown', '.sql': 'sql', '.xml': 'xml', '.svg': 'xml', '.yml': 'yaml', '.yaml': 'yaml', '.sh': 'shell', '.bash': 'shell',
  '.rb': 'ruby', '.kt': 'kotlin', '.kts': 'kotlin', '.scala': 'scala', '.cs': 'csharp', '.lua': 'lua', '.toml': 'toml', '.dockerfile': 'dockerfile',
  '.r': 'r', '.pl': 'perl', '.pm': 'perl', '.swift': 'swift', '.f': 'fortran', '.f90': 'fortran', '.f95': 'fortran', '.for': 'fortran', '.dart': 'dart',
  '.pas': 'pascal', '.pp': 'pascal', '.jl': 'julia', '.cob': 'cobol', '.cbl': 'cobol', '.s': 'asm', '.asm': 'asm', '.nasm': 'asm', '.mm': 'objc',
  '.pro': 'prolog', '.vb': 'vb',
};
