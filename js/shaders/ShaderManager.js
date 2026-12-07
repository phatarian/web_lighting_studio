import * as THREE from 'three';
import { Command } from '../systems/HistoryManager.js';

export const DEFAULT_VERT = 'varying vec2 vUv; varying vec3 vNormal; varying vec3 vWorldPosition; void main(){ vUv = uv; vNormal = normalize(normalMatrix * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPosition = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }';
const RESERVED = new Set(['uTime']);
export function parseUniforms(src) {
  const out = [], seen = new Set(), re = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?(float|int|bool|vec2|vec3|vec4)\s+(\w+)\s*;/g;
  const code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (let m; (m = re.exec(code));) if (!RESERVED.has(m[2]) && !seen.has(m[2])) { seen.add(m[2]); out.push({ type: m[1], name: m[2] }); }
  return out;
}
const DEFAULT = { float: 1, int: 1, bool: false, vec2: [1, 1], vec3: [1, 1, 1], vec4: [1, 1, 1, 1] };
const toValue = (type, v) => type === 'vec2' ? new THREE.Vector2(...v) : type === 'vec3' ? new THREE.Vector3(...v) : type === 'vec4' ? new THREE.Vector4(...v) : type === 'bool' ? !!v : Number(v);
const toJSON = v => v?.isVector2 || v?.isVector3 || v?.isVector4 ? v.toArray() : v;

/** User GLSL: files become assets, materials are THREE.ShaderMaterial. Contract: uTime (seconds) + varyings vUv, vNormal, vWorldPosition. */
export class ShaderManager {
  constructor({ assets, history, bus, rendererMgr, sceneMgr, objects }) {
    Object.assign(this, { assets, history, bus, sceneMgr, objects }); this.count = 0;
    rendererMgr.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const log = gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || '';
      bus.emit('toast', 'Shader compile error: ' + (log.split('\n').find(l => l.trim()) || 'see the browser console'));
    };
  }
  async register(files) {
    let vertexId = null, fragmentId = null;
    for (const f of files) { const e = await this.assets.registerFile(f, 'shader'); if (/\.(vert|vs)$/i.test(f.name)) vertexId = e.id; else fragmentId = e.id; }
    if (!fragmentId) throw new Error('Select a fragment shader (.frag / .fs / .glsl)');
    return { vertexId, fragmentId };
  }
  text(id) { return new TextDecoder().decode(this.assets.get(id).bytes); }
  createMaterial({ vertexId, fragmentId, uniforms }) {
    const frag = this.text(fragmentId), vert = vertexId ? this.text(vertexId) : DEFAULT_VERT, u = { uTime: { value: 0 } }, types = {};
    for (const { type, name } of [...parseUniforms(vert), ...parseUniforms(frag)]) { types[name] = type; u[name] = { value: toValue(type, uniforms?.[name]?.value ?? DEFAULT[type]) }; }
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: u });
    m.name = this.assets.get(fragmentId).fileName; m.userData.phatarianShader = { vertexId, fragmentId, types }; this.count++;
    return m;
  }
  isShader(m) { return !!m?.userData?.phatarianShader; }
  uniformState(m) { const out = {}; for (const [name, type] of Object.entries(m.userData.phatarianShader.types)) out[name] = { type, value: toJSON(m.uniforms[name].value) }; return out; }
  applyUniforms(m, state) { for (const [n, s] of Object.entries(state)) if (m.uniforms[n]) m.uniforms[n].value = toValue(s.type, s.value); }
  update(time) { if (!this.count) return; this.sceneMgr.eachEntity(o => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m?.userData?.phatarianShader) m.uniforms.uTime.value = time; }); }
  async addObject(files) {
    const spec = await this.register(files), mesh = this.objects.createPrimitive('sphere', this.assets.get(spec.fragmentId).fileName.replace(/\.[^.]+$/, ''));
    mesh.material = this.createMaterial(spec); this.objects.addEntity(mesh, 'Add shader object'); return mesh;
  }
  async applyToSlot(mesh, slot, files) {
    const spec = await this.register(files), mat = this.createMaterial(spec), isArr = Array.isArray(mesh.material), old = isArr ? mesh.material[slot] : mesh.material;
    const assign = m => { if (Array.isArray(mesh.material)) { const a = mesh.material.slice(); a[slot] = m; mesh.material = a; } else mesh.material = m; this.bus.emit('material:assigned', mesh); };
    this.history.execute(new Command('Apply custom GLSL', () => assign(mat), () => assign(old)));
    return mat;
  }
}
