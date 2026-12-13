// Unit tests for the Library architecture (no browser): semver, schema, sources, loader, resolver, build tool, animation engine.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { satisfies, compareVersions, isRange } from '../js/library/semver.js';
import { validate, str, num, obj } from '../js/library/schema.js';
import { safeRelPath, MemorySource } from '../js/library/sources.js';
import { LibraryManager } from '../js/library/LibraryManager.js';
import { hashTexts } from '../js/library/hash.js';
import { parseHeader } from '../js/library/glsl.js';
import { ShaderType } from '../js/library/types/ShaderType.js';
import { AnimationType } from '../js/library/types/AnimationType.js';
import { EffectType } from '../js/library/types/EffectType.js';
import { MaterialType } from '../js/library/types/MaterialType.js';
import { localTime, noise1, signalValue, evaluate, paramDefaults } from '../js/animation/AnimationEngine.js';
import * as THREE from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, total = 0;
const check = (name, cond, extra = '') => { total++; if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || extra === '' ? '' : `   [${extra}]`)); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// ---------------------------------------------------------------- semver
check('semver: exact / caret / tilde / range', satisfies('1.2.3', '1.2.3') && satisfies('1.9.0', '^1.2.0') && !satisfies('2.0.0', '^1.2.0') && satisfies('1.2.9', '~1.2.3') && !satisfies('1.3.0', '~1.2.3') && satisfies('1.5.0', '>=1.2.0 <2.0.0') && !satisfies('0.9.0', '>=1.0.0') && satisfies('0.2.5', '^0.2.1') && !satisfies('0.3.0', '^0.2.1'));
check('semver: compare and range syntax', compareVersions('1.2.0', '1.10.0') === -1 && isRange('>=1.2.0 <2') && !isRange('>= 1.2.0 foo') && !isRange('banana'));

// ---------------------------------------------------------------- schema + paths
const s = obj({ a: num(0, 10), b: str() }, { required: ['a'] });
check('schema: required, range and unknown key are errors', validate({}, s).errors.length === 1 && validate({ a: 11 }, s).errors.length === 1 && validate({ a: 1, typo: 1 }, s).errors.some(e => e.includes('unknown property')) && validate({ a: 1, b: 'x' }, s).errors.length === 0);
check('schema: numref accepts numbers and $param references', validate({ x: '$speed' }, obj({ x: { type: 'numref' } })).errors.length === 0 && validate({ x: 'speed' }, obj({ x: { type: 'numref' } })).errors.length === 1);
let bad = 0; for (const p of ['../x', '/etc/passwd', 'a/../b', 'a\\b', 'C:/x', 'a//b', './a', '']) { try { safeRelPath(p); bad++; } catch { /* rejected */ } }
check('paths: traversal, absolute, backslash, drive letters, empty segments are rejected', bad === 0);
check('paths: normal relative paths pass', safeRelPath('effect/fire.effect.json') === 'effect/fire.effect.json');

// ---------------------------------------------------------------- loader / resolver on an in-memory library
const J = o => JSON.stringify(o);
const env = (type, name, extra = {}) => ({ id: `t.${type}.${name}`, type, schemaVersion: 1, version: '1.0.0', label: name, ...extra });
const anim = (name, extra = {}) => env('animation', name, { params: {}, tracks: [{ behavior: 'rotate', axis: 'y', amount: 1, signal: { type: 'linear', rate: 10 } }], ...extra });
const entry = (r, file) => ({ id: r.id, type: r.type, schemaVersion: r.schemaVersion, version: r.version, label: r.label, file });
const mk = (resources, { pack, extra = {} } = {}) => {
  const files = { 'pack.json': J(pack ?? { schemaVersion: 1, id: 't.pack', author: 'x', version: '1.0.0', requires: { app: '>=1.0.0', schema: '^1.0.0' }, resources: [] }), ...extra };
  const by = { effect: [], animation: [], material: [], shader: [] };
  for (const [r, file, text] of resources) { files[`${r.type === 'animation' ? 'animations' : r.type}/${file}`] = text ?? J(r); by[r.type].push(entry(r, file)); }
  for (const t of Object.keys(by)) files[`${t === 'animation' ? 'animations' : t}/manifest.json`] = J({ schemaVersion: 1, type: t, resources: by[t] });
  return new MemorySource(files);
};
const load = async (src, appVersion = '1.2.0') => { const lib = new LibraryManager({ source: src, appVersion }); await lib.load(); return lib; };

