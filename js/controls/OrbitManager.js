import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class OrbitManager {
  constructor(camera, domElement) {
    this.controls = new OrbitControls(camera, domElement);
    this.controls.target.set(0, 1, 0);
    this.controls.enableDamping = true;
  }
  get target() { return this.controls.target; }
  setEnabled(on) { this.controls.enabled = on; }
  setTargetY(y) { this.controls.target.y = y; }
  reset() { this.controls.target.set(0, 1, 0); this.controls.update(); }
  update() { this.controls.update(); }
}
