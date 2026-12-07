import * as THREE from 'three';
import { ParticleSystem } from './ParticleSystem.js';
import { EFFECT_PRESETS } from './EffectPresets.js';

/** Effect entities: a Group (type 'effect') holding the particle Points and a small pick marker. Params live in userData as plain JSON. */
export class EffectManager {
  #rt = new WeakMap(); #serial = 0;
  constructor({ sceneMgr }) { this.sceneMgr = sceneMgr; }
  isEffect(o) { return o?.userData?.phatarianType === 'effect'; }
  create(preset, name, params) {
    const def = EFFECT_PRESETS[preset]; if (!def) throw new Error(`Unknown effect: ${preset}`);
    const g = new THREE.Group(); g.name = name || `${def.label.replace(/\s+/g, '_')}_${++this.#serial}`;
    if (!name) g.position.set(...def.position);
    const all = { ...def.params, ...(params || {}) };
    g.userData.phatarianType = 'effect'; g.userData.phatarianEffect = { preset, params: JSON.parse(JSON.stringify(all)) };
    const ps = new ParticleSystem(all), marker = new THREE.Mesh(new THREE.OctahedronGeometry(.12), new THREE.MeshBasicMaterial({ color: 0x79c9c2, wireframe: true, toneMapped: false }));
    marker.name = 'emitter'; this.sceneMgr.markInternal(ps.points); this.sceneMgr.markInternal(marker); g.add(ps.points, marker);
    this.#rt.set(g, { ps, marker });
    return g;
  }
  clone(g) {
    const e = g.userData.phatarianEffect, c = this.create(e.preset, g.name + '_Copy', e.params);
    c.position.copy(g.position); c.position.x += .5; c.quaternion.copy(g.quaternion); c.scale.copy(g.scale);
    return c;
  }
  params(g) { return g.userData.phatarianEffect.params; }
  capture(g) { return JSON.parse(JSON.stringify(this.params(g))); }
  applyState(g, s) { const e = g.userData.phatarianEffect; e.params = JSON.parse(JSON.stringify(s)); this.#rt.get(g)?.ps.setParams(e.params); }
  setParam(g, key, value) { const e = g.userData.phatarianEffect; e.params[key] = value; this.#rt.get(g)?.ps.setParams(e.params); }
  system(g) { return this.#rt.get(g)?.ps; }
  restart(g) { this.#rt.get(g)?.ps.reset(); }
  burst(g) { this.#rt.get(g)?.ps.burstNow(); }
  restartAll() { this.sceneMgr.eachEntity(o => { if (this.isEffect(o)) this.restart(o); }); }
  setMarkersVisible(v) { this.sceneMgr.eachEntity(o => { if (this.isEffect(o)) { const r = this.#rt.get(o); if (r) r.marker.visible = v; } }); }
  update(dt, playing, camera, rendererMgr) {
    const h = rendererMgr.renderer.domElement.height, scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.sceneMgr.eachEntity(o => {
      if (!this.isEffect(o)) return;
      const ps = this.#rt.get(o)?.ps; if (!ps) return;
      ps.points.material.uniforms.uScale.value = scale; if (playing) ps.update(dt);
    });
  }
}
