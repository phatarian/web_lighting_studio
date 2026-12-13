import { validate, str, num, int, obj, ID_RE } from '../schema.js';
import { isVersion, isRange } from '../semver.js';

export const RESOURCE_TYPES = ['effect', 'animation', 'material', 'shader'];
/** Properties every resource has, whatever its type. Type plugins add their own on top. */
export function envelope(type, extra = {}) {
  const depItem = v => typeof v === 'string' ? (ID_RE.test(v) ? null : `"${v}" is not a resource id`)
    : v && typeof v === 'object' && ID_RE.test(v.id ?? '') && (v.version === undefined || isRange(v.version)) && Object.keys(v).every(k => k === 'id' || k === 'version') ? null : 'must be an id or { "id", "version" }';
  return obj({
    id: str({ pattern: ID_RE, patternHint: 'id must be namespaced lowercase, e.g. "mystudio.effect.sparks"', maxLength: 96 }),
    type: str({ enum: [type] }), schemaVersion: int(1, 999), version: str({ check: v => isVersion(v) ? null : 'must be a version such as "1.0.0"' }),
    label: str({ minLength: 1, maxLength: 64 }), description: str({ maxLength: 400 }), order: num(-9999, 9999),
    aliases: { type: 'array', items: str({ pattern: /^[a-z][a-z0-9-]*$/ }), maxItems: 8 }, tags: { type: 'array', items: str({ maxLength: 32 }), maxItems: 12 },
    dependencies: { type: 'array', maxItems: 64, items: { type: 'any', check: depItem } },
    requires: obj({ app: str({ check: v => isRange(v) ? null : 'must be a version range such as ">=1.2.0"' }) }),
    ...extra
  }, { required: ['id', 'type', 'schemaVersion', 'version', 'label'] });
}
/** Runs the plugin schema on a parsed resource. Returns { errors, warnings, refs, paramRefs }. */
export function check(res, plugin) {
  const out = validate(res, plugin.schema);
  if (res && typeof res === 'object') {
    if (res.type !== plugin.type) out.errors.push(`$.type: expected "${plugin.type}" in folder "${plugin.folder}" (got "${res.type}")`);
    if (Number.isInteger(res.schemaVersion) && !plugin.schemaVersions.includes(res.schemaVersion)) out.errors.push(`$.schemaVersion: ${res.schemaVersion} is not supported for ${plugin.type} (supported: ${plugin.schemaVersions.join(', ')})`);
  }
  return out;
}
export const depIds = res => (res.dependencies ?? []).map(d => typeof d === 'string' ? d : d.id);
/** Declared dependencies plus every reference found in the resource, as [{ id, version? }] (what the manifest stores). */
export function allDeps(res, refs = []) {
  const m = new Map();
  for (const d of res.dependencies ?? []) m.set(typeof d === 'string' ? d : d.id, typeof d === 'string' ? {} : { version: d.version });
  for (const r of refs) if (!m.has(r.id)) m.set(r.id, {});
  return [...m].map(([id, v]) => v.version ? { id, version: v.version } : id).sort((a, b) => (a.id ?? a).localeCompare(b.id ?? b));
}
export function parseJSON(text, name) {
  try { return JSON.parse(text); } catch (e) { throw new Error(`${name}: not valid JSON (${e.message})`); }
}
export const jsonFiles = names => names.filter(n => /\.json$/i.test(n)).map(n => ({ key: n, files: { main: n } }));
