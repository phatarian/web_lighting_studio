import { str, bool, obj } from '../schema.js';
import { envelope, check, allDeps } from './common.js';
import { parseHeader, parseUniforms, allUniforms, parseVaryings, hasMain, UNIFORM_TYPES } from '../glsl.js';
import { CONTRACTS, RESERVED_UNIFORMS } from '../contracts.js';

const ARITY = { float: 1, int: 1, bool: 1, vec2: 2, vec3: 3, vec4: 4 };

/**
 * Shader: plain GLSL. <name>.frag (+ optional <name>.vert) sit side by side; the metadata is the "// @key value" header of the .frag file.
 * Not an Effect: an Effect or a Material may *reference* a shader by id.
 */
export const ShaderType = {
  type: 'shader', folder: 'shader', extensions: ['.frag', '.vert'], schemaVersions: [1],
  schema: envelope('shader', { contract: str({ minLength: 3, maxLength: 40 }), files: obj({ fragment: str(), vertex: str() }, { required: ['fragment'] }), render: obj({ transparent: bool(), depthWrite: bool(), blending: str({ enum: ['normal', 'additive'] }), side: str({ enum: ['front', 'back', 'double'] }) }), uniforms: { type: 'any' }, varyings: { type: 'any' }, defaults: { type: 'any' } }),
  files: e => ({ fragment: e.files.fragment, ...(e.files.vertex ? { vertex: e.files.vertex } : {}) }),
  group(names) {
    const by = new Map();
    for (const n of names) { const m = /^(.*)\.(frag|vert)$/i.exec(n); if (!m) continue; by.set(m[1], { ...(by.get(m[1]) ?? {}), [m[2].toLowerCase() === 'frag' ? 'fragment' : 'vertex']: n }); }
    return [...by].map(([key, files]) => ({ key, files, error: files.fragment ? null : `${files.vertex}: a .vert file needs a .frag with the same name (it carries the resource header)` }));
  },
  parse(t, ctx) {
    const { meta, defaults, errors } = parseHeader(t.fragment);
    if (errors.length) throw new Error(`${ctx.name}: ${errors.join('; ')}`);
    const unis = parseUniforms(t.fragment).concat(t.vertex ? parseUniforms(t.vertex) : []).filter((u, i, a) => a.findIndex(x => x.name === u.name) === i && u.name !== 'uTime');
    const res = { id: meta.id, type: 'shader', schemaVersion: meta.schemaVersion ?? 1, version: meta.version, label: meta.label ?? meta.id, contract: meta.contract,
      files: ctx.files, uniforms: unis.map(u => ({ name: u.name, type: u.type, ...(defaults[u.name] !== undefined ? { default: defaults[u.name] } : {}) })),
      varyings: parseVaryings(t.fragment), defaults };
    for (const k of ['description', 'order']) if (meta[k] !== undefined) res[k] = meta[k];
    const render = {}; for (const k of ['transparent', 'depthWrite']) if (meta[k] !== undefined) render[k] = meta[k] === 'true';
    for (const k of ['blending', 'side']) if (meta[k] !== undefined) render[k] = meta[k];
    if (Object.keys(render).length) res.render = render;
    if (meta.aliases.length) res.aliases = meta.aliases;
    if (meta.dependencies.length) res.dependencies = meta.dependencies;
    Object.defineProperty(res, 'source', { value: { fragment: t.fragment, vertex: t.vertex ?? null }, enumerable: false });   // never serialized into manifests
    return res;
  },
  validate(res) {
    const plain = { ...res }; delete plain.uniforms; delete plain.varyings; delete plain.defaults;
    const out = check({ ...plain, uniforms: [], varyings: [], defaults: {} }, this); if (out.errors.length) return out;
    const c = CONTRACTS[res.contract], src = res.source;
    if (!c) { out.errors.push(`$.contract: unknown contract "${res.contract}" (known: ${Object.keys(CONTRACTS).join(', ')})`); return out; }
    if (!src) return out;
    for (const [role, text] of Object.entries(src)) {
      if (!text) continue;
      if (!hasMain(text)) out.errors.push(`${role} shader: no "void main()" found`);
      if (/^\s*#\s*version\b/m.test(text)) out.errors.push(`${role} shader: remove the #version line (three.js adds it)`);
      for (const u of allUniforms(text)) {
        if (!UNIFORM_TYPES.includes(u.type)) out.errors.push(`${role} shader: uniform "${u.name}" has unsupported type "${u.type}" (supported: ${UNIFORM_TYPES.join(', ')})`);
        else if (RESERVED_UNIFORMS.has(u.name) && !(u.name in c.engineUniforms)) out.errors.push(`${role} shader: uniform name "${u.name}" is reserved by the engine`);
        else if (u.name in c.engineUniforms && u.type !== c.engineUniforms[u.name]) out.errors.push(`${role} shader: engine uniform "${u.name}" must be ${c.engineUniforms[u.name]}`);
      }
    }
    if (res.render && c.target !== 'mesh') out.errors.push(`render flags (@transparent, @blending, @side, @depthWrite) only apply to mesh contracts; ${res.contract} is drawn by its effect`);
    if (c.vertex === 'forbidden' && src.vertex) out.errors.push(`contract ${res.contract} does not allow a custom vertex shader`);
    const provided = src.vertex ? Object.fromEntries(parseVaryings(src.vertex).map(v => [v.name, v.type])) : c.varyings;
    for (const v of res.varyings ?? []) if (provided[v.name] !== v.type) out.errors.push(`fragment shader needs varying ${v.type} ${v.name}, but ${src.vertex ? 'the .vert file' : `contract ${res.contract}`} does not provide it`);
    for (const [name, val] of Object.entries(res.defaults ?? {})) {
      const u = (res.uniforms ?? []).find(x => x.name === name);
      if (!u) out.errors.push(`@default ${name}: no such uniform`); else if ([].concat(val).length !== ARITY[u.type]) out.errors.push(`@default ${name}: ${u.type} needs ${ARITY[u.type]} value(s)`);
    }
    return out;
  },
  refsOf: () => [], checkRefs: () => [],
  summary: (res, out) => ({ contract: res.contract, files: res.files, uniforms: res.uniforms, ...(res.render ? { render: res.render } : {}), dependencies: allDeps(res, out.refs) })
};
