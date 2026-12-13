import * as THREE from 'three';
import { evaluate, paramDefaults } from './AnimationEngine.js';

/**
 * Non-destructive object animation. Layers (presets) are stored in userData and applied only for the duration of a render:
 * applyAll() before drawing, revertAll() right after. Gizmo, Inspector, history and JSON therefore always see the base pose.
 */
export class AnimationManager {
  #saved = new Map(); #mixers = new Map(); #clipSnaps = new Map(); #warned;
  constructor({ sceneMgr, bus, library }) { Object.assign(this, { sceneMgr, bus, library }); this.time = 0; this.playing = true; this.dt = 0; this.#warned = new WeakSet(); }
  layers(o) { return o.userData.phatarianAnimations ?? []; }
  /** Animation resource of a layer (layers store the resource id; legacy short names such as "spin" still resolve). */
  def(layer) { return this.library?.find('animation', layer.preset) ?? null; }
  /** New layer for a library animation (id or legacy alias), or null when that resource is not available. */
  newLayer(idOrAlias) { const d = this.library?.find('animation', idOrAlias); return d ? { preset: d.id, enabled: true, params: paramDefaults(d) } : null; }
  advance(dt) { this.dt = this.playing ? dt : 0; if (this.playing) this.time += dt; }
  setPlaying(on) { this.playing = !!on; this.bus.emit('play:changed', this.playing); }
  resetTime() { this.time = 0; for (const [, rt] of this.#mixers) rt.mixer.stopAllAction(); this.#mixers.clear(); this.bus.emit('play:changed', this.playing); }

  #eval(o, l, t) {
    const def = this.def(l); if (!def) return;
    try { evaluate(o, def, l, t); } catch (e) { if (!this.#warned.has(l)) { this.#warned.add(l); console.warn(`[animation] ${l.preset} failed and is skipped:`, e); } }
  }
  applyAll() {
    this.#saved.clear(); this.#clipSnaps.clear();
    for (const o of [...this.#mixers.keys()]) if (!this.sceneMgr.isEntity(o)) this.#mixers.delete(o);
    this.sceneMgr.eachEntity(o => {
      const L = o.userData.phatarianAnimations;
      if (L?.some(l => l?.enabled)) {
        this.#saved.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
        for (const l of L) if (l?.enabled) this.#eval(o, l, this.time);
      }
      const c = o.userData.phatarianClips;
      if (o.animations?.length && (c?.active?.length || this.#mixers.has(o))) this.#clips(o, c);
    });
    this.dt = 0;
  }
  #clips(o, c) {
    let rt = this.#mixers.get(o); if (!rt) { rt = { mixer: new THREE.AnimationMixer(o), actions: new Map() }; this.#mixers.set(o, rt); }
    for (const clip of o.animations) {
      const want = !!c?.active?.includes(clip.name); let a = rt.actions.get(clip.name);
      if (want && !a) { a = rt.mixer.clipAction(clip); a.setLoop(c.loop === false ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = true; a.play(); rt.actions.set(clip.name, a); }
      if (!want && a) { a.stop(); rt.actions.delete(clip.name); }
    }
    const snap = []; o.traverse(n => snap.push([n, n.position.clone(), n.quaternion.clone(), n.scale.clone()])); this.#clipSnaps.set(o, snap);
    rt.mixer.update(this.dt);
  }
  revertAll() {
    for (const [o, b] of this.#saved) { o.position.copy(b.p); o.quaternion.copy(b.q); o.scale.copy(b.s); }
    for (const snap of this.#clipSnaps.values()) for (const [n, p, q, s] of snap) { n.position.copy(p); n.quaternion.copy(q); n.scale.copy(s); }
    this.#saved.clear(); this.#clipSnaps.clear();
  }
}
