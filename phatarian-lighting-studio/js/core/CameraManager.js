import * as THREE from 'three';

export class CameraManager {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(40, 1, .1, 1000);
    this.camera.position.set(5, 3.2, 7);
  }
  setFov(v) { this.camera.fov = v; this.camera.updateProjectionMatrix(); }
  setNear(v) { this.camera.near = v; this.camera.updateProjectionMatrix(); }
  setFar(v) { this.camera.far = v; this.camera.updateProjectionMatrix(); }
  resetPosition() { this.camera.position.set(5, 3.2, 7); }
  capture(orbit) {
    const c = this.camera;
    return { fov: c.fov, near: c.near, far: c.far, position: c.position.toArray(), target: orbit.target.toArray() };
  }
  apply(s, orbit) {
    const c = this.camera;
    c.fov = s.fov ?? 40; c.near = s.near ?? .1; c.far = s.far ?? 1000;
    c.position.fromArray(s.position || [5, 3.2, 7]); c.updateProjectionMatrix();
    orbit.target.fromArray(s.target || [0, 1, 0]);
  }
}
