import { str, num, bool, vec, color } from '../schema.js';
import { envelope, check, allDeps, parseJSON, jsonFiles } from './common.js';

/** Material: JSON template for a standard/physical PBR material, or a reference to a surface shader (+ uniform values). */
export const MaterialType = {
  type: 'material', folder: 'material', extensions: ['.json'], schemaVersions: [1],
  schema: envelope('material', {
    model: str({ enum: ['standard', 'physical'] }),
    params: { type: 'object', props: {
      baseColor: color(), roughness: num(0, 1), metallic: num(0, 1), normalScale: vec(2, num(-10, 10)), aoIntensity: num(0, 10),
      emissive: color(), emissiveIntensity: num(0, 100), opacity: num(0, 1), alphaTest: num(0, 1), transparent: bool(), doubleSided: bool(),
      clearcoat: num(0, 1), clearcoatRoughness: num(0, 1)
    } },
    shader: { type: 'ref', refType: 'shader' }, uniforms: { type: 'object', values: { type: 'any' } }
  }),
  files: e => ({ main: e.file }), group: jsonFiles,
  parse: (t, ctx) => parseJSON(t.main, ctx.name),
  validate(res) {
    const out = check(res, this); if (out.errors.length) return out;
    if (res.shader && (res.params || res.model)) out.errors.push('$: a material that references a "shader" must not also declare "model" / "params"');
    if (!res.shader && res.uniforms) out.errors.push('$.uniforms: only valid together with "shader"');
    if (!res.shader && !res.params) out.warnings.push('$: no "params" - the template creates a default material');
    const p = res.params ?? {};
    if (res.model !== 'physical' && (p.clearcoat !== undefined || p.clearcoatRoughness !== undefined)) out.errors.push('$.params: clearcoat needs "model": "physical"');
    return out;
  },
  refsOf: res => res.shader ? [{ id: res.shader, type: 'shader' }] : [],
  checkRefs(res, get) { const s = res.shader && get(res.shader); return s && s.type === 'shader' && s.contract !== 'surface@1' ? [`shader ${res.shader} uses contract ${s.contract}; a material needs surface@1`] : []; },
  summary: (res, out) => ({ dependencies: allDeps(res, out.refs) })
};
