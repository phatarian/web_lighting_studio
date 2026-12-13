import * as THREE from 'three';
import { Command } from '../systems/HistoryManager.js';
import { parseUniforms as parseGlslUniforms } from '../library/glsl.js';
import { CONTRACTS, THREE_PIN } from '../library/contracts.js';

/**
 * surface@1 default vertex shader. Guarantees the varyings of the contract: vUv, vNormal (view space), vWorldPosition, vViewPosition (view space).
 * Skinning / morph targets are not part of the contract: a custom .vert must provide them.
 */
export const DEFAULT_VERT = 'varying vec2 vUv; varying vec3 vNormal; varying vec3 vWorldPosition; varying vec3 vViewPosition; void main(){ vUv = uv; vNormal = normalize(normalMatrix * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPosition = wp.xyz; vec4 vp = viewMatrix * wp; vViewPosition = vp.xyz; gl_Position = projectionMatrix * vp; }';
export const parseUniforms = src => parseGlslUniforms(src).filter(u => u.name !== 'uTime');
const DEFAULT = { float: 1, int: 1, bool: false, vec2: [1, 1], vec3: [1, 1, 1], vec4: [1, 1, 1, 1] };
const toValue = (type, v) => type === 'vec2' ? new THREE.Vector2(...v) : type === 'vec3' ? new THREE.Vector3(...v) : type === 'vec4' ? new THREE.Vector4(...v) : type === 'bool' ? !!v : Number(v);
const toJSON = v => v?.isVector2 || v?.isVector3 || v?.isVector4 ? v.toArray() : v;
const SIDES = { front: THREE.FrontSide, back: THREE.BackSide, double: THREE.DoubleSide };

/**
 * GLSL shaders (user files or library resources) as THREE.ShaderMaterial, following the surface@1 contract.
 * Applying a shader to an object replaces EVERY material slot of that object (all meshes under it) and nothing else.
 */
