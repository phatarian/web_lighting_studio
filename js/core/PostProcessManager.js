import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { GlitchPass } from 'three/addons/postprocessing/GlitchPass.js';
import { FilmPass } from 'three/addons/postprocessing/FilmPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

/** Effect catalogue: defaults + UI field descriptors ([key, label, min, max, step]). */
export const POST_TYPES = {
  bloom: { label: 'Bloom', defaults: { strength: .6, radius: .4, threshold: .85 }, fields: [['strength', 'Strength', 0, 3, .05], ['radius', 'Radius', 0, 1, .05], ['threshold', 'Threshold', 0, 2, .05]] },
  dof: { label: 'Depth of Field', defaults: { focus: 8, aperture: .0003, maxblur: .012 }, fields: [['focus', 'Focus', .1, 500, .1], ['aperture', 'Aperture', 0, .01, .0001], ['maxblur', 'Max blur', 0, .05, .001]] },
  glitch: { label: 'Glitch', defaults: { wild: false }, fields: [], checks: [['wild', 'Wild']] },
  film: { label: 'Film', defaults: { intensity: .35, grayscale: false }, fields: [['intensity', 'Intensity', 0, 1, .05]], checks: [['grayscale', 'Gray']] },
  pixel: { label: 'Pixel', defaults: { size: 4 }, fields: [['size', 'Size px', 1, 64, 1]] },
  aa: { label: 'Anti-aliasing', defaults: { mode: 'smaa' }, fields: [], selects: [['mode', 'Mode', [['smaa', 'SMAA'], ['fxaa', 'FXAA'], ['msaa', 'MSAA 4x']]]] }
};
const PixelShader = {
  uniforms: { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(1, 1) }, pixelSize: { value: 4 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float pixelSize; varying vec2 vUv; void main(){ vec2 d = pixelSize / resolution; vec2 uv = d * floor(vUv / d) + d * 0.5; gl_FragColor = texture2D(tDiffuse, uv); }'
};

/** Ordered stack of post-processing effects feeding RendererManager's EffectComposer. Stack state is JSON (history-friendly). */
export class PostProcessManager {
  #passes = new Map(); #serial = 0;
  constructor({ rendererMgr, sceneMgr, cameraMgr }) {
    Object.assign(this, { rendererMgr, sceneMgr, cameraMgr }); this.stack = [];
    rendererMgr.onResize = () => this.#syncSize();
  }
  capture() { return this.stack.map(({ id, type, enabled, params }) => ({ id, type, enabled, params: { ...params } })); }
  applyState(list) {
    this.stack = (list || []).filter(s => POST_TYPES[s.type]).map(s => ({ id: s.id ?? ++this.#serial, type: s.type, enabled: s.enabled !== false, params: { ...POST_TYPES[s.type].defaults, ...s.params } }));
    for (const s of this.stack) this.#serial = Math.max(this.#serial, s.id);
    this.#rebuild();
  }
  addType(type) { this.stack.push({ id: ++this.#serial, type, enabled: true, params: { ...POST_TYPES[type].defaults } }); this.#rebuild(); }
  removeAt(i) { this.stack.splice(i, 1); this.#rebuild(); }
  move(i, d) { const j = i + d; if (j < 0 || j >= this.stack.length) return; [this.stack[i], this.stack[j]] = [this.stack[j], this.stack[i]]; this.#rebuild(); }
  setEnabled(i, on) { this.stack[i].enabled = !!on; this.#rebuild(); }
  setParam(i, key, value) {                                   // live update, no rebuild unless the AA mode changes
    const it = this.stack[i]; it.params[key] = value;
    if (it.type === 'aa') { this.#rebuild(); return; }
    const p = this.#passes.get(String(it.id)); if (p) this.#apply(it, p);
  }
  focusDistance(obj) {                                        // world distance camera -> object, for Depth of Field
    const box = new THREE.Box3(); if (obj) box.setFromObject(obj);
    const c = box.isEmpty() ? (obj ? obj.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
    return this.cameraMgr.camera.position.distanceTo(c);
  }
  #size() { const v = this.rendererMgr.viewport, pr = this.rendererMgr.renderer.getPixelRatio(); return [Math.max(1, v.clientWidth * pr), Math.max(1, v.clientHeight * pr)]; }
  #create(it) {
    const { scene } = this.sceneMgr, camera = this.cameraMgr.camera, [w, h] = this.#size(), p = it.params;
    if (it.type === 'bloom') return new UnrealBloomPass(new THREE.Vector2(w, h), p.strength, p.radius, p.threshold);
    if (it.type === 'dof') return new BokehPass(scene, camera, { focus: p.focus, aperture: p.aperture, maxblur: p.maxblur });
    if (it.type === 'glitch') return new GlitchPass();
    if (it.type === 'film') return new FilmPass(p.intensity, p.grayscale);
    if (it.type === 'pixel') return new ShaderPass({ ...PixelShader, uniforms: THREE.UniformsUtils.clone(PixelShader.uniforms) });
    if (it.params.mode === 'fxaa') return new ShaderPass(FXAAShader);
    return it.params.mode === 'smaa' ? new SMAAPass(w, h) : null;           // 'msaa' has no pass
  }
  #apply(it, pass) {
    const p = it.params;
    if (it.type === 'bloom') { pass.strength = p.strength; pass.radius = p.radius; pass.threshold = p.threshold; }
    else if (it.type === 'dof') { pass.uniforms.focus.value = p.focus; pass.uniforms.aperture.value = p.aperture; pass.uniforms.maxblur.value = p.maxblur; }
    else if (it.type === 'glitch') pass.goWild = !!p.wild;
    else if (it.type === 'film') { pass.uniforms.intensity.value = p.intensity; pass.uniforms.grayscale.value = !!p.grayscale; }
    else if (it.type === 'pixel') pass.uniforms.pixelSize.value = p.size;
    pass.enabled = it.enabled;
  }
  #rebuild() {
    const before = [], after = [], keep = new Set(); let msaa = 0;
    for (const it of this.stack) {
      const key = it.type === 'aa' ? `${it.id}:${it.params.mode}` : String(it.id);
      if (it.type === 'aa' && it.params.mode === 'msaa') { if (it.enabled) msaa = 4; continue; }
      let pass = this.#passes.get(key); if (!pass) { pass = this.#create(it); if (!pass) continue; this.#passes.set(key, pass); }
      keep.add(key); this.#apply(it, pass); (it.type === 'aa' ? after : before).push(pass);
    }
    for (const [k, p] of this.#passes) if (!keep.has(k)) { p.dispose?.(); this.#passes.delete(k); }
    this.rendererMgr.setMSAA(msaa);
    this.rendererMgr.setPasses(before, after);
  }
  #syncSize() {
    const [w, h] = this.#size();
    for (const it of this.stack) {
      const p = this.#passes.get(it.type === 'aa' ? `${it.id}:${it.params.mode}` : String(it.id)); if (!p) continue;
      if (it.type === 'pixel') p.uniforms.resolution.value.set(w, h);
      if (it.type === 'aa' && it.params.mode === 'fxaa') p.uniforms.resolution.value.set(1 / w, 1 / h);
    }
  }
}
