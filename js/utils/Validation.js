export const SCENE_SCHEMA = 'phatarian-web-lighting-scene';
export const SCHEMA_VERSION = '3.1.0';
export const APP_VERSION = '1.1.0';

const isPlain = v => v && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const isNums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);

/**
 * Deep-copies a value into JSON-safe data. Never stringifies runtime objects.
 * Problems are appended to `issues` ({path, problem, fatal}). `lenient` is used for free-form userData:
 * bad values are dropped with a warning instead of blocking the export.
 */
export function normalize(value, path, issues, lenient = false, stack = new Set()) {
  const t = typeof value;
  if (value === undefined || t === 'function' || t === 'symbol' || t === 'bigint') return undefined;
  if (value === null || t === 'boolean' || t === 'string') return value;
  if (t === 'number') {
    if (Number.isFinite(value)) return value;           // keeps legitimate 0
    issues.push({ path, problem: `non-finite number (${value})`, fatal: !lenient });
    return lenient ? undefined : null;
  }
  const arrayLike = Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView));
  if (arrayLike || isPlain(value)) {
    if (stack.has(value)) { issues.push({ path, problem: 'circular reference', fatal: !lenient }); return undefined; }
    stack.add(value);
    let out;
    if (arrayLike) out = Array.from(value, (v, i) => normalize(v, `${path}[${i}]`, issues, lenient, stack) ?? null);
    else {
      out = {};
      for (const k of Object.keys(value)) {            // Object.keys: keys such as "length" / "strength" are plain data here
        if (k === '__proto__') { issues.push({ path: `${path}.${k}`, problem: 'reserved key dropped', fatal: false }); continue; }
        const v = normalize(value[k], `${path}.${k}`, issues, lenient, stack);
        if (v !== undefined) out[k] = v;
      }
    }
    stack.delete(value);
    return out;
  }
  issues.push({ path, problem: `unsupported runtime object (${value?.constructor?.name ?? t})`, fatal: false });
  return undefined;
}

/** Structural validation of a scene document (current schema). Returns { errors, warnings }. */
export function validateDocument(doc) {
  const errors = [], warnings = [], err = m => errors.push(m);
  if (!doc || typeof doc !== 'object') return { errors: ['Document is not an object'], warnings };
  if (doc.schema !== SCENE_SCHEMA) err(`schema must be "${SCENE_SCHEMA}"`);
  if (typeof doc.schemaVersion !== 'string') err('schemaVersion is missing');
  for (const k of ['assets', 'materials', 'entities']) if (!Array.isArray(doc[k])) err(`"${k}" must be an array`);
  if (errors.length) return { errors, warnings };

  const assetIds = new Set();
  for (const a of doc.assets) {
    if (!a?.id || !a.kind) err('asset without id/kind');
    else if (assetIds.has(a.id)) err(`duplicate asset id ${a.id}`);
    else assetIds.add(a.id);
  }
  const ents = new Map();
  for (const e of doc.entities) {
    if (!e || typeof e.uuid !== 'string') { err('entity without uuid'); continue; }
    if (ents.has(e.uuid)) err(`duplicate entity uuid ${e.uuid}`);
    ents.set(e.uuid, e);
    if (typeof e.name !== 'string') err(`entity ${e.uuid}: name must be a string`);
    const t = e.transform;
    if (!t || !isNums(t.position, 3) || !isNums(t.rotation?.slice?.(0, 3), 3) || !isNums(t.scale, 3)) err(`entity "${e.name}": invalid transform`);
    if (e.asset && !assetIds.has(e.asset.assetId)) err(`entity "${e.name}": missing asset reference ${e.asset.assetId}`);
  }
  const mats = new Set();
  for (const m of doc.materials) {
    if (!m || typeof m.uuid !== 'string') { err('material without uuid'); continue; }
    if (mats.has(m.uuid)) err(`duplicate material uuid ${m.uuid}`);
    mats.add(m.uuid);
    for (const s of m.slots || []) if (!ents.has(s.entity)) err(`material ${m.uuid}: slot references unknown entity ${s.entity}`);
  }
  for (const e of ents.values()) {
    if (e.parent !== null && e.parent !== undefined && !ents.has(e.parent)) err(`entity "${e.name}": unknown parent ${e.parent}`);
    for (const c of e.children || []) if (!ents.has(c)) err(`entity "${e.name}": unknown child ${c}`);
    for (const m of e.materials || []) if (!mats.has(m)) err(`entity "${e.name}": unknown material ${m}`);
    let n = e, hops = 0;                                   // parent-chain cycle check
    while (n && n.parent && hops++ < ents.size + 1) n = ents.get(n.parent);
    if (hops > ents.size) err(`entity "${e.name}": hierarchy cycle`);
  }
  if (doc.environment?.assetId && !assetIds.has(doc.environment.assetId)) err(`environment: missing asset reference ${doc.environment.assetId}`);
  return { errors, warnings };
}
