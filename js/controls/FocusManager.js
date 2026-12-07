import * as THREE from 'three';

/** F = frame the selection (or the whole scene) with a short camera move. Camera moves are not history steps. */
export class FocusManager {
  #anim = null;
  constructor({ camera, orbit, sceneMgr }) { Object.assign(this, { camera, orbit, sceneMgr }); }
  bounds(obj) {
    const box = new THREE.Box3(), v = new THREE.Vector3(), unit = new THREE.Vector3(1, 1, 1);
    const add = o => {
      if (o.isLight) { box.expandByPoint(o.getWorldPosition(v)); box.expandByPoint(v.clone().addScalar(.5)); box.expandByPoint(v.clone().addScalar(-.5)); return; }
      o.updateWorldMatrix(true, true);
      const b = new THREE.Box3().setFromObject(o);
      if (b.isEmpty()) b.setFromCenterAndSize(o.getWorldPosition(v), unit);
      box.union(b);
    };
    if (obj) add(obj); else for (const r of this.sceneMgr.roots) add(r);
    return box;
  }
  focus(obj) {
    const box = this.bounds(obj); if (box.isEmpty()) return false;
    const center = box.getCenter(new THREE.Vector3()), radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, .25), cam = this.camera;
    const vfov = THREE.MathUtils.degToRad(cam.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect);
    const dist = radius / Math.sin(Math.min(vfov, hfov) / 2) * 1.1;
    const dir = cam.position.clone().sub(this.orbit.target); if (dir.lengthSq() < 1e-6) dir.set(1, .5, 1); dir.normalize();
    this.#anim = { t0: performance.now(), dur: 220, fromT: this.orbit.target.clone(), fromP: cam.position.clone(), toT: center, toP: center.clone().addScaledVector(dir, dist) };
    return true;
  }
  update() {
    const a = this.#anim; if (!a) return;
    const k = Math.min(1, (performance.now() - a.t0) / a.dur), e = k * k * (3 - 2 * k);
    this.orbit.target.lerpVectors(a.fromT, a.toT, e); this.camera.position.lerpVectors(a.fromP, a.toP, e);
    if (k >= 1) this.#anim = null;
  }
}