export class ShaderManager {
  constructor({ assets, history, bus, rendererMgr, sceneMgr, objects, library }) {
    Object.assign(this, { assets, history, bus, sceneMgr, objects, library }); this.count = 0;
    rendererMgr.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const log = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || '';
      bus.emit('toast', 'Shader compile error: ' + (log.split('\n').find(l => l.trim()) || 'see the browser console'));
    };
    if (`0.${THREE.REVISION}.0` !== THREE_PIN) console.warn(`[shader] contracts were verified against three@${THREE_PIN}, running r${THREE.REVISION}; re-verify before upgrading.`);
  }
  contract(id = 'surface@1') { return CONTRACTS[id]; }

  // ------------------------------------------------------------------ sources
  async register(files) {
    let vertexId = null, fragmentId = null;
    for (const f of files) { const e = await this.assets.registerFile(f, 'shader'); if (/\.(vert|vs)$/i.test(f.name)) vertexId = e.id; else fragmentId = e.id; }
    if (!fragmentId) throw new Error('Select a fragment shader (.frag / .fs / .glsl)');
    return { vertexId, fragmentId };
  }
  /** Library shader -> assets (so scenes and bundles stay self-contained), keeping the library id for re-linking. */
  async registerLibrary(id) {
    const res = this.library?.get(id); if (!res || res.type !== 'shader') throw new Error(`Shader ${id} is not available in the library`);
    if (res.contract !== 'surface@1') throw new Error(`Shader ${id} is a ${res.contract} shader; only surface@1 shaders can be applied to objects`);
    const src = this.library.shaderSource(id), enc = s => new TextEncoder().encode(s).buffer;
    const f = await this.assets.registerBytes({ kind: 'shader', fileName: res.files.fragment, bytes: enc(src.fragment), libraryId: id });
    const v = src.vertex ? await this.assets.registerBytes({ kind: 'shader', fileName: res.files.vertex, bytes: enc(src.vertex), libraryId: id }) : null;
    return { vertexId: v?.id ?? null, fragmentId: f.id, libraryId: id, render: res.render ?? null };
  }
  text(id) { return new TextDecoder().decode(this.assets.get(id).bytes); }

  // ------------------------------------------------------------------ materials
  #build({ vert, frag, uniforms, defaults, name, render, spec }) {
    const u = { uTime: { value: 0 } }, types = {};
    for (const { type, name: n } of [...parseUniforms(vert), ...parseUniforms(frag)]) { types[n] = type; u[n] = { value: toValue(type, uniforms?.[n]?.value ?? defaults?.[n] ?? DEFAULT[type]) }; }
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: u });
    if (render) {
      if (render.transparent !== undefined) m.transparent = render.transparent;
      if (render.depthWrite !== undefined) m.depthWrite = render.depthWrite;
      if (render.blending) m.blending = render.blending === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (render.side) m.side = SIDES[render.side];
    }
    m.name = name; m.userData.phatarianShader = { ...spec, types, ...(render ? { render } : {}) }; this.count++;
    return m;
  }
  createMaterial({ vertexId, fragmentId, uniforms, libraryId = null, render = null }) {
    const defaults = libraryId ? this.library?.get(libraryId)?.defaults : null;
    return this.#build({ vert: vertexId ? this.text(vertexId) : DEFAULT_VERT, frag: this.text(fragmentId), uniforms, defaults, render,
      name: this.assets.get(fragmentId).fileName, spec: { vertexId, fragmentId, ...(libraryId ? { libraryId } : {}) } });
  }
  /** Material straight from the library (no assets, no history): used by effects and material templates. `plain` = { uName: value }. */
  createLibraryMaterial(id, plain = {}, stateOverrides = null) {
    const res = this.library?.get(id); if (!res || res.type !== 'shader') throw new Error(`Shader ${id} is not available in the library`);
    const src = this.library.shaderSource(id), m = this.#build({ vert: src.vertex ?? DEFAULT_VERT, frag: src.fragment, uniforms: stateOverrides, defaults: res.defaults, render: res.render, name: res.label, spec: { libraryId: id } });
    this.applyUniformValues(m, plain); return m;
  }
  isShader(m) { return !!m?.userData?.phatarianShader; }
  uniformState(m) { const out = {}; for (const [name, type] of Object.entries(m.userData.phatarianShader.types)) out[name] = { type, value: toJSON(m.uniforms[name].value) }; return out; }
  applyUniforms(m, state) { for (const [n, s] of Object.entries(state)) if (m.uniforms[n]) m.uniforms[n].value = toValue(s.type, s.value); }
  /** Plain values: { uColor: [r,g,b], uPower: 2 }. Unknown names are ignored. */
  applyUniformValues(m, plain, { reset = false } = {}) {
    const spec = m.userData?.phatarianShader, t = spec?.types; if (!t) return;
    const defaults = (spec.libraryId && this.library?.get(spec.libraryId)?.defaults) || {};
    for (const n of Object.keys(t)) {
      const v = plain?.[n] ?? (reset ? (defaults[n] ?? DEFAULT[t[n]]) : undefined);       // reset: anything not listed goes back to the shader's default
      if (v !== undefined && m.uniforms[n]) m.uniforms[n].value = toValue(t[n], v);
    }
  }
  update(time) {
    if (!this.count) return;
    this.sceneMgr.eachEntity(root => root.traverse(o => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m?.userData?.phatarianShader) m.uniforms.uTime.value = time; }));
  }

  // ------------------------------------------------------------------ applying to objects
  /** Meshes (with their materials) that belong to an entity: its own and every descendant's, internal helpers excluded. */
  meshesOf(entity) { const out = []; entity?.traverse(o => { if (o.isMesh && !this.sceneMgr.isInternal(o)) out.push(o); }); return out; }
  /**
   * Replaces ALL material slots of `entity` (every mesh below it, every slot of each) with one shader material. One undo step.
   * Returns the material, or null when the entity has no mesh to apply it to.
   */
  applyToObject(entity, spec, label = 'Apply GLSL shader') {
    const meshes = this.meshesOf(entity); if (!meshes.length) return null;
    const mat = this.createMaterial(spec), olds = meshes.map(m => m.material);
    const set = (mesh, v) => { mesh.material = v; this.bus.emit('material:assigned', mesh); };
    const next = (mesh, old) => Array.isArray(old) ? old.map(() => mat) : mat;      // same number of slots as before
    this.history.execute(new Command(label, () => meshes.forEach((m, i) => set(m, next(m, olds[i]))), () => meshes.forEach((m, i) => set(m, olds[i]))));
    return mat;
  }
  /** Add -> Shader with a user file (.frag/.vert): selected object gets it on all slots; with nothing suitable selected a new Sphere is created. */
  async addFromFiles(files, target) {
    const spec = await this.register(files);
    return this.#applyOrCreate(target, spec, this.assets.get(spec.fragmentId).fileName.replace(/\.[^.]+$/, ''));
  }
  async addFromLibrary(id, target, stateOverrides = null) {
    const spec = { ...(await this.registerLibrary(id)), uniforms: stateOverrides ?? undefined };
    return this.#applyOrCreate(target, spec, this.library.get(id).label.replace(/\s+/g, '_'));
  }
  #applyOrCreate(target, spec, name) {
    const mat = target && this.meshesOf(target).length ? this.applyToObject(target, spec) : null;
    if (mat) return { material: mat, object: target, created: false };
    const mesh = this.objects.createPrimitive('sphere', name); mesh.material = this.createMaterial(spec); this.objects.addEntity(mesh, 'Add shader object');
    return { material: mesh.material, object: mesh, created: true };
  }
  /** Back-compat: Add -> Load GLSL with no target (always a new Sphere). */
  async addObject(files) { return (await this.addFromFiles(files, null)).object; }
}
