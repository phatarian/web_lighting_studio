import * as THREE from 'three';

const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const VERT = 'attribute float aSize; attribute vec4 aColor; uniform float uScale; varying vec4 vColor; void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.001, -mv.z); gl_Position = projectionMatrix * mv; }';
const FRAG = 'varying vec4 vColor; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vColor.rgb, vColor.a * a); }';
const Z = new THREE.Vector3(0, 0, 1), c0 = new THREE.Color(), c1 = new THREE.Color();

/** CPU particle simulation (seeded, deterministic) drawn as one THREE.Points. */
export class ParticleSystem {
  /** `fragmentShader` (optional) is a library shader following the particle-sprite@1 contract: varying vec4 vColor, gl_PointCoord, uniform float uTime. */
  constructor(params, { fragmentShader } = {}) {
    this.points = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: fragmentShader || FRAG, uniforms: { uScale: { value: 400 }, uTime: { value: 0 } }, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false; this.points.raycast = () => {}; this.points.name = 'particles';
    this.p = null; this.setParams(params);
  }
  setParams(params) {
    const prev = this.p; this.p = { ...params };
    this.points.material.blending = this.p.blending === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (!prev || prev.maxParticles !== this.p.maxParticles) this.#alloc();
    if (!prev || prev.seed !== this.p.seed) this.reset();
  }
  #alloc() {
    const N = Math.max(1, Math.floor(this.p.maxParticles)), g = this.points.geometry;
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.maxLife = new Float32Array(N);
    this.col = new Float32Array(N * 4); this.size = new Float32Array(N);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.cursor = 0; this.reset();
  }
  reset() { this.life.fill(0); this.size.fill(0); this.acc = 0; this.burstTimer = 0; this.rng = mulberry(this.p.seed | 0); this.#touch(); }
  #touch() { const g = this.points.geometry; g.attributes.position.needsUpdate = g.attributes.aColor.needsUpdate = g.attributes.aSize.needsUpdate = true; }
  get alive() { let n = 0; for (let i = 0; i < this.life.length; i++) if (this.life[i] > 0) n++; return n; }
  burstNow(n) { this.#spawn(n ?? this.p.burst); }
  #spawn(n) {
    const p = this.p, N = this.life.length, r = this.rng, d = new THREE.Vector3(...p.direction).normalize(), q = new THREE.Quaternion().setFromUnitVectors(Z, d), v = new THREE.Vector3();
    const cone = Math.cos(THREE.MathUtils.degToRad(Math.min(180, p.spread)));
    for (let k = 0; k < n; k++) {
      let i = -1;
      for (let s = 0; s < N; s++) { const j = (this.cursor + s) % N; if (this.life[j] <= 0) { i = j; this.cursor = (j + 1) % N; break; } }
      if (i < 0) return;
      let x = 0, y = 0, z = 0; const sz = p.shapeSize;
      if (p.shape === 'sphere') { do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1); x *= sz[0]; y *= sz[0]; z *= sz[0]; }
      else if (p.shape === 'disc') { const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * sz[0]; x = Math.cos(a) * rad; z = Math.sin(a) * rad; }
      else if (p.shape === 'box') { x = (r() - .5) * sz[0]; y = (r() - .5) * sz[1]; z = (r() - .5) * sz[2]; }
      const cosT = 1 - r() * (1 - cone), sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT)), phi = r() * Math.PI * 2;
      v.set(sinT * Math.cos(phi), sinT * Math.sin(phi), cosT).applyQuaternion(q);
      const sp = p.speedMin + r() * (p.speedMax - p.speedMin);
      this.pos.set([x, y, z], i * 3); this.vel.set([v.x * sp, v.y * sp, v.z * sp], i * 3);
      this.maxLife[i] = this.life[i] = p.lifetimeMin + r() * (p.lifetimeMax - p.lifetimeMin);
    }
  }
  update(dt) {
    const p = this.p; if (!p.playing || !(dt > 0)) return; dt = Math.min(dt, .1);
    this.acc += p.rate * dt; const n = Math.floor(this.acc); this.acc -= n; if (n) this.#spawn(n);
    if (p.burst > 0) { this.burstTimer -= dt; if (this.burstTimer <= 0) { this.#spawn(p.burst); this.burstTimer = p.burstInterval > 0 ? p.burstInterval : Infinity; } }
    c0.set(p.colorStart); c1.set(p.colorEnd);
    const pos = this.pos, vel = this.vel, life = this.life, N = life.length, r = this.rng, sw = p.swirl * dt, cs = Math.cos(sw), sn = Math.sin(sw), dragK = Math.max(0, 1 - p.drag * dt), tb = p.turbulence * dt * 6;
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) { this.size[i] = 0; continue; }
      life[i] -= dt;
      if (life[i] <= 0) { this.size[i] = 0; continue; }
      const a = 1 - life[i] / this.maxLife[i], k = i * 3;
      vel[k + 1] += p.gravity * dt;
      if (tb) { vel[k] += (r() - .5) * tb; vel[k + 1] += (r() - .5) * tb; vel[k + 2] += (r() - .5) * tb; }
      if (sw) { const vx = vel[k], vz = vel[k + 2]; vel[k] = vx * cs - vz * sn; vel[k + 2] = vx * sn + vz * cs; }
      vel[k] *= dragK; vel[k + 1] *= dragK; vel[k + 2] *= dragK;
      pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
      if (p.floor !== 'none' && pos[k + 1] < p.floorY) {
        if (p.floor === 'kill') { life[i] = 0; this.size[i] = 0; continue; }
        pos[k + 1] = p.floorY;
        if (p.bounce > 0 && Math.abs(vel[k + 1]) > .3) { vel[k + 1] = -vel[k + 1] * p.bounce; vel[k] *= .8; vel[k + 2] *= .8; } else { vel[k] *= .6; vel[k + 1] = 0; vel[k + 2] *= .6; }
      }
      const c = i * 4; this.col[c] = c0.r + (c1.r - c0.r) * a; this.col[c + 1] = c0.g + (c1.g - c0.g) * a; this.col[c + 2] = c0.b + (c1.b - c0.b) * a; this.col[c + 3] = p.alphaStart + (p.alphaEnd - p.alphaStart) * a;
      this.size[i] = p.sizeStart + (p.sizeEnd - p.sizeStart) * a;
    }
    this.#touch();
  }
}
