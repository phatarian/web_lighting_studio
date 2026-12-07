import { el } from '../utils/Helpers.js';
import { captureEntity, applyEntity } from '../objects/EntityState.js';
import { ANIM_PRESETS } from '../animation/AnimationManager.js';
import { grid, field, numInput, selectInput, checkInput, subhead, tip } from './widgets.js';

/** Inspector section: animation presets (non-destructive layers) and the clips of an imported GLB. */
export class AnimationPanel {
  constructor({ animations, history, bus }) { Object.assign(this, { animations, history, bus }); }
  render(sel) {
    const wrap = el('div', 'anim-panel'), A = this.animations;
    const edit = (label, mutate, refresh) => { this.history.change(label, () => captureEntity(sel), s => applyEntity(sel, s), mutate); if (refresh) this.bus.emit('selection:changed', sel); };
    const layers = () => (sel.userData.phatarianAnimations ??= []);
    const add = selectInput([['', '+ Add animation'], ...Object.entries(ANIM_PRESETS).map(([k, d]) => [k, d.label])], '', v => { if (v) edit('Add animation', () => layers().push(A.newLayer(v)), true); });
    add.id = 'animAdd'; add.style.width = '112px';
    const head = subhead('ANIMATION', tip('Presets animate on top of the object\'s own transform and never change it: Inspector values, gizmo, Undo and JSON always use the base pose. Play / pause everything with the ▶ button above the viewport.')); head.append(el('span', 'grow')); head.append(add);
    wrap.append(head);
    layers().forEach((l, i) => {
      const def = ANIM_PRESETS[l.preset]; if (!def) return;
      const card = el('div', 'card' + (l.enabled ? '' : ' off')), top = el('div', 'card-head');
      top.append(checkInput('', l.enabled, v => edit('Toggle animation', () => { layers()[i].enabled = v; }, true)), el('span', 'title', def.label));
      const rm = el('button', 'danger', '✕'); rm.title = 'Remove'; rm.onclick = () => edit('Remove animation', () => layers().splice(i, 1), true); top.append(rm); card.append(top);
      const g = el('div', 'grid g4');
      if (def.axis) g.append(field('Axis', selectInput([['x', 'X'], ['y', 'Y'], ['z', 'Z']], l.params.axis, v => edit('Edit animation', () => { layers()[i].params.axis = v; }))));
      for (const [k, label, min, max, step] of def.fields) g.append(field(label, numInput(l.params[k], { step, min, max, onChange: v => edit('Edit animation', () => { layers()[i].params[k] = Math.min(max, Math.max(min, v)); }) })));
      card.append(g); wrap.append(card);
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
