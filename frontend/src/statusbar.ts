import { state, on } from './state';
import { t, tn } from './i18n';
import { h, icon, fmtMB } from './util';
import { cursorInfo, onEditor } from './editor';
import { runCommand, commandLabel } from './commands';
import { getDetect, onDetect } from './run/run';
import { hasUnseenErrors, onNotifications } from './notifications';
import { prefs, onPref } from './prefs';

export function mountStatusbar(el: HTMLElement): void {
  const item = (cls: string, title: string, onClick: () => void, ...kids: (Node | string)[]) => h('button', { class: 'sb-item ' + cls, type: 'button', title, onClick }, ...kids);
  // left: connection, memory, sessions, language containers
  const dot = h('i', { class: 'state-dot' }); const connT = h('span');
  const conn = h('span', { class: 'sb-item', role: 'status' }, dot, connT);
  const gauge = h('i'); const ramT = h('span');
  const ram = item('', t('sb.memTitle'), () => runCommand('view.procs'), h('span', { class: 'gauge' }, gauge), ramT);
  const sessDot = h('i', { class: 'state-dot' }); const sessT = h('span');
  const sess = item('', '', () => runCommand('view.panel'), sessDot, sessT); sess.addEventListener('mouseenter', () => { sess.title = commandLabel('view.panel'); });
  const langs = h('span', { class: 'sb-langs' });
  // right: caret, indentation, encoding, line endings, language, notifications
  const pos = item('', commandLabel('go.line'), () => runCommand('go.line'));
  const spaces = item('', t('sb.indentTitle'), () => void import('./editor-ui').then((m) => m.openTabSize(spaces)));
  spaces.setAttribute('aria-haspopup', 'dialog');
  const enc = h('span', { class: 'sb-item sb-enc', title: t('sb.encTitle') }, 'UTF-8'); const eol = h('span', { class: 'sb-item sb-eol', title: t('sb.eolTitle') }, 'LF');
  const lang = item('', commandLabel('run.fileLanguage'), () => runCommand('run.fileLanguage'));
  const bell = h('button', { class: 'icon-btn sm sb-bell', type: 'button', title: t('sb.notif'), 'aria-label': t('sb.notif'), 'aria-haspopup': 'dialog', onClick: () => void import('./editor-ui').then((m) => m.openNotifications(bell)) }, icon('bell', 14));
  el.append(conn, ram, sess, langs, h('span', { class: 'grow' }), pos, spaces, enc, eol, lang, bell);

  const stats = () => {
    const s = state.stats; if (!s) { ramT.textContent = 'RAM —'; return; }
    const lim = s.memLimitBytes > 0 && s.memLimitBytes < 1e15 ? s.memLimitBytes : 0; const pct = lim ? s.memUsedBytes / lim * 100 : 0;
    gauge.style.width = Math.min(100, pct) + '%'; gauge.className = pct > 90 ? 'hi' : pct > 70 ? 'mid' : '';
    ramT.textContent = `RAM ${fmtMB(s.memUsedBytes)}${lim ? ' / ' + fmtMB(lim) : ''}`; ram.title = `${t('sb.memTitle')} · core ${fmtMB(s.coreRssBytes)}`;
    langs.replaceChildren(...s.langs.filter((l) => l.running && l.id !== 'core').map((l) => item('', `${l.id} : ${fmtMB(l.memUsedBytes)}${l.memLimitMB ? ' / ' + l.memLimitMB + ' ' + t('unit.mb') : ''}`, () => runCommand('view.langs'), `${l.id} ${fmtMB(l.memUsedBytes)}`)));
  };
  const sessions = () => { const n = state.sessions.filter((x) => x.state === 'running').length; sessT.textContent = tn('sb.sessions', n); sessDot.classList.toggle('running', n > 0); };
  const editor = () => {
    const c = cursorInfo(); const d = getDetect(); const ver = !!c && !!d?.version;
    for (const n of [pos, spaces, enc, eol, lang]) n.classList.toggle('hidden', !c);
    if (!c) return;
    pos.textContent = t('sb.pos', { line: c.line, col: c.col }) + (c.sel ? ' ' + t('sb.sel', { n: c.sel }) : '');
    spaces.textContent = t('sb.spaces', { n: prefs.tabSize });
    lang.textContent = ver ? `${d!.lang}@${d!.version}` : c.lang; lang.classList.toggle('warn', ver && d!.versionInstalled === false);
  };
  const ws = () => {
    connT.textContent = t(state.ws === 'on' ? 'sb.wsOn' : state.ws === 'connecting' ? 'sb.wsWait' : 'sb.wsOff');
    dot.className = 'state-dot ' + (state.ws === 'on' ? 'ok' : state.ws === 'connecting' ? 'warn' : 'bad');
  };
  const notes = () => { const u = hasUnseenErrors(); bell.classList.toggle('unseen', u); bell.setAttribute('aria-label', u ? t('sb.notifNew') : t('sb.notif')); };
  on('stats', stats); on('sessions', sessions); on('ws', ws); onEditor('cursor', editor); onEditor('active', editor); onDetect(editor); onNotifications(notes);
  onPref((k) => { if (k === 'tabSize') editor(); });
  stats(); sessions(); editor(); ws(); notes();
}
