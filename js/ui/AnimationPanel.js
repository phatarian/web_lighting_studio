import { el } from '../utils/Helpers.js';
import { captureEntity, applyEntity } from '../objects/EntityState.js';
import { grid, field, numInput, selectInput, checkInput, subhead, tip } from './widgets.js';
import { LOOP_MODES } from '../library/behaviors.js';

/** Inspector section: animation layers (library resources, non-destructive) and the clips of an imported GLB. */
export class AnimationPanel {
  constructor({ animations, library, history, bus }) { Object.assign(this, { animations, library, history, bus }); }
  render(sel) {
    const wrap = el('div', 'anim-panel'), A = this.animations;
    const edit = (label, mutate, refresh) => { this.history.change(label, () => captureEntity(sel), s => applyEntity(sel, s), mutate); if (refresh) this.bus.emit('selection:changed', sel); };
    const layers = () => (sel.userData.phatarianAnimations ??= []);
    const add = selectInput([['', '+ Add animation'], ...(this.library?.list('animation') ?? []).map(d => [d.id, d.label])], '', v => {
      if (!v) return; const layer = A.newLayer(v); if (!layer) { this.bus.emit('toast', 'Animation is not available in the library'); return; }
      edit('Add animation', () => layers().push(layer), true);
    });
    add.id = 'animAdd'; add.style.width = '112px';
    const head = subhead('ANIMATION', tip('Animations come from the library (JSON). They animate on top of the object\'s own transform and never change it: Inspector values, gizmo, Undo and JSON always use the base pose. Play / pause everything with the ▶ button above the viewport.')); head.append(el('span', 'grow')); head.append(add);
    wrap.append(head);
    layers().forEach((l, i) => {
      const def = A.def(l), card = el('div', 'card' + (l.enabled ? '' : ' off')), top = el('div', 'card-head');
      top.append(checkInput('', l.enabled, v => edit('Toggle animation', () => { layers()[i].enabled = v; }, true)), el('span', 'title', def ? def.label : `Missing: ${l.preset}`));
      const rm = el('button', 'danger', '✕'); rm.title = 'Remove'; rm.onclick = () => edit('Remove animation', () => layers().splice(i, 1), true); top.append(rm); card.append(top);
      if (!def) { card.append(el('div', 'hint', 'This animation resource is not in the library, so the layer is kept but does nothing.')); wrap.append(card); return; }
      const g = el('div', 'grid g4');
      for (const [k, d] of Object.entries(def.params ?? {})) {
        const cur = l.params?.[k] ?? d.default, set = v => edit('Edit animation', () => { (layers()[i].params ??= {})[k] = v; });
        if (d.type === 'axis') g.append(field(d.label, selectInput([['x', 'X'], ['y', 'Y'], ['z', 'Z']], cur, set)));
        else if (d.type === 'enum') g.append(field(d.label, selectInput(d.options.map(o => [o, o]), cur, set)));
        else { const lo = d.min ?? -1e6, hi = d.max ?? 1e6; g.append(field(d.label, numInput(cur, { step: d.step ?? .1, min: d.min, max: d.max, onChange: v => set(Math.min(hi, Math.max(lo, v))) }))); }
      }
      card.append(g);
      const tm = { delay: 0, duration: 0, loop: 'repeat', ...(def.timing ?? {}), ...(l.timing ?? {}) }, setT = (k, v) => edit('Edit animation timing', () => { (layers()[i].timing ??= {})[k] = v; });
      const tg = el('div', 'grid'); tg.style.gridTemplateColumns = '1fr 1fr 1.35fr';
      tg.append(field('Delay s', numInput(tm.delay, { step: .1, min: 0, max: 1e5, onChange: v => setT('delay', Math.max(0, v)) })),
        field('Duration s', numInput(tm.duration, { step: .1, min: 0, max: 1e5, onChange: v => setT('duration', Math.max(0, v)) })),
        field('Loop', selectInput(LOOP_MODES.map(m => [m, m === 'pingpong' ? 'Ping-pong' : m[0].toUpperCase() + m.slice(1)]), tm.loop, v => setT('loop', v))));
      tg.title = 'Delay: wait before starting · Duration: length of one cycle (0 = endless) · Loop: repeat, ping-pong or play once and hold';
      card.append(tg); wrap.append(card);
    });
    if (sel.animations?.length) {
      const c = sel.userData.phatarianClips ?? { active: [], loop: true };
      wrap.append(subhead('CLIPS', tip('Animation clips stored in the imported GLB. Tick a clip to play it; the pose is only applied while rendering.')));
      const g = el('div', 'grid g2');
      for (const clip of sel.animations) g.append(checkInput(clip.name || 'clip', c.active.includes(clip.name), v => edit('Toggle clip', () => {
        const cur = sel.userData.phatarianClips ?? { active: [], loop: true }; cur.active = v ? [...new Set([...cur.active, clip.name])] : cur.active.filter(n => n !== clip.name); sel.userData.phatarianClips = cur; })));
      g.append(checkInput('Loop', c.loop !== false, v => edit('Clip loop', () => { const cur = sel.userData.phatarianClips ?? { active: [], loop: true }; cur.loop = v; sel.userData.phatarianClips = cur; })));
      wrap.append(g);
    }
    return wrap;
  }
}
