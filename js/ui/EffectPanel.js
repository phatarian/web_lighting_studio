import { el } from '../utils/Helpers.js';
import { PARTICLE_FIELDS, PARTICLE_ENUMS, MESH_SHAPES, MESH_FIELDS } from '../library/behaviors.js';
import { grid, field, numInput, selectInput, checkInput, colorInput, subhead, tip, uniformCell, UNIFORM_DEFAULT } from './widgets.js';

const cap = s => s[0].toUpperCase() + s.slice(1);
const TIP = 'Effects come from the library (JSON). Particles are simulated on the CPU in the effect\'s own space, so moving, rotating or scaling the effect moves the whole emitter. Floor Y is in local units. Seed makes the look repeatable. Burst effects replay every "Every s" seconds (0 = once).';

/** One renderer per effect behavior. A behavior without a renderer still shows its name and can be moved / removed. */
const RENDERERS = {
  particles(wrap, { sel, fx, p, set }) {
    const play = el('button', p.playing ? '' : 'active', p.playing ? 'Pause' : 'Play'); play.dataset.fx = 'play'; play.onclick = () => { set('playing', !p.playing); play.textContent = p.playing ? 'Play' : 'Pause'; };
    const restart = el('button', '', 'Restart'); restart.dataset.fx = 'restart'; restart.onclick = () => fx.restart(sel);
    const burst = el('button', '', 'Burst'); burst.dataset.fx = 'burst'; burst.onclick = () => fx.burst(sel);
    wrap.append(grid(3, play, restart, burst));
    const g = el('div', 'grid g4'); g.style.marginTop = '4px';
    for (const [k, label, min, max, step] of PARTICLE_FIELDS) { const i = numInput(p[k], { step, min, max, onChange: v => set(k, Math.min(max, Math.max(min, v))) }); i.dataset.fx = k; g.append(field(label, i)); }
    wrap.append(g);
    wrap.append(grid(4, field('Color 0', colorInput(p.colorStart, v => set('colorStart', v))), field('Color 1', colorInput(p.colorEnd, v => set('colorEnd', v))),
      field('Blend', selectInput(PARTICLE_ENUMS.blending.map(v => [v, cap(v)]), p.blending, v => set('blending', v))),
      field('Shape', selectInput(PARTICLE_ENUMS.shape.map(v => [v, cap(v)]), p.shape, v => set('shape', v)))));
    const sz = [0, 1, 2].map(i => field(['Size X', 'Size Y', 'Size Z'][i], numInput(p.shapeSize[i], { step: .1, min: 0, max: 100, onChange: v => { const a = [...p.shapeSize]; a[i] = v; set('shapeSize', a); } })));
    wrap.append(grid(4, ...sz, field('Floor', selectInput(PARTICLE_ENUMS.floor.map(v => [v, cap(v)]), p.floor, v => set('floor', v)))));
  },
  mesh(wrap, { sel, fx, p, set }) {
    const g = el('div', 'grid g4');
    g.append(field('Shape', selectInput(MESH_SHAPES.map(v => [v, cap(v)]), p.shape, v => set('shape', v))));
    for (const [k, label, min, max, step] of MESH_FIELDS) { const i = numInput(p[k], { step, min, max, onChange: v => set(k, Math.min(max, Math.max(min, v))) }); i.dataset.fx = k; g.append(field(label, i)); }
    g.append(checkInput('2-sided', p.doubleSided, v => set('doubleSided', v)));
    wrap.append(g);
    const specs = fx.uniformSpecs(sel);
    if (specs.length) {
      const ug = el('div', 'grid g2'); ug.style.marginTop = '4px';
      for (const u of specs) ug.append(uniformCell(u.name, u.type, p.uniforms?.[u.name] ?? u.default ?? UNIFORM_DEFAULT[u.type], v => set('uniforms', { ...(p.uniforms ?? {}), [u.name]: v })));
      wrap.append(ug);
    }
  }
};

/** Inspector section for effects (any behavior). All edits are history commands (effect params are JSON). */
export class EffectPanel {
  constructor({ effects, history }) { Object.assign(this, { effects, history }); }
  render(sel) {
    const fx = this.effects, e = sel.userData.phatarianEffect, p = fx.params(sel), def = fx.def(sel);
    const edit = (label, mutate) => this.history.change(label, () => fx.capture(sel), s => fx.applyState(sel, s), mutate);
    const set = (k, v) => edit('Edit effect', () => fx.setParam(sel, k, v));
    const wrap = el('div', 'fx-panel');
    wrap.append(subhead(`EFFECT · ${def?.label ?? e.preset}`, tip(TIP)));
    const render = RENDERERS[e.kind];
    if (!def) wrap.append(el('div', 'hint', 'This effect\'s library resource is not available; the saved parameters are still used.'));
    if (e.refs?.shader || e.refs?.material) wrap.append(el('div', 'small', `Uses ${[e.refs.shader && `shader ${e.refs.shader}`, e.refs.material && `material ${e.refs.material}`].filter(Boolean).join(' · ')}`));
    if (render) render(wrap, { sel, fx, p, set }); else wrap.append(el('div', 'hint', `Behavior "${e.kind}" has no inspector in this version.`));
    return wrap;
  }
}
