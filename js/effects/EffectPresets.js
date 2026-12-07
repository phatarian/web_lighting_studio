/** Particle effect presets. Particles are simulated on the CPU in the effect's local space and drawn as soft point sprites. */
export const EFFECT_BASE = {
  maxParticles: 600, rate: 60, burst: 0, burstInterval: 0, lifetimeMin: 1, lifetimeMax: 2, speedMin: 1, speedMax: 2,
  spread: 25, direction: [0, 1, 0], shape: 'point', shapeSize: [0, 0, 0], gravity: 0, drag: 0, turbulence: 0, swirl: 0,
  sizeStart: .3, sizeEnd: .1, colorStart: '#ffaa33', colorEnd: '#ff3300', alphaStart: 1, alphaEnd: 0, blending: 'additive',
  floor: 'none', floorY: 0, bounce: 0, seed: 1, playing: true
};
const P = (label, group, position, o) => ({ label, group, position, params: { ...EFFECT_BASE, ...o } });
export const EFFECT_PRESETS = {
  fire: P('Fire', 'particle', [0, -.85, 0], { maxParticles: 500, rate: 140, lifetimeMin: .7, lifetimeMax: 1.4, speedMin: .6, speedMax: 1.4, spread: 18, shape: 'disc', shapeSize: [.25, 0, 0], gravity: 1.2, drag: .2, turbulence: .8, sizeStart: .35, sizeEnd: .05, colorStart: '#ffd060', colorEnd: '#ff2a00', alphaStart: .9 }),
  smoke: P('Smoke', 'particle', [0, -.85, 0], { maxParticles: 300, rate: 30, lifetimeMin: 3, lifetimeMax: 5, speedMin: .4, speedMax: .8, spread: 20, shape: 'disc', shapeSize: [.2, 0, 0], gravity: .3, turbulence: .5, sizeStart: .4, sizeEnd: 1.4, colorStart: '#8a8a8a', colorEnd: '#3a3a3a', alphaStart: .35, blending: 'normal' }),
  magic: P('Magic', 'particle', [0, 0, 0], { maxParticles: 400, rate: 90, lifetimeMin: 1.4, lifetimeMax: 2.4, speedMin: .3, speedMax: .8, spread: 60, shape: 'sphere', shapeSize: [.5, 0, 0], gravity: .2, swirl: 3, sizeStart: .12, sizeEnd: .02, colorStart: '#8ff7ff', colorEnd: '#a050ff' }),
  rain: P('Rain', 'particle', [0, 5, 0], { maxParticles: 1500, rate: 600, lifetimeMin: .8, lifetimeMax: 1.1, speedMin: 9, speedMax: 12, direction: [0, -1, 0], spread: 2, shape: 'box', shapeSize: [8, 0, 8], sizeStart: .05, sizeEnd: .05, colorStart: '#a8c8ff', colorEnd: '#a8c8ff', alphaStart: .7, alphaEnd: .7, floor: 'kill', floorY: -5.9 }),
  explosion: P('Explosion', 'physic', [0, -.9, 0], { maxParticles: 400, rate: 0, burst: 160, burstInterval: 3, lifetimeMin: .6, lifetimeMax: 1.6, speedMin: 3, speedMax: 9, spread: 180, shape: 'sphere', shapeSize: [.1, 0, 0], gravity: -4, drag: 1.2, turbulence: .6, sizeStart: .5, sizeEnd: .15, colorStart: '#fff0b0', colorEnd: '#ff4000', floor: 'bounce', floorY: 0, bounce: .3 }),
  impact: P('Impact', 'physic', [0, -.9, 0], { maxParticles: 200, rate: 0, burst: 60, burstInterval: 2, lifetimeMin: .4, lifetimeMax: .9, speedMin: 3, speedMax: 7, spread: 70, gravity: -14, sizeStart: .08, sizeEnd: .02, colorStart: '#fff2a0', colorEnd: '#ff8a00', floor: 'bounce', floorY: 0, bounce: .45 }),
  debris: P('Falling debris', 'physic', [0, 3, 0], { maxParticles: 300, rate: 22, lifetimeMin: 3, lifetimeMax: 4, speedMin: 0, speedMax: .3, direction: [0, -1, 0], spread: 20, shape: 'box', shapeSize: [3, 0, 3], gravity: -9.8, sizeStart: .14, sizeEnd: .14, colorStart: '#7b6a5a', colorEnd: '#4a4038', alphaStart: 1, alphaEnd: .7, blending: 'normal', floor: 'bounce', floorY: -3.9, bounce: .35 })
};
export const EFFECT_FIELDS = [   // [key, label, min, max, step]
  ['rate', 'Rate/s', 0, 2000, 5], ['maxParticles', 'Max', 10, 5000, 10], ['burst', 'Burst', 0, 2000, 5], ['burstInterval', 'Every s', 0, 60, .5],
  ['lifetimeMin', 'Life min', .05, 30, .1], ['lifetimeMax', 'Life max', .05, 30, .1], ['speedMin', 'Speed min', 0, 50, .1], ['speedMax', 'Speed max', 0, 50, .1],
  ['spread', 'Spread°', 0, 180, 1], ['gravity', 'Gravity', -50, 50, .1], ['drag', 'Drag', 0, 10, .1], ['turbulence', 'Turb.', 0, 10, .1],
  ['swirl', 'Swirl', -20, 20, .1], ['sizeStart', 'Size 0', .005, 5, .01], ['sizeEnd', 'Size 1', .005, 5, .01], ['alphaStart', 'Alpha 0', 0, 1, .05],
  ['alphaEnd', 'Alpha 1', 0, 1, .05], ['floorY', 'Floor Y', -100, 100, .1], ['bounce', 'Bounce', 0, 1, .05], ['seed', 'Seed', 0, 9999, 1]
];
