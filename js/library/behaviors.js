/**
 * Declarative description of every behavior the ENGINE can run. This file is pure data (no three.js): the build tool and the
 * runtime validate resources against it, and the engine handlers (js/effects/behaviors, js/animation) implement exactly these names.
 * A brand-new behavior needs an entry here AND a handler in the engine; resources that use known behaviors need no code change.
 */
import { str, num, int, bool, vec, color, obj } from './schema.js';

// ------------------------------------------------------------------ effects: "particles" (particle + physics effects)
export const PARTICLE_DEFAULTS = {
  maxParticles: 600, rate: 60, burst: 0, burstInterval: 0, lifetimeMin: 1, lifetimeMax: 2, speedMin: 1, speedMax: 2,
  spread: 25, direction: [0, 1, 0], shape: 'point', shapeSize: [0, 0, 0], gravity: 0, drag: 0, turbulence: 0, swirl: 0,
  sizeStart: .3, sizeEnd: .1, colorStart: '#ffaa33', colorEnd: '#ff3300', alphaStart: 1, alphaEnd: 0, blending: 'additive',
  floor: 'none', floorY: 0, bounce: 0, seed: 1, playing: true
};
export const PARTICLE_FIELDS = [   // [key, label, min, max, step]  (inspector inputs + schema limits)
  ['rate', 'Rate/s', 0, 2000, 5], ['maxParticles', 'Max', 10, 5000, 10], ['burst', 'Burst', 0, 2000, 5], ['burstInterval', 'Every s', 0, 60, .5],
  ['lifetimeMin', 'Life min', .05, 30, .1], ['lifetimeMax', 'Life max', .05, 30, .1], ['speedMin', 'Speed min', 0, 50, .1], ['speedMax', 'Speed max', 0, 50, .1],
  ['spread', 'Spread°', 0, 180, 1], ['gravity', 'Gravity', -50, 50, .1], ['drag', 'Drag', 0, 10, .1], ['turbulence', 'Turb.', 0, 10, .1],
  ['swirl', 'Swirl', -20, 20, .1], ['sizeStart', 'Size 0', .005, 5, .01], ['sizeEnd', 'Size 1', .005, 5, .01], ['alphaStart', 'Alpha 0', 0, 1, .05],
  ['alphaEnd', 'Alpha 1', 0, 1, .05], ['floorY', 'Floor Y', -100, 100, .1], ['bounce', 'Bounce', 0, 1, .05], ['seed', 'Seed', 0, 9999, 1]
];
export const PARTICLE_ENUMS = { shape: ['point', 'sphere', 'disc', 'box'], blending: ['additive', 'normal'], floor: ['none', 'kill', 'bounce'] };
const particleParams = () => obj({
  ...Object.fromEntries(PARTICLE_FIELDS.map(([k, , min, max]) => [k, num(min, max)])),
  direction: vec(3, num(-1000, 1000)), shapeSize: vec(3, num(0, 1000)), colorStart: color(), colorEnd: color(),
  shape: str({ enum: PARTICLE_ENUMS.shape }), blending: str({ enum: PARTICLE_ENUMS.blending }), floor: str({ enum: PARTICLE_ENUMS.floor }), playing: bool()
});

// ------------------------------------------------------------------ effects: "mesh" (shader / material driven surfaces)
export const MESH_SHAPES = ['sphere', 'plane', 'ring', 'torus', 'cylinder'];
export const MESH_DEFAULTS = { shape: 'sphere', size: 1, segments: 48, doubleSided: true, uniforms: {} };
export const MESH_FIELDS = [['size', 'Size', .05, 50, .05], ['segments', 'Segments', 3, 160, 1]];
const meshParams = () => obj({ shape: str({ enum: MESH_SHAPES }), size: num(.05, 50), segments: int(3, 160), doubleSided: bool(), uniforms: { type: 'object', values: { type: 'any' } } });

/** kind -> { params schema builder, defaults, refs allowed in the effect resource ("shader" | "material") }. */
export const EFFECT_BEHAVIORS = {
  particles: { title: 'Particle / physics effect', defaults: PARTICLE_DEFAULTS, params: particleParams, shaderContract: 'particle-sprite@1', allowMaterial: false },
  mesh: { title: 'Mesh effect (shader or material driven)', defaults: MESH_DEFAULTS, params: meshParams, shaderContract: 'surface@1', allowMaterial: true }
  // reserved, no handler yet: 'postprocess' (full-screen passes), 'ribbon', 'decal'
};

// ------------------------------------------------------------------ animations
export const TRACK_BEHAVIORS = ['translate', 'rotate', 'scale', 'orbit'];      // what a track does with its signal
export const SIGNAL_TYPES = ['constant', 'linear', 'sin', 'absSin', 'noise'];  // how the signal evolves in time
export const LOOP_MODES = ['repeat', 'pingpong', 'once'];
export const AXES = ['x', 'y', 'z'];