{
  const a = anim('ok'), b = anim('bad', { tracks: [] }), c = env('effect', 'fx', { behavior: 'particles', animations: [a.id] });
  const lib = await load(mk([[a, 'ok.json'], [b, 'bad.json'], [c, 'fx.json']]));
  check('loader: valid resources register, an invalid one is skipped and reported (nothing else breaks)', lib.get(a.id) && lib.get(c.id) && !lib.get(b.id) && lib.errors.some(e => e.id === b.id), JSON.stringify(lib.errors));
  check('loader: effect -> animation reference resolves by id', lib.list('effect').length === 1 && lib.find('effect', c.id).animations[0] === a.id);
}
{
  const fx = env('effect', 'needs-missing', { behavior: 'particles', animations: ['t.animation.ghost'] });
  const fx2 = env('effect', 'needs-fx', { behavior: 'particles', dependencies: [fx.id] });
  const lib = await load(mk([[fx, 'a.json'], [fx2, 'b.json']]));
  check('resolver: missing dependency makes the resource unavailable, and so its dependents', !lib.get(fx.id) && !lib.get(fx2.id) && lib.errors.some(e => /missing dependency t\.animation\.ghost/.test(e.message)) && lib.errors.some(e => /unavailable/.test(e.message)), JSON.stringify(lib.errors));
}
{
  const a = anim('a', { dependencies: ['t.animation.b'] }), b = anim('b', { dependencies: ['t.animation.a'] }), ok = anim('fine');
  const lib = await load(mk([[a, 'a.json'], [b, 'b.json'], [ok, 'ok.json']]));
  check('resolver: dependency cycles are detected and isolated', !lib.get(a.id) && !lib.get(b.id) && lib.get(ok.id) && lib.errors.some(e => /cycle/.test(e.message)));
}
{
  const a = anim('old', { version: '1.0.0' }), c = anim('wants-new', { dependencies: [{ id: 't.animation.old', version: '^2.0.0' }] });
  const t = env('effect', 'wrong-type', { behavior: 'particles', shader: 't.animation.old' });
  const lib = await load(mk([[a, 'a.json'], [c, 'c.json'], [t, 't.json']]));
  check('resolver: version ranges and reference types are enforced', lib.get(a.id) && !lib.get(c.id) && !lib.get(t.id) && lib.errors.some(e => /does not satisfy/.test(e.message)) && lib.errors.some(e => /is an animation, expected a shader/.test(e.message)), JSON.stringify(lib.errors));
}
{
  const a = anim('dup'), a2 = anim('dup', { label: 'second' });
  const lib = await load(mk([[a, 'one.json'], [a2, 'two.json']]));
  check('loader: duplicate ids are rejected (first one wins)', lib.find('animation', a.id)?.label === 'dup' && lib.errors.some(e => /duplicate/.test(e.message)));
}
{
  const a = anim('future', { schemaVersion: 9 }), b = anim('needs-new-app', { requires: { app: '>=9.0.0' } });
  const lib = await load(mk([[a, 'a.json'], [b, 'b.json']]));
  check('versioning: unsupported schemaVersion and too-new app requirement are refused', !lib.get(a.id) && !lib.get(b.id) && lib.errors.length === 2, JSON.stringify(lib.errors));
}
{
  const lib = await load(mk([[anim('x'), 'x.json']], { pack: { schemaVersion: 1, id: 't.pack', author: 'x', version: '1.0.0', requires: { app: '>=5.0.0' }, resources: [] } }));
  check('pack.json: an incompatible package (required app version) is not loaded at all', lib.list('animation').length === 0 && lib.errors.some(e => e.id === 'pack.json'));
}
{
  const a = anim('x'), files = mk([[a, 'x.json']]).files; files.set('animations/manifest.json', J({ schemaVersion: 1, type: 'animation', resources: [{ ...entry(a, '../../secret.json') }, { ...entry(anim('js'), 'evil.js') }] }));
  const lib = await load(new MemorySource(files));
  check('security: manifest entries with path traversal or a .js file are never loaded', lib.list('animation').length === 0 && lib.errors.length === 2, JSON.stringify(lib.errors));
}
{
  const a = anim('x'), src = mk([[a, 'x.json']]); const m = JSON.parse(src.files.get('animations/manifest.json')); m.resources[0].hash = 'deadbeef'; src.files.set('animations/manifest.json', J(m));
  const lib = await load(src);
  check('manifest staleness: a hash mismatch is reported as a warning, the resource still loads', lib.get(a.id) && lib.warnings.some(w => /changed since the manifest/.test(w.message)), JSON.stringify(lib.warnings));
}
{
  const lib = await load(new MemorySource({}));
  check('loader: a completely missing library never throws', lib.loaded && lib.list('effect').length === 0);
}

