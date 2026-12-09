// The run capsule: configuration pop-up + Run / Debug / Stop, mirroring the state of the active run.
import { t } from '../i18n';
import { h, icon } from '../util';
import { keyLabel } from '../platform';
import { commandKeys, isEnabled, onCommands, runCommand } from '../commands';
import { activeConfig, canDebug, configMenu, onConfigs, onRunState, runState } from './run';

const tip = (id: string, text: string) => { const k = commandKeys(id); return k ? `${text} (${keyLabel(k)})` : text; };
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function mountCapsule(slot: HTMLElement): void {
  const glyph = h('span', { class: 'rc-glyph' }); const name = h('span', { class: 'rc-name' }); const time = h('span', { class: 'rc-time' });
  const track = () => {
    let seen = false; const end = () => { cfg.setAttribute('aria-expanded', 'false'); ob.disconnect(); };
    const ob = new MutationObserver(() => { if (document.querySelector('.ctx')) seen = true; else if (seen) end(); });
    ob.observe(document.body, { childList: true }); setTimeout(() => { if (!seen) end(); }, 3000);
  };
  const cfg = h('button', { class: 'rc-config', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onClick: () => {
    const r = bar.getBoundingClientRect(); cfg.setAttribute('aria-expanded', 'true'); configMenu(r.left, r.bottom + 4); track();
  } }, glyph, name, time, h('span', { class: 'rc-chev' }, icon('chevdown', 12)));
  const live = h('span', { class: 'rc-live', role: 'status', 'aria-live': 'polite' });
  const run = h('button', { class: 'rc-btn rc-run', type: 'button', onClick: () => runCommand('run.run') }, icon('play', 12));
  const dbg = h('button', { class: 'rc-btn rc-dbg', type: 'button', onClick: () => runCommand(isEnabled('debug.continue') ? 'debug.continue' : 'debug.start') }, icon('bug', 14));
  const stop = h('button', { class: 'rc-btn rc-stop', type: 'button', onClick: () => runCommand('run.stop') }, icon('stop', 12));
  const bar = h('div', { class: 'run-capsule', role: 'group', 'aria-label': t('rc.run') }, cfg, h('span', { class: 'rc-sep' }), run, dbg, stop, live);
  slot.replaceChildren(bar);

  let timer = 0; let since = 0;
  const tick = () => { time.textContent = mmss(Date.now() - since); };
  const set = (b: HTMLElement, label: string, id: string) => { const l = tip(id, label); b.title = l; b.setAttribute('aria-label', label); };
  const render = () => {
    const c = activeConfig(); const s = runState();
    const ph = s.phase; const busy = ph === 'running' || ph === 'debugging' || ph === 'paused';
    name.textContent = c.name; cfg.title = `${t('rc.config')}: ${c.name}`; cfg.setAttribute('aria-label', `${t('rc.config')}: ${c.name}`);
    glyph.className = 'rc-glyph'; glyph.replaceChildren(); time.className = 'rc-time'; time.textContent = '';
    if (ph === 'running') glyph.append(h('i', { class: 'state-dot running' }));
    else if (ph === 'succeeded') { glyph.classList.add('ok'); glyph.append(icon('check', 14)); }
    else if (ph === 'failed') { glyph.classList.add('bad'); glyph.append(icon('x', 14)); }
    else if (ph === 'debugging' || ph === 'paused') { if (ph === 'paused') glyph.classList.add('warn'); glyph.append(icon('bug', 14)); }
    glyph.classList.toggle('hidden', ph === 'idle');
    if (ph === 'succeeded' && s.ms !== undefined) time.textContent = mmss(s.ms);
    if (ph === 'failed') { time.classList.add('bad'); time.textContent = t('rc.exit', { n: s.exit ?? 1 }); }
    clearInterval(timer);
    if (busy && s.since) { since = s.since; tick(); timer = window.setInterval(tick, 1000); }
    live.textContent = ({ idle: '', running: t('rc.running'), succeeded: t('rc.succeeded'), failed: `${t('rc.failed')}, ${time.textContent}`, debugging: t('rc.debugging'), paused: t('rc.paused') })[ph];
    set(run, t('rc.runTip', { name: c.name }), 'run.run'); set(dbg, ph === 'paused' ? t('c.debug.continue') : t('rc.debugTip', { name: c.name }), ph === 'paused' ? 'debug.continue' : 'debug.start'); set(stop, t('rc.stop'), 'run.stop');
    run.disabled = !isEnabled('run.run'); run.classList.toggle('ready', !busy); stop.disabled = !isEnabled('run.stop');
    // always shown (HIG: disable rather than hide); the tooltip says why it is unavailable
    const dOn = canDebug() || ph === 'debugging' || ph === 'paused'; dbg.disabled = !dOn || !(isEnabled('debug.start') || isEnabled('debug.continue'));
    if (!dOn) { dbg.title = t('rc.noDebug'); dbg.setAttribute('aria-label', t('rc.noDebug')); }
    dbg.classList.toggle('paused', ph === 'paused');
  };
  onRunState(render); onConfigs(render); onCommands(render); render();
}
