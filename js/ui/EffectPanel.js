import { el } from '../utils/Helpers.js';
import { EFFECT_PRESETS, EFFECT_FIELDS } from '../effects/EffectPresets.js';
import { grid, field, numInput, selectInput, colorInput, subhead, tip } from './widgets.js';

/** Inspector section for particle / physic effects. All edits are history commands (effect params are JSON). */
export class EffectPanel {
  constructor({ effects, history }) { Object.assign(this, { effects, history }); }
  render(sel) {
    const fx = this.effects, p = fx.params(sel), def = EFFECT_PRESETS[sel.userData.phatarianEffect.preset];
    const edit = (label, mutate) => this.history.change(label, () => fx.capture(sel), s => fx.applyState(sel, s), mutate);
    const set = (k, v) => edit('Edit effect', () => fx.setParam(sel, k, v));
    const wrap = el('div', 'fx-panel');
    wrap.append(subhead(`EFFECT · ${def.label}`, tip('Particles are simulated on the CPU in the effect\'s own space, so moving, rotating or scaling the effect moves the whole emitter. Floor Y is in local units. Seed makes the look repeatable. Burst effects replay every "Every s" seconds (0 = once).')));
    const play = el('button', p.playing ? '' : 'active', p.playing ? 'Pause' : 'Play'); play.dataset.fx = 'play'; play.onclick = () => { set('playing', !p.playing); play.textContent = p.playing ? 'Play' : 'Pause'; };
    const restart = el('button', '', 'Restart'); restart.dataset.fx = 'restart'; restart.onclick = () => fx.restart(sel);
    const burst = el('button', '', 'Burst'); burst.dataset.fx = 'burst'; burst.onclick = () => fx.burst(sel);
    wrap.append(grid(3, play, restart, burst));
    const g = el('div', 'grid g4'); g.style.marginTop = '4px';
    for (const [k, label, min, max, step] of EFFECT_FIELDS) { const i = numInput(p[k], { step, min, max, onChange: v => set(k, Math.min(max, Math.max(min, v))) }); i.dataset.fx = k; g.append(field(label, i)); }
    wrap.append(g);
    wrap.append(grid(4, field('Color 0', colorInput(p.colorStart, v => set('colorStart', v))), field('Color 1', colorInput(p.colorEnd, v => set('colorEnd', v))),
      field('Blend', selectInput([['additive', 'Additive'], ['normal', 'Normal']], p.blending, v => set('blending', v))),
      field('Shape', selectInput([['point', 'Point'], ['sphere', 'Sphere'], ['disc', 'Disc'], ['box', 'Box']], p.shape, v => set('shape', v)))));
    const sz = [0, 1, 2].map(i => field(['Size X', 'Size Y', 'Size Z'][i], numInput(p.shapeSize[i], { step: .1, min: 0, max: 100, onChange: v => { const a = [...p.shapeSize]; a[i] = v; set('shapeSize', a); } })));
    wrap.append(grid(4, ...sz, field('Floor', selectInput([['none', 'None'], ['kill', 'Kill'], ['bounce', 'Bounce']], p.floor, v => set('floor', v)))));
    return wrap;
  }
}
