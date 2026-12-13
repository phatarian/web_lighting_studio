/**
 * Tiny declarative schema validator for library resources (JSON data only, no code).
 * Node kinds: string · number · integer · boolean · array · object · any · numref (number or "$param") · ref (resource id).
 * Unknown keys of an object are errors (typos must not pass silently) unless the node says additional:true | 'warn'.
 */
export const ID_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;
export const PARAM_REF_RE = /^-?\$[A-Za-z_]\w*$/;
export const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const kindOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;

export function validate(value, node, path = '$', out = { errors: [], warnings: [], refs: [], paramRefs: [] }) {
  const err = m => out.errors.push(`${path}: ${m}`);
  if (value === undefined) { err('is missing'); return out; }
  if (value === null && node.nullable) return out;
  switch (node.type) {
    case 'any': if (node.check) { const m = node.check(value); if (m) err(m); } return out;
    case 'string':
      if (typeof value !== 'string') { err(`must be a string (got ${kindOf(value)})`); break; }
      if (node.minLength !== undefined && value.length < node.minLength) err(`must have at least ${node.minLength} character(s)`);
      if (node.maxLength !== undefined && value.length > node.maxLength) err(`must have at most ${node.maxLength} characters`);
      if (node.pattern && !node.pattern.test(value)) err(node.patternHint || `does not match ${node.pattern}`);
      if (node.enum && !node.enum.includes(value)) err(`must be one of ${node.enum.join(', ')} (got "${value}")`);
      if (node.check) { const m = node.check(value); if (m) err(m); }
      break;
    case 'number': case 'integer': {
      if (typeof value !== 'number' || !Number.isFinite(value)) { err(`must be a finite number (got ${kindOf(value)})`); break; }
      if (node.type === 'integer' && !Number.isInteger(value)) err('must be an integer');
      if (node.min !== undefined && value < node.min) err(`must be >= ${node.min}`);
      if (node.max !== undefined && value > node.max) err(`must be <= ${node.max}`);
      break;
    }
    case 'numref':
      if (typeof value === 'string') { if (!PARAM_REF_RE.test(value)) err('must be a number or a "$param" reference'); else out.paramRefs.push({ path, name: value.replace(/^-?\$/, '') }); }
      else validate(value, { type: 'number', min: node.min, max: node.max }, path, out);
      break;
    case 'boolean': if (typeof value !== 'boolean') err(`must be true or false (got ${kindOf(value)})`); break;
    case 'ref':
      if (typeof value !== 'string' || !ID_RE.test(value)) { err('must be a resource id such as "namespace.type.name"'); break; }
      out.refs.push({ path, id: value, type: node.refType });
      break;
    case 'array': {
      if (!Array.isArray(value)) { err(`must be an array (got ${kindOf(value)})`); break; }
      if (node.length !== undefined && value.length !== node.length) err(`must have exactly ${node.length} items`);
      if (node.minItems !== undefined && value.length < node.minItems) err(`must have at least ${node.minItems} item(s)`);
      if (node.maxItems !== undefined && value.length > node.maxItems) err(`must have at most ${node.maxItems} items`);
      if (node.items) value.forEach((v, i) => validate(v, node.items, `${path}[${i}]`, out));
      break;
    }
    case 'object': {
      if (kindOf(value) !== 'object') { err(`must be an object (got ${kindOf(value)})`); break; }
      const props = node.props || {};
      for (const k of node.required || []) if (!(k in value)) err(`required property "${k}" is missing`);
      for (const k of Object.keys(value)) {
        if (k === '__proto__') { err('reserved key "__proto__"'); continue; }
        if (props[k]) validate(value[k], props[k], `${path}.${k}`, out);
        else if (node.values) validate(value[k], node.values, `${path}.${k}`, out);
        else if (node.additional === 'warn') out.warnings.push(`${path}.${k}: unknown property (ignored)`);
        else if (!node.additional) err(`unknown property "${k}"`);
      }
      if (node.check) { const m = node.check(value); if (m) err(m); }
      break;
    }
    default: err(`schema node type "${node.type}" is not supported`);
  }
  return out;
}
export const str = (o = {}) => ({ type: 'string', ...o });
export const num = (min, max, o = {}) => ({ type: 'number', min, max, ...o });
export const int = (min, max, o = {}) => ({ type: 'integer', min, max, ...o });
export const bool = () => ({ type: 'boolean' });
export const vec = (n, item = { type: 'number' }) => ({ type: 'array', items: item, length: n });
export const color = () => str({ pattern: COLOR_RE, patternHint: 'must be a #rrggbb color' });
export const obj = (props, o = {}) => ({ type: 'object', props, ...o });
