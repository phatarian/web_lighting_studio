import * as THREE from 'three';
import { ParticlesBehavior } from './behaviors/ParticlesBehavior.js';
import { MeshBehavior } from './behaviors/MeshBehavior.js';
import { EFFECT_BEHAVIORS } from '../library/behaviors.js';

const clone = v => JSON.parse(JSON.stringify(v));

/**
 * Effect entities: a Group (type 'effect') holding whatever the effect's behavior builds, plus a small pick marker.
 * Which behavior runs is decided by the effect resource in the library ("particles", "mesh", ...); handlers are registered here,
 * so adding another behavior means writing one handler, not touching the manager. Params live in userData as plain JSON.
 */
export class EffectManager {
  #rt = new WeakMap(); #serial = 0; #handlers = new Map(); time = 0;
  constructor({ sceneMgr, library }) { Object.assign(this, { sceneMgr, library }); this.register(ParticlesBehavior); this.register(MeshBehavior); }
  /** Late-bound collaborators (they are created after the effect manager): { shaders, materialTemplates, animations }. */
  attach(services) { this.services = { ...this.services, ...services }; return this; }
  register(handler) { this.#handlers.set(handler.kind, handler); return this; }
  handler(kind) { return this.#handlers.get(kind) ?? null; }
  /** Behaviors the engine can run (known to the schema AND implemented by a handler). */
  isEffect(o) { return o?.userData?.phatarianType === 'effect'; }

  /**
   * create('phatarian.effect.fire' | legacy 'fire', name?, params?, saved?). `saved` ({ kind, refs }) lets a scene document rebuild an effect
   * even when its library resource is gone: the stored kind + params are enough.
   */
  create(idOrAlias, name, params, saved) {
    const def = this.library?.find('effect', idOrAlias);
    const kind = def?.behavior ?? saved?.kind ?? (EFFECT_BEHAVIORS[idOrAlias] ? idOrAlias : 'particles');
    const handler = this.handler(kind); if (!handler) throw new Error(`Effect "${idOrAlias}" needs the "${kind}" behavior, which this version does not implement`);
    if (!def && !saved && !params) throw new Error(`Unknown effect: ${idOrAlias}`);
    const refs = { shader: def?.shader ?? saved?.refs?.shader ?? null, material: def?.material ?? saved?.refs?.material ?? null };
    const label = def?.label ?? String(idOrAlias).split('.').pop();
    const g = new THREE.Group(); g.name = name || `${label.replace(/\s+/g, '_')}_${++this.#serial}`;
    if (!name && def?.position) g.position.set(...def.position);
    const all = { ...EFFECT_BEHAVIORS[kind].defaults, ...(def?.params ?? {}), ...(params || {}) };
    g.userData.phatarianType = 'effect';
    g.userData.phatarianEffect = { preset: def?.id ?? idOrAlias, kind, ...(refs.shader || refs.material ? { refs: Object.fromEntries(Object.entries(refs).filter(([, v]) => v)) } : {}), params: clone(all) };
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(.12), new THREE.MeshBasicMaterial({ color: 0x79c9c2, wireframe: true, toneMapped: false }));
    marker.name = 'emitter'; this.sceneMgr.markInternal(marker);
    const ctx = this.#context(refs);
    const h = handler.create(g, all, ctx); g.add(marker);
    this.#rt.set(g, { handler, h, marker, ctx });
    if (!name && def?.animations?.length && this.services?.animations) {
      const layers = def.animations.map(id => this.services.animations.newLayer(id)).filter(Boolean); if (layers.length) g.userData.phatarianAnimations = layers;
    }
    return g;
  }
  #context(refs) {
    const svc = this.services ?? {}, shaderRes = refs.shader ? this.library?.get(refs.shader) : null, materialRes = refs.material ? this.library?.get(refs.material) : null;
    return {
      shaderRes, materialRes, markInternal: o => this.sceneMgr.markInternal(o),
      makeMaterial: params => {
        if (shaderRes && svc.shaders) return svc.shaders.createLibraryMaterial(shaderRes.id, params.uniforms);
        if (materialRes && svc.materialTemplates) return svc.materialTemplates.create(materialRes);
        return new THREE.MeshBasicMaterial({ color: 0x79c9c2, wireframe: true });          // referenced resource missing: visible placeholder
      },
      applyUniforms: (m, u) => svc.shaders?.applyUniformValues(m, u, { reset: true })
    };
  }
  clone(g) {
    const e = g.userData.phatarianEffect, c = this.create(e.preset, g.name + '_Copy', e.params, { kind: e.kind, refs: e.refs });
    c.position.copy(g.position); c.position.x += .5; c.quaternion.copy(g.quaternion); c.scale.copy(g.scale);
    if (g.userData.phatarianAnimations) c.userData.phatarianAnimations = clone(g.userData.phatarianAnimations);
    return c;
  }
  params(g) { return g.userData.phatarianEffect.params; }
  /** The library resource an effect was made from (null when it is no longer available). */
  def(g) { return this.library?.find('effect', g.userData.phatarianEffect.preset) ?? null; }
  /** Uniforms (name/type/default) of the shader an effect references - what the Inspector can edit. */
  uniformSpecs(g) { const id = g.userData.phatarianEffect.refs?.shader; return (id && this.library?.get(id)?.uniforms) || []; }
  capture(g) { return clone(this.params(g)); }
  applyState(g, s) { const e = g.userData.phatarianEffect; e.params = clone(s); const r = this.#rt.get(g); r?.handler.setParams(r.h, e.params); }
  setParam(g, key, value) { const e = g.userData.phatarianEffect; e.params[key] = value; const r = this.#rt.get(g); r?.handler.setParams(r.h, e.params); }
  /** The particle system of a "particles" effect (tests and tools), otherwise undefined. */
  system(g) { return this.#rt.get(g)?.h.ps; }
  restart(g) { const r = this.#rt.get(g); r?.handler.restart(r.h); }
  burst(g) { const r = this.#rt.get(g); r?.handler.burst(r.h); }
  restartAll() { this.sceneMgr.eachEntity(o => { if (this.isEffect(o)) this.restart(o); }); }
  setMarkersVisible(v) { this.sceneMgr.eachEntity(o => { if (this.isEffect(o)) { const r = this.#rt.get(o); if (r) r.marker.visible = v; } }); }
  update(dt, playing, camera, rendererMgr) {
    if (playing) this.time += dt;
    const h = rendererMgr.renderer.domElement.height, scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.sceneMgr.eachEntity(o => {
      if (!this.isEffect(o)) return;
      const r = this.#rt.get(o); if (!r) return;
      try { r.handler.update(r.h, { dt, playing, scale, time: this.time }); } catch (e) { if (!r.failed) { r.failed = true; console.warn('[effect] update failed:', e); } }
    });
  }
}
