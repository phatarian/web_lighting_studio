import { str, vec, num, validate } from '../schema.js';
import { envelope, check, allDeps, parseJSON, jsonFiles } from './common.js';
import { EFFECT_BEHAVIORS } from '../behaviors.js';

/** Effect: JSON declaration of one behavior (+ its params) and optional references to a shader, a material and animations by id. */
export const EffectType = {
  type: 'effect', folder: 'effect', extensions: ['.json'], schemaVersions: [1],
  schema: envelope('effect', {
    behavior: str({ minLength: 1, maxLength: 32 }), position: vec(3, num(-1000, 1000)), params: { type: 'any' },
    shader: { type: 'ref', refType: 'shader' }, material: { type: 'ref', refType: 'material' }, animations: { type: 'array', items: { type: 'ref', refType: 'animation' }, maxItems: 8 }
  }),
  files: e => ({ main: e.file }), group: jsonFiles,
  parse: (t, ctx) => parseJSON(t.main, ctx.name),
  validate(res) {
    const out = check(res, this);
    if (out.errors.length) return out;
    const b = EFFECT_BEHAVIORS[res.behavior];
    if (!b) { out.errors.push(`$.behavior: unknown behavior "${res.behavior}" (engine supports: ${Object.keys(EFFECT_BEHAVIORS).join(', ')})`); return out; }
    if (res.params !== undefined) {
      const p = validate(res.params, b.params(), '$.params'); out.errors.push(...p.errors); out.warnings.push(...p.warnings);
    }
    if (res.material && !b.allowMaterial) out.errors.push(`$.material: behavior "${res.behavior}" does not use a material`);
    if (res.behavior === 'mesh' && !!res.shader === !!res.material) out.errors.push('$: a "mesh" effect needs exactly one of "shader" or "material"');
    return out;
  },
  /** Cross-resource rules, run once all resources are registered. Returns error strings. */
  checkRefs(res, get) {
    const errs = [], b = EFFECT_BEHAVIORS[res.behavior]; if (!b) return errs;
    if (res.shader) { const s = get(res.shader); if (s && s.type === 'shader' && s.contract !== b.shaderContract) errs.push(`shader ${res.shader} uses contract ${s.contract}; behavior "${res.behavior}" needs ${b.shaderContract}`); }
    return errs;
  },
  refsOf: res => [res.shader && { id: res.shader, type: 'shader' }, res.material && { id: res.material, type: 'material' }, ...(res.animations ?? []).map(id => ({ id, type: 'animation' }))].filter(Boolean),
  summary: (res, out) => ({ behavior: res.behavior, dependencies: allDeps(res, out.refs) })
};
