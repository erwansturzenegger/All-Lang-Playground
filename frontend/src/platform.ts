// Visitor's OS: drives shortcut labels, the primary modifier, menu layout and dialog button order.
export type OS = 'mac' | 'windows' | 'linux';

function detect(): OS {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const p = (nav.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
  if (/mac|iphone|ipad|ipod/.test(p)) return 'mac';
  if (/win/.test(p)) return 'windows';
  return 'linux';
}
export const os: OS = detect();
export const isMac = os === 'mac';
document.documentElement.dataset.os = os;

/**
 * Canonical key chord: modifiers then key, joined by '+', e.g. "Mod+Shift+P", "Alt+PageDown", "F5".
 * Mod = ⌘ on macOS, Ctrl elsewhere. Ctrl = the physical Control key on every OS.
 * The key part is either a KeyboardEvent.code-like name for letters/digits ("P", "1"), or a named key
 * ("Enter", "Escape", "Backquote", "Comma", "Slash", "F1".."F12", "PageUp", "ArrowUp", "Space", "Tab", "Delete", "Backspace").
 */
export type Chord = string;

const MAC_GLYPH: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘', Meta: '⌘' };
const KEY_LABEL: Record<string, [mac: string, other: string]> = {
  Enter: ['↩', 'Enter'], Escape: ['⎋', 'Esc'], Backquote: ['`', '`'], Comma: [',', ','], Period: ['.', '.'], Slash: ['/', '/'],
  Backslash: ['\\', '\\'], BracketLeft: ['[', '['], BracketRight: [']', ']'], Minus: ['-', '-'], Equal: ['=', '='], Semicolon: [';', ';'],
  Quote: ["'", "'"], Space: ['Space', 'Space'], Tab: ['⇥', 'Tab'], Delete: ['⌦', 'Del'], Backspace: ['⌫', 'Backspace'],
  ArrowUp: ['↑', '↑'], ArrowDown: ['↓', '↓'], ArrowLeft: ['←', '←'], ArrowRight: ['→', '→'],
  PageUp: ['⇞', 'PageUp'], PageDown: ['⇟', 'PageDown'], Home: ['↖', 'Home'], End: ['↘', 'End'],
};
const ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod', 'Meta'];

/** Label of a chord in the visitor's vocabulary: "⇧⌘P" on macOS, "Ctrl+Shift+P" elsewhere. Sequences use a space. */
export function keyLabel(chord: Chord | undefined): string {
  if (!chord) return '';
  return chord.split(' ').map((one) => {
    const parts = one.split('+'); const key = parts.pop()!;
    const mods = parts.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    const k = KEY_LABEL[key]?.[isMac ? 0 : 1] ?? key;
    if (isMac) return mods.map((m) => MAC_GLYPH[m] ?? m).join('') + k;
    return [...mods.map((m) => (m === 'Mod' || m === 'Meta' ? 'Ctrl' : m)), k].join('+');
  }).join(' ');
}

const CODE_KEY: Record<string, string> = { Backquote: 'Backquote', Comma: 'Comma', Period: 'Period', Slash: 'Slash', Backslash: 'Backslash',
  BracketLeft: 'BracketLeft', BracketRight: 'BracketRight', Minus: 'Minus', Equal: 'Equal', Semicolon: 'Semicolon', Quote: 'Quote', Space: 'Space' };
/** Chord of a keyboard event (physical key for letters, digits and punctuation, so AZERTY and macOS Option don't change it). */
export function eventChord(e: KeyboardEvent): Chord {
  let key: string;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^Numpad\d$/.test(e.code)) key = e.code.slice(6);
  else if (CODE_KEY[e.code]) key = CODE_KEY[e.code];
  else key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const m: string[] = [];
  if (isMac ? e.ctrlKey : false) m.push('Ctrl');
  if (e.altKey) m.push('Alt');
  if (e.shiftKey) m.push('Shift');
  if (isMac ? e.metaKey : e.ctrlKey) m.push('Mod');
  return [...m, key].join('+');
}
/** Normalizes a chord written with any modifier order ("Shift+Mod+p" -> "Shift+Mod+P"); Ctrl means Mod outside macOS. */
export function normChord(c: Chord): Chord {
  return c.split(' ').map((one) => {
    const parts = one.split('+'); let key = parts.pop()!; if (key.length === 1) key = key.toUpperCase();
    const mods = [...new Set(parts.map((p) => (!isMac && (p === 'Ctrl' || p === 'Meta') ? 'Mod' : p === 'Meta' ? 'Mod' : p)))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    return [...mods, key].join('+');
  }).join(' ');
}

/** Dialog button order: Windows puts the default button first, macOS and Linux (GNOME/KDE) put it last. */
export const primaryLast = os !== 'windows';

/** Platform URL for the system font stack and the menu layout. */
export const hasAppMenu = isMac;
