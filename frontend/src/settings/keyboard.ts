// Keyboard pane of Settings: every command with its shortcut, source, and a recorder to change it.
import { COMMANDS, commandKeys, commandsForChord, defaultKeys, isCustomized, setUserKeys, resetAllKeys, keyboardOwner, type CommandDef, type Category } from '../commands';
import { eventChord, keyLabel, normChord, isMac } from '../platform';
import { defineDict, t, type Key } from '../i18n';
import { h, icon } from '../util';

const kx = defineDict({
  search: 'Search commands and shortcuts', command: 'Command', shortcut: 'Shortcut', source: 'Source', def: 'Default', user: 'User', none: 'Not set',
  edit: 'Edit Shortcut for {name}', reset: 'Reset to Default', native: 'Handled by the editor or the terminal.', press: 'Press the new shortcut…',
  need: 'Include a modifier key or use a function key.', used: '{chord} is already used by {names}.', cancel: 'Cancel', anyway: 'Use Anyway',
  restore: 'Restore Defaults', restoreQ: 'Restore all shortcuts to their defaults?', restoreGo: 'Restore', fullScreen: 'Some shortcuts ({keys}) are only available in full screen, because browsers keep them.',
  hint: 'Escape cancels, Delete removes the shortcut.',
}, {
  search: 'Rechercher des commandes et des raccourcis', command: 'Commande', shortcut: 'Raccourci', source: 'Source', def: 'Par défaut', user: 'Utilisateur', none: 'Aucun',
  edit: 'Modifier le raccourci de {name}', reset: 'Rétablir la valeur par défaut', native: "Géré par l'éditeur ou le terminal.", press: 'Appuyez sur le nouveau raccourci…',
  need: 'Ajoutez une touche de modification ou utilisez une touche de fonction.', used: '{chord} est déjà utilisé par {names}.', cancel: 'Annuler', anyway: 'Utiliser quand même',
  restore: 'Rétablir les valeurs par défaut', restoreQ: 'Rétablir tous les raccourcis par défaut ?', restoreGo: 'Rétablir', fullScreen: 'Certains raccourcis ({keys}) ne sont disponibles qu\'en plein écran, car les navigateurs les réservent.',
  hint: 'Échap annule, Suppr retire le raccourci.',
});

const GLYPH: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘', Meta: '⌘' };
/** Chord drawn as one keycap per key. */
function caps(chord: string): HTMLElement {
  const parts = normChord(chord).split('+'); const key = parts.pop()!;
  const labels = [...parts.map((m) => (isMac ? GLYPH[m] ?? m : m === 'Mod' || m === 'Meta' ? 'Ctrl' : m)), keyLabel(key)];
  return h('span', { class: 'kb-caps', 'aria-label': keyLabel(chord) }, labels.map((l) => h('kbd', { class: 'kb-cap' }, l)));
}
const nameOf = (c: CommandDef) => t(c.label as Key);
const fold = (s: string) => s.toLowerCase().replace(/[+\s]/g, '');
const cats = [...new Set(COMMANDS.map((c) => c.cat))] as Category[];
/** Commands that share the chord by design (F5: Start Debugging / Continue) are not conflicts. */
const clashes = (c: CommandDef, chord: string) => commandsForChord(chord, c.id).filter((o) => {
  const d = defaultKeys(c); const od = defaultKeys(o);
  return !(d && od && normChord(d) === chord && normChord(od) === chord && !isCustomized(o.id) && !isCustomized(c.id));
});

