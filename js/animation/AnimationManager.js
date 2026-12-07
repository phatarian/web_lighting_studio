import * as THREE from 'three';

const F = (k, l, min, max, step) => [k, l, min, max, step];
export const ANIM_PRESETS = {
  spin: { label: 'Spin', axis: true, defaults: { axis: 'y', speed: 90, phase: 0 }, fields: [F('speed', 'Deg/s', -720, 720, 5), F('phase', 'Phase°', -360, 360, 5)] },
  float: { label: 'Float', axis: true, defaults: { axis: 'y', amplitude: .25, speed: .5, phase: 0 }, fields: [F('amplitude', 'Amp', 0, 20, .05), F('speed', 'Hz', 0, 10, .05), F('phase', 'Phase°', -360, 360, 5)] },
  pulse: { label: 'Pulse', defaults: { amplitude: .15, speed: .8, phase: 0 }, fields: [F('amplitude', 'Amp', 0, 2, .05), F('speed', 'Hz', 0, 10, .05), F('phase', 'Phase°', -360, 360, 5)] },
  swing: { label: 'Swing', axis: true, defaults: { axis: 'z', amplitude: 25, speed: .6, phase: 0 }, fields: [F('amplitude', 'Deg', 0, 180, 1), F('speed', 'Hz', 0, 10, .05), F('phase', 'Phase°', -360, 360, 5)] },
  orbit: { label: 'Orbit', axis: true, defaults: { axis: 'y', speed: 30, px: 0, py: 0, pz: 0 }, fields: [F('speed', 'Deg/s', -720, 720, 5), F('px', 'Pivot X', -100, 100, .1), F('py', 'Pivot Y', -100, 100, .1), F('pz', 'Pivot Z', -100, 100, .1)] },
  bounce: { label: 'Bounce', defaults: { height: .6, speed: .8, phase: 0 }, fields: [F('height', 'Height', 0, 20, .05), F('speed', 'Hz', 0, 10, .05), F('phase', 'Phase°', -360, 360, 5)] },
  shake: { label: 'Shake', defaults: { amplitude: .05, speed: 6, phase: 0 }, fields: [F('amplitude', 'Amp', 0, 5, .01), F('speed', 'Hz', 0, 30, .1), F('phase', 'Phase°', -360, 360, 5)] }
};
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const rad = THREE.MathUtils.degToRad, TAU = Math.PI * 2;

/**
 * Non-destructive object animation. Layers (presets) are stored in userData and applied only for the duration of a render:
 * applyAll() before drawing, revertAll() right after. Gizmo, Inspector, history and JSON therefore always see the base pose.
 */
export class AnimationManager {
  #saved = new Map(); #mixers = new Map(); #clipSnaps = new Map();
  constructor({ sceneMgr, bus }) { Object.assign(this, { sceneMgr, bus }); this.time = 0; this.playing = true; this.dt = 0; }
  layers(o) { return o.userData.phatarianAnimations ?? []; }
  newLayer(preset) { return { preset, enabled: true, params: { ...ANIM_PRESETS[preset].defaults } }; }
  advance(dt) { this.dt = this.playing ? dt : 0; if (this.playing) this.time += dt; }
  setPlaying(on) { this.playing = !!on; this.bus.emit('play:changed', this.playing); }
  resetTime() { this.time = 0; for (const [, rt] of this.#mixers) rt.mixer.stopAllAction(); this.#mixers.clear(); this.bus.emit('play:changed', this.playing); }

  #eval(o, l, t) {
    const p = l.params, ax = AXES[p.axis] || AXES.y, ph = rad(p.phase || 0);
    if (l.preset === 'spin') o.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(ax, rad(p.speed * t) + ph));
    else if (l.preset === 'float') o.position.addScaledVector(ax, p.amplitude * Math.sin(TAU * p.speed * t + ph));
    else if (l.preset === 'pulse') o.scale.multiplyScalar(1 + p.amplitude * Math.sin(TAU * p.speed * t + ph));
    else if (l.preset === 'swing') o.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(ax, rad(p.amplitude) * Math.sin(TAU * p.speed * t + ph)));
    else if (l.preset === 'orbit') { const pv = new THREE.Vector3(p.px, p.py, p.pz); o.position.sub(pv).applyAxisAngle(ax, rad(p.speed * t)).add(pv); }
    else if (l.preset === 'bounce') o.position.y += p.height * Math.abs(Math.sin(Math.PI * p.speed * t + ph));
    else if (l.preset === 'shake') o.position.add(new THREE.Vector3(Math.sin(37.1 * p.speed * t + ph), Math.sin(41.7 * p.speed * t + 1 + ph), Math.sin(29.3 * p.speed * t + 2 + ph)).multiplyScalar(p.amplitude));
  }
  applyAll() {
    this.#saved.clear(); this.#clipSnaps.clear();
    for (const o of [...this.#mixers.keys()]) if (!this.sceneMgr.isEntity(o)) this.#mixers.delete(o);
    this.sceneMgr.eachEntity(o => {
      const L = o.userData.phatarianAnimations;
      if (L?.some(l => l.enabled)) {
        this.#saved.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
        for (const l of L) if (l.enabled) this.#eval(o, l, this.time);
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
