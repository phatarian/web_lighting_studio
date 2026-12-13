import * as THREE from 'three';

/**
 * Animation Engine: interprets the JSON behaviors of an animation resource (see js/library/behaviors.js) for one object and one time.
 *   timing   -> local time (delay, duration, loop | pingpong | once)
 *   signal   -> a number over time (constant, linear, sin, absSin, noise)
 *   track    -> what that number does (translate / offset, rotate, scale, orbit)
 * Everything is additive on top of the object's current transform; the caller restores it after drawing.
 */
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const rad = THREE.MathUtils.degToRad, TAU = Math.PI * 2;
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _p = new THREE.Vector3();

export const paramDefaults = def => Object.fromEntries(Object.entries(def.params ?? {}).map(([k, d]) => [k, d.default]));
/** Resolves a literal or a "$name" / "-$name" reference against the layer's params. */
export function resolve(v, params) {
  if (typeof v !== 'string' || !/^-?\$/.test(v)) return v;                       // literals ("x", 3) pass through
  const neg = v.startsWith('-'), x = params[v.replace(/^-?\$/, '')];
  return neg && typeof x === 'number' ? -x : x;
}
const num = (v, params, d = 0) => { const x = resolve(v, params); return Number.isFinite(x) ? x : d; };

/** Local animation time: delay holds the starting pose; duration + loop decide what happens after it (0 = endless). */
export function localTime(t, timing = {}) {
  const tl = t - (timing.delay ?? 0); if (tl <= 0) return 0;
  const d = timing.duration ?? 0; if (!(d > 0)) return tl;
  const loop = timing.loop ?? 'repeat';
  if (loop === 'once') return Math.min(tl, d);
  if (loop === 'pingpong') { const c = tl % (2 * d); return c <= d ? c : 2 * d - c; }
  return tl % d;
}
const hash = (i, seed) => { let h = Math.imul(i | 0, 374761393) + Math.imul((seed | 0) + 1, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
/** Smooth 1-D value noise in [-1, 1]. */
export function noise1(x, seed = 0) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i, seed) * (1 - u) + hash(i + 1, seed) * u) * 2 - 1; }

export function signalValue(sig, params, tl) {
  const phase = num(sig.phase, params), f = num(sig.frequency, params);
  let s;
  switch (sig.type) {
    case 'linear': s = num(sig.rate, params) * tl + phase; break;
    case 'sin': s = Math.sin(TAU * f * tl + rad(phase)); break;
    case 'absSin': s = Math.abs(Math.sin(Math.PI * f * tl + rad(phase))); break;
    case 'noise': s = noise1(f * tl + phase / 360, sig.seed ?? 0); break;
    default: s = 1;                                                     // constant: a fixed offset
  }
  return sig.clamp ? Math.min(sig.clamp[1], Math.max(sig.clamp[0], s)) : s;
}
const axisOf = (tr, params) => AXES[resolve(tr.axis, params)] ?? AXES.y;
const vecOf = (arr, params, out) => out.set(num(arr[0], params), num(arr[1], params), num(arr[2], params));

export function applyTrack(o, tr, params, tl) {
  const s = signalValue(tr.signal, params, tl), a = num(tr.amount, params, 1) * s;
  switch (tr.behavior) {
    case 'translate': (tr.vector ? vecOf(tr.vector, params, _v) : _v.copy(axisOf(tr, params))); o.position.addScaledVector(_v, a); break;
    case 'rotate': o.quaternion.multiply(_q.setFromAxisAngle(axisOf(tr, params), rad(a))); break;
    case 'scale':
      if (tr.vector) { vecOf(tr.vector, params, _v); o.scale.set(o.scale.x * Math.max(1e-4, 1 + _v.x * a), o.scale.y * Math.max(1e-4, 1 + _v.y * a), o.scale.z * Math.max(1e-4, 1 + _v.z * a)); }
      else o.scale.multiplyScalar(Math.max(1e-4, 1 + a));
      break;
    case 'orbit': { vecOf(tr.pivot ?? [0, 0, 0], params, _p); o.position.sub(_p).applyAxisAngle(axisOf(tr, params), rad(a)).add(_p); break; }
  }
}
/** Applies every track of `def` to `o` for the layer's params / timing at time t. */
export function evaluate(o, def, layer, t) {
  const params = { ...paramDefaults(def), ...(layer.params ?? {}) }, timing = { ...(def.timing ?? {}), ...(layer.timing ?? {}) }, tl = localTime(t, timing);
  for (const tr of def.tracks) applyTrack(o, tr, params, tl);
}