export function keyboardPane(): HTMLElement {
  let rec: (() => void) | null = null; let filter = '';
  const search = h('input', { type: 'text', class: 'kb-search', placeholder: kx('search'), 'aria-label': kx('search'), spellcheck: 'false', autocomplete: 'off' });
  const body = h('tbody'); const scroll = h('div', { class: 'kb-scroll' }, h('table', { class: 'kb-table' },
    h('thead', null, h('tr', null, h('th', null, kx('command')), h('th', null, kx('shortcut')), h('th', null, kx('source')), h('th', { 'aria-hidden': 'true' }))), body));
  const foot = h('div', { class: 'kb-foot' });
  const fsKeys = ['Mod+W', 'Mod+N', 'Mod+T'].map(keyLabel).join(', ');

  function record(c: CommandDef, tr: HTMLElement): void {
    rec?.(); const cell = tr.querySelector<HTMLElement>('.kb-keys')!; const before = [...cell.childNodes];
    const msg = h('span', { class: 'kb-rec', role: 'status' }, kx('press')); cell.replaceChildren(msg);
    keyboardOwner.busy = true; let pending: string | null = null;
    const end = () => { window.removeEventListener('keydown', onKey, true); keyboardOwner.busy = false; rec = null; };
    const cancel = () => { end(); cell.replaceChildren(...before); tr.focus(); };
    const commit = (chord: string | null) => {
      end(); const d = defaultKeys(c);
      if (chord && d && normChord(d) === chord) setUserKeys(c.id, undefined); else if (chord === null && !d) setUserKeys(c.id, undefined); else setUserKeys(c.id, chord);
      paint(c.id);
    };
    function onKey(e: KeyboardEvent): void {
      if (e.isComposing) return;
      e.preventDefault(); e.stopPropagation();
      if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return;
      const bare = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      if (e.key === 'Escape' && (bare || pending)) return cancel();
      if (pending) { if (e.key === 'Enter') commit(pending); return; }
      if (bare && (e.key === 'Backspace' || e.key === 'Delete')) return commit(null);
      const chord = normChord(eventChord(e));
      if (!/^F\d{1,2}$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { msg.textContent = kx('need'); return; }
      const others = clashes(c, chord);
      if (!others.length) return commit(chord);
      pending = chord;
      cell.replaceChildren(h('span', { class: 'kb-warn', role: 'alert' }, icon('warn', 14), h('span', null, kx('used', { chord: keyLabel(chord), names: others.map(nameOf).join(', ') })),
        h('button', { type: 'button', class: 'btn sm', onClick: cancel }, kx('cancel')), h('button', { type: 'button', class: 'btn sm primary', onClick: () => commit(chord) }, kx('anyway'))));
    }
    window.addEventListener('keydown', onKey, true); rec = end;
  }

  function paint(focusId?: string): void {
    const q = fold(filter); const rows: HTMLElement[] = [];
    for (const cat of cats) {
      const list = COMMANDS.filter((c) => c.cat === cat && (!q || fold(nameOf(c)).includes(q) || fold(t(('cat.' + cat) as Key)).includes(q) || fold(keyLabel(commandKeys(c.id))).includes(q)));
      if (!list.length) continue;
      rows.push(h('tr', { class: 'kb-cat' }, h('th', { colspan: 4, scope: 'colgroup' }, t(('cat.' + cat) as Key))));
      for (const c of list) {
        const keys = commandKeys(c.id); const custom = isCustomized(c.id); const ro = !!c.native;
        const tr = h('tr', { class: 'kb-row' + (ro ? ' ro' : ''), 'data-id': c.id, tabindex: ro ? null : 0, title: ro ? kx('native') : null });
        const edit = () => record(c, tr);
        tr.append(h('td', { class: 'kb-name' }, nameOf(c)), h('td', { class: 'kb-keys' }, keys ? caps(keys) : h('span', { class: 'kb-none' }, kx('none'))),
          h('td', { class: 'kb-src' }, custom ? kx('user') : keys ? kx('def') : ''),
          h('td', { class: 'kb-act' }, custom ? h('button', { type: 'button', class: 'icon-btn sm', title: kx('reset'), 'aria-label': kx('reset'), onClick: () => { setUserKeys(c.id, undefined); paint(c.id); } }, icon('refresh', 14)) : null,
            ro ? null : h('button', { type: 'button', class: 'icon-btn sm kb-edit', title: kx('edit', { name: nameOf(c) }), 'aria-label': kx('edit', { name: nameOf(c) }), onClick: edit }, icon('edit', 14))));
        if (!ro) { tr.addEventListener('dblclick', (e) => { if (!(e.target as HTMLElement).closest('button')) edit(); }); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === tr) { e.preventDefault(); edit(); } }); }
        rows.push(tr);
      }
    }
    if (!rows.length) rows.push(h('tr', null, h('td', { colspan: 4, class: 'kb-empty' }, t('common.noResults'))));
    body.replaceChildren(...rows);
    if (focusId) body.querySelector<HTMLElement>(`[data-id="${focusId}"]`)?.focus();
    footer();
  }
  function footer(confirm = false): void {
    const any = COMMANDS.some((c) => isCustomized(c.id));
    foot.replaceChildren(...(confirm ? [h('span', null, kx('restoreQ')), h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'btn', onClick: () => footer() }, kx('cancel')), h('button', { type: 'button', class: 'btn destructive', onClick: () => { resetAllKeys(); paint(); } }, kx('restoreGo'))]
      : [h('button', { type: 'button', class: 'btn', disabled: !any, onClick: () => footer(true) }, kx('restore')), h('span', { class: 'grow' }), h('span', { class: 'kb-hint' }, kx('hint'))]));
    if (confirm) foot.querySelector<HTMLElement>('.btn:not(.destructive)')?.focus();
  }
  search.addEventListener('input', () => { filter = search.value; paint(); });
  const pane = h('div', { class: 'st-pane kb' }, search, h('p', { class: 'kb-note' }, kx('fullScreen', { keys: fsKeys })), scroll, foot);
  paint(); return pane;
}
