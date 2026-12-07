// Per-language completion: keywords, builtins and snippets, merged with the words of the document.
// Loaded lazily with the language (see languages.ts). Keys are the cm-modes keys.
import { EditorState, type Extension } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import css from './complete.xcss';
import { completeAnyWord, snippetCompletion as snip, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';

type Spec = { kw?: string; fn?: string; ty?: string; sn?: [string, string, string][] };
const C_KW = 'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while';
const C_FN = 'printf scanf malloc calloc realloc free memcpy memset strlen strcpy strncpy strcmp strcat fopen fclose fgets fprintf puts exit';
const JVM_SN: [string, string, string][] = [['for', 'for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}', 'for loop'], ['if', 'if (${cond}) {\n\t${}\n}', 'if'], ['while', 'while (${cond}) {\n\t${}\n}', 'while']];

const SPECS: Record<string, Spec> = {
  c: { kw: C_KW + ' #include #define #ifdef #ifndef #endif NULL true false bool', fn: C_FN, ty: 'size_t int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t FILE',
    sn: [['main', 'int main(int argc, char **argv) {\n\t${}\n\treturn 0;\n}', 'main function'], ...JVM_SN, ['inc', '#include <${stdio.h}>', '#include']] },
  cpp: { kw: C_KW + ' class namespace template typename public private protected virtual override final new delete this try catch throw using nullptr constexpr noexcept operator friend explicit mutable decltype static_cast dynamic_cast reinterpret_cast const_cast true false bool #include #define',
    fn: 'std cout cin cerr endl make_unique make_shared move forward sort find begin end', ty: 'string vector map unordered_map set unordered_set pair tuple optional unique_ptr shared_ptr size_t array deque',
    sn: [['main', 'int main() {\n\t${}\n\treturn 0;\n}', 'main function'], ...JVM_SN, ['forr', 'for (auto& ${x} : ${xs}) {\n\t${}\n}', 'range for'], ['class', 'class ${Name} {\npublic:\n\t${Name}();\n\t${}\n};', 'class'], ['cout', 'std::cout << ${} << std::endl;', 'print']] },
  java: { kw: 'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public record return short static strictfp super switch synchronized this throw throws transient try var void volatile while yield true false null',
    ty: 'String Integer Long Double Boolean Object List ArrayList Map HashMap Set HashSet Optional Math System StringBuilder Arrays Collections Stream',
    sn: [['main', 'public static void main(String[] args) {\n\t${}\n}', 'main method'], ['sout', 'System.out.println(${});', 'print'], ...JVM_SN, ['fore', 'for (${var} ${x} : ${xs}) {\n\t${}\n}', 'for-each'],
      ['class', 'public class ${Name} {\n\t${}\n}', 'class'], ['try', 'try {\n\t${}\n} catch (${Exception} e) {\n\t\n}', 'try/catch']] },
  kotlin: { kw: 'as break class continue do else false for fun if in interface is null object package return super this throw true try typealias val var when while by catch constructor data enum finally get import init internal lateinit open override private protected public sealed set suspend companion inline reified',
    fn: 'println print listOf mutableListOf mapOf mutableMapOf setOf arrayOf require check repeat run let apply also with', ty: 'Int Long Double Float Boolean String Char Unit Any List Map Set Array',
    sn: [['main', 'fun main() {\n\t${}\n}', 'main'], ['fun', 'fun ${name}(${}): ${Unit} {\n\t\n}', 'function'], ['for', 'for (${x} in ${xs}) {\n\t${}\n}', 'for'], ['when', 'when (${x}) {\n\t${} -> \n\telse -> \n}', 'when']] },
  scala: { kw: 'abstract case catch class def do else extends false final finally for forSome if implicit import lazy match new null object override package private protected return sealed super this throw trait try true type val var while with yield given using enum then',
    fn: 'println print require Some None List Map Set Seq Vector Option', ty: 'Int Long Double Boolean String Unit Any AnyRef Nothing',
    sn: [['main', '@main def ${run}(): Unit =\n\t${}', 'main'], ['def', 'def ${name}(${}): ${Unit} =\n\t', 'def'], ['match', '${x} match\n\tcase ${} =>', 'match']] },
  csharp: { kw: 'abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await record',
    ty: 'Console String List Dictionary HashSet Task Math Enumerable', sn: [['cw', 'Console.WriteLine(${});', 'print'], ['main', 'static void Main(string[] args)\n{\n\t${}\n}', 'Main'], ['foreach', 'foreach (var ${x} in ${xs})\n{\n\t${}\n}', 'foreach'], ...JVM_SN] },
  rust: { kw: 'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while',
    fn: 'println! print! eprintln! format! vec! panic! assert! assert_eq! todo! unimplemented! Some None Ok Err Box', ty: 'i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result HashMap HashSet',
    sn: [['main', 'fn main() {\n\t${}\n}', 'main'], ['fn', 'fn ${name}(${}) -> ${()} {\n\t\n}', 'function'], ['for', 'for ${x} in ${xs} {\n\t${}\n}', 'for'], ['match', 'match ${x} {\n\t${} => ,\n\t_ => ,\n}', 'match'],
      ['impl', 'impl ${Type} {\n\t${}\n}', 'impl'], ['struct', 'struct ${Name} {\n\t${}\n}', 'struct'], ['test', '#[test]\nfn ${name}() {\n\t${}\n}', 'test']] },
  // lang-go already completes keywords and loop/func snippets
  go: { fn: 'append cap close copy delete len make new panic print println recover min max clear', ty: 'bool byte complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 any',
    sn: [['main', 'package main\n\nimport "fmt"\n\nfunc main() {\n\t${}\n}', 'main package'], ['iferr', 'if err != nil {\n\treturn ${err}\n}', 'if err'], ['pl', 'fmt.Println(${})', 'print']] },
  php: { kw: 'abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global goto if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while yield true false null',
    fn: 'strlen str_replace explode implode array_map array_filter array_keys array_values count in_array json_encode json_decode var_dump print_r sprintf printf', sn: [['fn', 'function ${name}(${}) {\n\t\n}', 'function'], ['foreach', 'foreach (${$xs} as ${$x}) {\n\t${}\n}', 'foreach']] },
  ruby: { kw: 'alias and begin break case class def defined? do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield attr_accessor attr_reader require require_relative',
    fn: 'puts print p gets each map select reject reduce each_with_index times', sn: [['def', 'def ${name}(${})\n\t\nend', 'method'], ['class', 'class ${Name}\n\t${}\nend', 'class'], ['each', '${xs}.each do |${x}|\n\t${}\nend', 'each']] },
  swift: { kw: 'associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while as catch false is nil self Self super throw throws true try async await',
    fn: 'print', ty: 'Int Double Float Bool String Character Array Dictionary Set Optional', sn: [['func', 'func ${name}(${}) {\n\t\n}', 'func'], ['guard', 'guard ${cond} else {\n\treturn\n}', 'guard'], ['for', 'for ${x} in ${xs} {\n\t${}\n}', 'for']] },
  dart: { kw: 'abstract as assert async await break case catch class const continue default do dynamic else enum export extends extension external factory false final finally for get if implements import in interface is late library mixin new null on operator part required rethrow return sealed set static super switch sync this throw true try typedef var void while with yield',
    fn: 'print', ty: 'int double num bool String List Map Set Future Stream Object', sn: [['main', 'void main() {\n\t${}\n}', 'main'], ...JVM_SN] },
  lua: { kw: 'and break do else elseif end false for function goto if in local nil not or repeat return then true until while',
    fn: 'print pairs ipairs tostring tonumber type require error assert pcall select string.format table.insert table.remove table.concat math.floor math.random',
    sn: [['fn', 'function ${name}(${})\n\t\nend', 'function'], ['for', 'for ${i} = 1, ${n} do\n\t${}\nend', 'for'], ['forp', 'for ${k}, ${v} in pairs(${t}) do\n\t${}\nend', 'for pairs']] },
  shell: { kw: 'if then else elif fi case esac for while until do done in function select time return break continue local export readonly declare unset shift set source alias',
    fn: 'echo printf read cd pwd ls cat grep sed awk find xargs sort uniq head tail wc cut tr test mkdir rm cp mv chmod exit',
    sn: [['if', 'if [[ ${cond} ]]; then\n\t${}\nfi', 'if'], ['for', 'for ${x} in ${xs}; do\n\t${}\ndone', 'for'], ['fn', '${name}() {\n\t${}\n}', 'function'], ['shebang', '#!/usr/bin/env bash\nset -euo pipefail\n', 'shebang']] },
  r: { kw: 'if else repeat while function for in next break TRUE FALSE NULL Inf NaN NA library return', fn: 'print cat paste paste0 c list vector length seq rep sum mean median sd apply lapply sapply data.frame head tail nrow ncol',
    sn: [['fn', '${name} <- function(${}) {\n\t\n}', 'function'], ['for', 'for (${i} in ${xs}) {\n\t${}\n}', 'for']] },
  perl: { kw: 'my our local sub if elsif else unless while until for foreach last next redo return use require package strict warnings', fn: 'print printf say push pop shift unshift split join keys values exists delete defined die open close chomp scalar',
    sn: [['sub', 'sub ${name} {\n\tmy (${}) = @_;\n}', 'sub']] },
  julia: { kw: 'abstract baremodule begin break catch const continue do else elseif end export false finally for function global if import let local macro module mutable quote return struct true try using where while',
    fn: 'println print push! pop! length size map filter reduce collect zeros ones rand', sn: [['fn', 'function ${name}(${})\n\t\nend', 'function'], ['for', 'for ${x} in ${xs}\n\t${}\nend', 'for']] },
  fortran: { kw: 'program end implicit none integer real double precision complex character logical parameter dimension allocatable allocate deallocate if then else elseif do while call subroutine function return module use contains print write read stop' },
  pascal: { kw: 'program begin end var const type procedure function if then else for to downto do while repeat until case of record array string integer real boolean char writeln readln write read uses' },
  octave: { kw: 'function end endfunction if elseif else endif for endfor while endwhile do until switch case otherwise return break continue', fn: 'disp printf fprintf zeros ones size length numel plot' },
  asm: { kw: '.text .data .bss .globl .section .ascii .asciz .byte .word .long .quad mov movq lea push pop call ret jmp je jne jg jl cmp add sub mul imul div xor and or syscall' },
  vb: { kw: 'Dim As Integer String Boolean Double If Then Else ElseIf End Sub Function Module Class For Each Next While Do Loop Return Select Case Public Private New Nothing True False Imports', fn: 'Console.WriteLine' },
  cobol: { kw: 'IDENTIFICATION DIVISION PROGRAM-ID ENVIRONMENT DATA WORKING-STORAGE SECTION PROCEDURE DISPLAY MOVE TO ADD SUBTRACT MULTIPLY DIVIDE COMPUTE IF ELSE END-IF PERFORM UNTIL VARYING STOP RUN PIC' },
  prolog: { kw: 'is not true fail halt', fn: 'write writeln nl format findall member append length assert retract atom number' },
  // native packages already complete keywords: only extra snippets
  js: { sn: [['log', 'console.log(${})', 'console.log'], ['afn', 'async function ${name}(${}) {\n\t\n}', 'async function'], ['arrow', 'const ${name} = (${}) => {\n\t\n};', 'arrow function'], ['imp', "import { ${} } from '${module}';", 'import']] },
  python: { sn: [['ifmain', 'if __name__ == "__main__":\n\t${main()}', '__main__ guard'], ['defm', 'def ${name}(self${}):\n\t', 'method'], ['with', 'with open(${path}) as ${f}:\n\t${}', 'with open'], ['lc', '[${x} for ${x} in ${xs}]', 'list comprehension']] },
};
const ALIAS: Record<string, string> = { cpp: 'cpp', c: 'c', objc: 'c', objectivec: 'c', bash: 'shell', sh: 'shell', jsx: 'js', ts: 'js', tsx: 'js', typescript: 'js', javascript: 'js', gas: 'asm', nasm: 'asm', vbnet: 'vb', kts: 'kotlin', cs: 'csharp' };
const SKIP = /comment|string|regexp/i;

function optionsOf(sp: Spec): { opts: Completion[]; words: Set<string> } {
  const opts: Completion[] = []; const words = new Set<string>();
  const add = (list: string | undefined, type: string, boost: number) => { for (const w of list?.split(' ') ?? []) if (w && !words.has(w)) { words.add(w); opts.push({ label: w, type, boost }); } };
  add(sp.kw, 'keyword', 2); add(sp.ty, 'type', 1); add(sp.fn, 'function', 1);
  for (const [label, tpl, detail] of sp.sn ?? []) opts.push(snip(tpl, { label, detail, type: 'snippet', boost: 3 }));
  return { opts, words };
}

/** Completion for a language key: its keywords and snippets, then document words that are not keywords. */
let styled = false;
export function completionsFor(key: string | null): Extension {
  if (!styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: css })); }
  const k = key ? ALIAS[key] ?? key : ''; const sp = SPECS[k];
  const { opts, words } = sp ? optionsOf(sp) : { opts: [], words: new Set<string>() };
  const keywords = (ctx: CompletionContext): CompletionResult | null => {
    if (!opts.length || SKIP.test(syntaxTree(ctx.state).resolveInner(ctx.pos, -1).name)) return null;
    const w = ctx.matchBefore(/[#.]?[\w$][\w$.!?-]*$/);
    if (!w && !ctx.explicit) return null;
    return { from: w?.from ?? ctx.pos, options: opts, validFor: /^[#.]?[\w$][\w$.!?-]*$/ };
  };
  const docWords = (ctx: CompletionContext): CompletionResult | null => {
    const r = completeAnyWord(ctx) as CompletionResult | null; return r && { ...r, options: r.options.filter((o) => !words.has(o.label)) };
  };
  return EditorState.languageData.of(() => [{ autocomplete: keywords }, { autocomplete: docWords }]);
}
