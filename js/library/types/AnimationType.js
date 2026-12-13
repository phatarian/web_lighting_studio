import { str, num, int, vec, obj, validate } from '../schema.js';
import { envelope, check, allDeps, parseJSON, jsonFiles } from './common.js';
import { TRACK_BEHAVIORS, SIGNAL_TYPES, LOOP_MODES, AXES } from '../behaviors.js';

const nr = (min, max) => ({ type: 'numref', min, max });
const axisNode = { type: 'string', check: v => AXES.includes(v) || /^\$[A-Za-z_]\w*$/.test(v) ? null : 'must be "x", "y", "z" or a "$param" reference' };
const paramNode = obj({
  type: str({ enum: ['number', 'axis', 'enum'] }), label: str({ minLength: 1, maxLength: 24 }), default: { type: 'any' },
  min: num(-1e6, 1e6), max: num(-1e6, 1e6), step: num(1e-6, 1e6), options: { type: 'array', items: str({ maxLength: 24 }), minItems: 1, maxItems: 16 }
}, { required: ['type', 'label', 'default'] });
const signalNode = obj({ type: str({ enum: SIGNAL_TYPES }), rate: nr(-1e6, 1e6), frequency: nr(0, 1000), phase: nr(-1e6, 1e6), seed: int(0, 9999), clamp: vec(2, num(-1e6, 1e6)) }, { required: ['type'] });
const trackNode = obj({ behavior: str({ enum: TRACK_BEHAVIORS }), axis: axisNode, vector: vec(3, nr(-1e6, 1e6)), amount: nr(-1e6, 1e6), pivot: vec(3, nr(-1e6, 1e6)), signal: signalNode }, { required: ['behavior', 'signal'] });
export const timingNode = obj({ delay: num(0, 1e5), duration: num(0, 1e5), loop: str({ enum: LOOP_MODES }) });

/** Animation: JSON tracks (translate / rotate / scale / orbit) driven by a signal (linear, sin, absSin, noise) plus timing (delay, duration, loop, ping-pong). */
export const AnimationType = {
  type: 'animation', folder: 'animations', extensions: ['.json'], schemaVersions: [1],
  schema: envelope('animation', { params: { type: 'object', values: paramNode }, tracks: { type: 'array', items: trackNode, minItems: 1, maxItems: 16 }, timing: timingNode }),
  files: e => ({ main: e.file }), group: jsonFiles,
  parse: (t, ctx) => parseJSON(t.main, ctx.name),
  validate(res) {
    const out = check(res, this); if (out.errors.length) return out;
    const params = res.params ?? {}, names = new Set(Object.keys(params)), used = new Set();
    for (const [k, d] of Object.entries(params)) {
      if (d.type === 'number' && typeof d.default !== 'number') out.errors.push(`$.params.${k}.default: must be a number`);
      else if (d.type === 'number' && ((d.min !== undefined && d.default < d.min) || (d.max !== undefined && d.default > d.max))) out.errors.push(`$.params.${k}.default: outside min/max`);
      if (d.type === 'axis' && !AXES.includes(d.default)) out.errors.push(`$.params.${k}.default: must be x, y or z`);
      if (d.type === 'enum' && (!d.options || !d.options.includes(d.default))) out.errors.push(`$.params.${k}: enum needs "options" containing the default`);
    }
    (res.tracks ?? []).forEach((t, i) => {
      const at = `$.tracks[${i}]`;
      for (const v of [t.axis, t.amount, t.signal?.rate, t.signal?.frequency, t.signal?.phase, ...(t.vector ?? []), ...(t.pivot ?? [])]) if (typeof v === 'string' && /^-?\$/.test(v)) used.add(v.replace(/^-?\$/, ''));
      if ((t.behavior === 'rotate' || t.behavior === 'orbit') && !t.axis) out.errors.push(`${at}: "${t.behavior}" needs an "axis"`);
      if (t.behavior === 'translate' && !t.axis && !t.vector) out.errors.push(`${at}: "translate" needs an "axis" or a "vector"`);
      if (t.signal?.type === 'linear' && t.signal.rate === undefined) out.warnings.push(`${at}.signal: "linear" without "rate" never changes`);
      if (['sin', 'absSin', 'noise'].includes(t.signal?.type) && t.signal.frequency === undefined) out.errors.push(`${at}.signal: "${t.signal.type}" needs a "frequency"`);
    });
    for (const n of used) if (!names.has(n)) out.errors.push(`$: "$${n}" is used but "params.${n}" is not declared`);
    return out;
  },
  refsOf: () => [], checkRefs: () => [],
  summary: (res, out) => ({ dependencies: allDeps(res, out.refs) })
};
