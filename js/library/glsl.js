/** GLSL helpers shared by the runtime and the build tool: header directives, uniform / varying discovery. */
const stripComments = src => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, '');
export const UNIFORM_TYPES = ['float', 'int', 'bool', 'vec2', 'vec3', 'vec4'];

export function parseUniforms(src) {
  const out = [], seen = new Set(), re = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?(float|int|bool|vec2|vec3|vec4)\s+(\w+)\s*;/g, code = stripComments(src);
  for (let m; (m = re.exec(code));) if (!seen.has(m[2])) { seen.add(m[2]); out.push({ type: m[1], name: m[2] }); }
  return out;
}
/** Every declared uniform, whatever its type (used to flag unsupported uniform types). */
export function allUniforms(src) {
  const out = [], re = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?([A-Za-z_]\w*)\s+(\w+)(?:\s*\[[^\]]*\])?\s*;/g, code = stripComments(src);
  for (let m; (m = re.exec(code));) out.push({ type: m[1], name: m[2] });
  return out;
}
export function parseVaryings(src) {
  const out = [], seen = new Set(), re = /varying\s+(?:(?:lowp|mediump|highp)\s+)?(float|vec2|vec3|vec4|mat3|mat4|int)\s+(\w+)\s*;/g, code = stripComments(src);
  for (let m; (m = re.exec(code));) if (!seen.has(m[2])) { seen.add(m[2]); out.push({ type: m[1], name: m[2] }); }
  return out;
}
export const hasMain = src => /\bvoid\s+main\s*\(/.test(stripComments(src));

/**
 * Header directives live in leading comment lines of the fragment file:
 *   // @id phatarian.shader.waves        // @version 1.0.0          // @schemaVersion 1
 *   // @label Waves                      // @contract surface@1     // @dependency other.id [range]
 *   // @default uColor 0.2 0.7 1.0       // @alias waves            // @order 10      // @description text
 * Returns { meta, defaults, errors }.
 */
export function parseHeader(src) {
  const meta = { dependencies: [], aliases: [] }, defaults = {}, errors = [];
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim(); if (line === '') continue;
    const m = /^(?:\/\/+|\/\*+|\*)\s*@(\w+)\s*(.*?)\s*(?:\*\/)?$/.exec(line);
    if (!m) { if (line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) continue; break; }   // first code line ends the header
    const [, key, val] = m;
    if (key === 'dependency') { const [id, ...r] = val.split(/\s+/); if (id) meta.dependencies.push(r.length ? { id, version: r.join(' ') } : id); else errors.push('@dependency needs a resource id'); }
    else if (key === 'alias') meta.aliases.push(val);
    else if (key === 'default') {
      const [name, ...nums] = val.split(/\s+/), vals = nums.map(Number);
      if (!name || !nums.length || vals.some(n => !Number.isFinite(n))) errors.push(`@default ${val}: expected "@default uName n [n n n]"`); else defaults[name] = vals.length === 1 ? vals[0] : vals;
    } else if (key === 'schemaVersion' || key === 'order') meta[key] = Number(val);
    else meta[key] = val;
  }
  return { meta, defaults, errors };
}
