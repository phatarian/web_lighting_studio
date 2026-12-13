import { ParticleSystem } from '../ParticleSystem.js';

/** Behavior "particles": CPU particle simulation. Covers particle effects and physics effects (gravity, floor bounce) alike. */
export const ParticlesBehavior = {
  kind: 'particles',
  create(group, params, ctx) {
    const frag = ctx.shaderRes?.source?.fragment, ps = new ParticleSystem(params, frag ? { fragmentShader: frag } : {});
    ps.points.material.name = ctx.shaderRes?.id ?? 'particles';
    ctx.markInternal(ps.points); group.add(ps.points);
    return { ps };
  },
  setParams(rt, params) { rt.ps.setParams(params); },
  update(rt, { dt, playing, scale, time }) {
    const u = rt.ps.points.material.uniforms; u.uScale.value = scale; u.uTime.value = time;
    if (playing) rt.ps.update(dt);
  },
  restart(rt) { rt.ps.reset(); },
  burst(rt) { rt.ps.burstNow(); },
  dispose(rt) { rt.ps.points.geometry.dispose(); rt.ps.points.material.dispose(); }
};
