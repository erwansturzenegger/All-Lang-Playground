// Editor extensions that are not needed for the first paint: completion, closing brackets, search and occurrence
// highlighting. Loaded right after the first editor exists (see loadExtras in editor.ts) to keep the initial bundle small.
import { EditorState, type Extension } from '@codemirror/state';
import { type EditorView, keymap } from '@codemirror/view';
import { autocompletion, closeBrackets, closeBracketsKeymap, completeAnyWord, startCompletion } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches, openSearchPanel, gotoLine, selectNextOccurrence, selectSelectionMatches } from '@codemirror/search';
import { isMac } from './platform';

export const find = openSearchPanel;
export const replace = (v: EditorView): boolean => { openSearchPanel(v); v.dom.querySelector<HTMLInputElement>('.cm-search input[name=replace]')?.focus(); return true; };
export { gotoLine, startCompletion, selectNextOccurrence, selectSelectionMatches };

export const extras: Extension = [
  autocompletion({ activateOnTyping: true, icons: true, maxRenderedOptions: 80, defaultKeymap: true, closeOnBlur: true }),
  closeBrackets(), highlightSelectionMatches(),
  EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]),
  keymap.of([...closeBracketsKeymap, ...searchKeymap, { key: isMac ? 'Mod-Alt-f' : 'Mod-h', run: replace, preventDefault: true }]),
];
