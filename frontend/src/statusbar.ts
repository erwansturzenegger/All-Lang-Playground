import { state, on } from './state';
import { t, tn } from './i18n';
import { h, fmtMB } from './util';
import { cursorInfo, onEditor } from './editor';
import { sessionCount } from './panels/bottom';
import { showPanel } from './layout';
import { getDetect, onDetect, changeProjectVersion } from './panels/runbar';

export function mountStatusbar(el: HTMLElement): void {
  const gauge = h('i'); const ramT = h('span'); const core = h('span', { class: 'sb-dim' }); const langs = h('span', { class: 'sb-langs' });
  const sess = h('span'); const pos = h('span'); const lang = h('span'); const ver = h('button', { class: 'sb-item hidden', title: t('sb.verTitle'), onClick: changeProjectVersion }); const ws = h('span', { class: 'ws' });
  const ramB = h('button', { class: 'sb-item', title: t('sb.memTitle'), onClick: () => showPanel('procs') }, h('span', { class: 'gauge sm' }, gauge), ramT, core);
  el.append(ramB, langs, h('button', { class: 'sb-item', onClick: () => showPanel('procs') }, sess), h('span', { class: 'grow' }), pos, ver, lang, ws);
  const stats = () => {
    const s = state.stats; if (!s) { ramT.textContent = 'RAM —'; return; }
    const pct = s.memLimitBytes > 0 && s.memLimitBytes < 1e15 ? s.memUsedBytes / s.memLimitBytes * 100 : 0;
    gauge.style.width = Math.min(100, pct) + '%'; gauge.className = pct > 90 ? 'hi' : pct > 70 ? 'mid' : '';
    ramT.textContent = ` RAM ${fmtMB(s.memUsedBytes)}${s.memLimitBytes && s.memLimitBytes < 1e15 ? ' / ' + fmtMB(s.memLimitBytes) : ''}`;
    core.textContent = ` · core ${fmtMB(s.coreRssBytes)}`;
    langs.replaceChildren(...s.langs.filter((l) => l.running && l.id !== 'core').map((l) => h('button', { class: 'sb-item', title: `${l.id} : ${fmtMB(l.memUsedBytes)}${l.memLimitMB ? ' / ' + l.memLimitMB + ' ' + t('unit.mb') : ''}`, onClick: () => showPanel('langs') }, `${l.id} ${fmtMB(l.memUsedBytes)}`)));
  };
  const sessions = () => { const n = state.sessions.filter((x) => x.state === 'running').length; sess.textContent = `▶ ${tn('sb.sessions', n)} (${tn('sb.tabs', sessionCount())})`; };
  const cur = () => { const c = cursorInfo(); pos.textContent = c ? t('sb.pos', { line: c.line, col: c.col }) + (c.sel ? ' ' + t('sb.sel', { n: c.sel }) : '') : ''; lang.textContent = c?.lang ?? ''; };
  const verU = () => { const d = getDetect(); const on = !!d?.version && !!cursorInfo(); ver.classList.toggle('hidden', !on); ver.textContent = on ? `${d!.lang}@${d!.version}` : ''; ver.classList.toggle('warn', d?.versionInstalled === false); };
  onDetect(verU); onEditor('active', verU);
  const w = () => { ws.textContent = state.ws === 'on' ? '● ' + t('sb.live') : state.ws === 'connecting' ? '○ ' + t('sb.connecting') : '○ ' + t('sb.offline'); ws.className = 'ws ' + state.ws; };
  on('stats', stats); on('sessions', sessions); on('ws', w); onEditor('cursor', cur); onEditor('active', cur); onEditor('tabs', sessions);
  stats(); sessions(); cur(); w();
}