// ---------------------------------------------------------------- shader contract validation
const frag = (extra, body = 'void main(){ gl_FragColor = vec4(1.0); }') => `// @id t.shader.s\n// @version 1.0.0\n// @label S\n// @contract ${extra.contract ?? 'surface@1'}\n${extra.head ?? ''}\n${extra.decl ?? ''}\n${body}\n`;
const shader = (fragment, vertex) => { const r = ShaderType.parse({ fragment, ...(vertex ? { vertex } : {}) }, { name: 'x', files: { fragment: 's.frag', ...(vertex ? { vertex: 's.vert' } : {}) } }); return [r, ShaderType.validate(r)]; };
check('shader: header directives are parsed (id, version, defaults, dependencies)', (() => { const h = parseHeader('// @id a.b.c\n// @version 1.0.0\n// @default uColor 1 0 0\n// @dependency x.y.z ^1.0.0\nvoid main(){}'); return h.meta.id === 'a.b.c' && h.defaults.uColor.length === 3 && h.meta.dependencies[0].version === '^1.0.0'; })());
check('shader: valid surface shader passes', shader(frag({ decl: 'uniform float uTime; varying vec2 vUv;' }))[1].errors.length === 0, shader(frag({ decl: 'uniform float uTime; varying vec2 vUv;' }))[1].errors.join(';'));
check('shader: varying outside the contract is an error', shader(frag({ decl: 'varying vec3 vTangent;' }))[1].errors.some(e => /vTangent/.test(e)));
check('shader: a custom vertex shader can provide extra varyings', shader(frag({ decl: 'varying vec3 vTangent;' }), 'varying vec3 vTangent; void main(){ vTangent = normal; gl_Position = vec4(position,1.0); }')[1].errors.length === 0);
check('shader: reserved uniform names, unsupported types and #version are errors', shader(frag({ decl: 'uniform float uScale;' }))[1].errors.some(e => /reserved/.test(e)) && shader(frag({ decl: 'uniform sampler2D tex;' }))[1].errors.some(e => /unsupported type/.test(e)) && shader(frag({ head: '#version 300 es' }))[1].errors.some(e => /#version/.test(e)));
check('shader: unknown contract and missing main are errors', shader(frag({ contract: 'nope@9' }))[1].errors.some(e => /unknown contract/.test(e)) && shader(frag({}, 'float x;'))[1].errors.some(e => /void main/.test(e)));
check('shader: particle-sprite contract forbids a custom vertex shader and render flags', shader(frag({ contract: 'particle-sprite@1', decl: 'varying vec4 vColor;' }), 'void main(){}')[1].errors.some(e => /does not allow a custom vertex/.test(e)) && shader(frag({ contract: 'particle-sprite@1', head: '// @transparent true', decl: 'varying vec4 vColor;' }))[1].errors.some(e => /render flags/.test(e)));

// ---------------------------------------------------------------- type plugins
check('animation: undeclared $param and missing axis are errors', AnimationType.validate(anim('p', { tracks: [{ behavior: 'rotate', axis: 'y', amount: '$ghost', signal: { type: 'linear', rate: 1 } }] })).errors.some(e => /ghost/.test(e)) && AnimationType.validate(anim('p', { tracks: [{ behavior: 'rotate', signal: { type: 'linear', rate: 1 } }] })).errors.some(e => /axis/.test(e)));
check('effect: unknown behavior, mesh without shader/material, typo in params are errors', EffectType.validate(env('effect', 'x', { behavior: 'teleport' })).errors.some(e => /unknown behavior/.test(e)) && EffectType.validate(env('effect', 'x', { behavior: 'mesh' })).errors.some(e => /exactly one/.test(e)) && EffectType.validate(env('effect', 'x', { behavior: 'particles', params: { gravty: 1 } })).errors.some(e => /gravty/.test(e)));
check('material: shader reference excludes params; clearcoat needs physical', MaterialType.validate(env('material', 'x', { shader: 't.shader.s', params: {} })).errors.length === 1 && MaterialType.validate(env('material', 'x', { params: { clearcoat: .5 } })).errors.length === 1 && MaterialType.validate(env('material', 'x', { model: 'physical', params: { clearcoat: .5 } })).errors.length === 0);

// ---------------------------------------------------------------- animation engine
check('engine: delay holds the first pose, once clamps, ping-pong returns, repeat wraps', localTime(.5, { delay: 1 }) === 0 && localTime(5, { duration: 2, loop: 'once' }) === 2 && near(localTime(3, { duration: 2, loop: 'pingpong' }), 1) && near(localTime(5, { duration: 2, loop: 'repeat' }), 1) && localTime(7, {}) === 7);
check('engine: noise is deterministic, smooth and bounded', noise1(3.3, 1) === noise1(3.3, 1) && noise1(3.3, 1) !== noise1(3.3, 2) && Array.from({ length: 200 }, (_, i) => noise1(i * .37, 5)).every(v => v >= -1 && v <= 1) && Math.abs(noise1(1.001, 0) - noise1(1, 0)) < .01);
check('engine: signals (linear, sin, absSin, constant, clamp)', near(signalValue({ type: 'linear', rate: 90 }, {}, 2), 180) && near(signalValue({ type: 'sin', frequency: 1 }, {}, .25), 1) && near(signalValue({ type: 'absSin', frequency: 1 }, {}, 1.5), 1) && signalValue({ type: 'constant' }, {}, 5) === 1 && signalValue({ type: 'linear', rate: 10, clamp: [0, 1] }, {}, 5) === 1);
const lib = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/animations/spin.animation.json'), 'utf8'));
{
  const o = new THREE.Object3D(); evaluate(o, lib, { params: { speed: 90 } }, 1);
  const e = new THREE.Euler().setFromQuaternion(o.quaternion);
  check('engine: the Spin resource rotates 90 deg after 1 s at 90 deg/s', near(e.y, Math.PI / 2, 1e-4) && Object.keys(paramDefaults(lib)).join() === 'axis,speed,phase');
}
{
  const grow = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/animations/grow-in.animation.json'), 'utf8')), o = new THREE.Object3D();
  evaluate(o, grow, { params: {} }, 0); const s0 = o.scale.x; o.scale.set(1, 1, 1); evaluate(o, grow, { params: {} }, 10); const s1 = o.scale.x;
  check('engine: Grow-in starts (almost) at zero during its delay and ends at full size', s0 < .01 && near(s1, 1), `${s0} ${s1}`);
  const o2 = new THREE.Object3D(); evaluate(o2, JSON.parse(fs.readFileSync(path.join(ROOT, 'library/animations/slide.animation.json'), 'utf8')), { params: {} }, 3);
  check('engine: Slide ping-pong (duration 2 s, 1 unit/s) is at x = 1 after 3 s', near(o2.position.x, 1), String(o2.position.x));
}

{
  const drift = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/animations/drift.animation.json'), 'utf8')), o = new THREE.Object3D(); evaluate(o, drift, { params: {} }, 1.7);
  const p = o.position.toArray(), lim = 0.15 + 1e-9;
  check('engine: literal axes work (Drift moves X, Y and Z independently, each within its amplitude)', p.every(v => v !== 0 && Math.abs(v) <= lim) && new Set(p.map(v => v.toFixed(6))).size === 3, JSON.stringify(p));
  const bounce = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/animations/bounce.animation.json'), 'utf8')), b = new THREE.Object3D(); evaluate(b, bounce, { params: {} }, 0.625);
  check('engine: Bounce (abs-sin) lifts only Y', b.position.x === 0 && b.position.z === 0 && b.position.y > 0.3);
  const t = { behavior: 'translate', axis: 'x', amount: 2, signal: { type: 'constant' } }, q = new THREE.Object3D(); evaluate(q, { params: {}, tracks: [t] }, {}, 0);
  check('engine: constant signal = fixed offset along a literal axis (Translation / Offset)', q.position.x === 2 && q.position.y === 0);
}

// ---------------------------------------------------------------- build tool (run on a scratch copy so the repo is never touched)
const run = (dir, ...args) => spawnSync('node', [path.join(dir, 'tools/library.mjs'), ...args], { encoding: 'utf8' });
check('tool: the shipped library validates and its manifests are current (npm run library:check)', run(ROOT, '--check').status === 0, run(ROOT, '--check').stderr);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-')), copy = () => { for (const d of ['js', 'tools', 'library']) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true }); for (const f of ['package.json', 'index.html']) fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f)); fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tmp, 'node_modules')); };
copy();
const add = path.join(tmp, 'library/animations/zoom.animation.json');
fs.writeFileSync(add, J(anim('zoom', { id: 'phatarian.animation.zoom', tracks: [{ behavior: 'scale', amount: .2, signal: { type: 'sin', frequency: 1 } }] })));
const stale = run(tmp, '--check'); check('tool: --check fails when a resource was added but the manifest was not regenerated', stale.status === 1 && /out of date/.test(stale.stderr) && /animations\/manifest\.json/.test(stale.stderr), stale.stderr);
const gen = run(tmp); const man = JSON.parse(fs.readFileSync(path.join(tmp, 'library/animations/manifest.json'), 'utf8'));
check('tool: npm run library adds the resource to the manifest (with hash and dependencies)', gen.status === 0 && man.resources.some(r => r.id === 'phatarian.animation.zoom' && r.hash?.length === 64 && Array.isArray(r.dependencies)), gen.stderr);
check('tool: --check passes again after regenerating, and pack.json lists the new id', run(tmp, '--check').status === 0 && JSON.parse(fs.readFileSync(path.join(tmp, 'library/pack.json'), 'utf8')).resources.includes('phatarian.animation.zoom'));
fs.appendFileSync(path.join(tmp, 'library/effect/fire.effect.json'), ' ');
check('tool: editing a resource without regenerating is detected through its hash', run(tmp, '--check').status === 1);
run(tmp);
fs.writeFileSync(path.join(tmp, 'library/animations/broken.animation.json'), J(anim('broken', { id: 'phatarian.animation.broken', tracks: [{ behavior: 'rotate', signal: { type: 'sin' } }] })));
const inval = run(tmp, '--check'); check('tool: an invalid resource fails the build with a precise message', inval.status === 1 && /broken\.animation\.json/.test(inval.stderr) && /axis/.test(inval.stderr), inval.stderr);
fs.rmSync(path.join(tmp, 'library/animations/broken.animation.json'));
fs.writeFileSync(path.join(tmp, 'library/effect/x.effect.json'), J(env('effect', 'x', { id: 'phatarian.effect.x', behavior: 'particles', animations: ['phatarian.animation.nope'] })));
const dep = run(tmp, '--check'); check('tool: a missing dependency fails the build', dep.status === 1 && /missing dependency phatarian\.animation\.nope/.test(dep.stderr), dep.stderr);
fs.rmSync(path.join(tmp, 'library/effect/x.effect.json'));
fs.writeFileSync(path.join(tmp, 'library/effect/evil.js'), 'alert(1)');
const js = run(tmp, '--check'); check('tool: a .js file inside the library is rejected (resources are data only)', js.status === 1 && /evil\.js/.test(js.stderr) && /never loaded/.test(js.stderr), js.stderr);
fs.rmSync(path.join(tmp, 'library/effect/evil.js'));
const pkg = JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8')); pkg.devDependencies.three = '^0.171.0'; fs.writeFileSync(path.join(tmp, 'package.json'), J(pkg));
const pin = run(tmp, '--check'); check('tool: three.js must stay pinned to the version the shader contracts were verified against', pin.status === 1 && /pinned/.test(pin.stderr), pin.stderr);
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });

check('hashing: line endings are normalised', await hashTexts(['a\r\nb']) === await hashTexts(['a\nb']));
console.log(`\n${total - fails}/${total} passed`); process.exit(fails ? 1 : 0);
