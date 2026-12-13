import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Viewport navigation (desktop mouse):
 *   Alt + Left drag   rotate        Alt + Middle drag  pan        Scroll            zoom
 *   Alt + Right drag  zoom          (Shift + Right drag rotates the HDRI, see HdriRotateControl)
 * Without Alt the mouse never navigates, so the left button keeps selecting objects and driving the gizmo, and middle / right clicks
 * cannot collide with them. Touch gestures are left exactly as OrbitControls defines them (one finger rotates, two fingers pinch + pan).
 */
export class OrbitManager {
  #busy = false; #blocked = false; #gizmo = null;
  constructor(camera, domElement) {
    this.domElement = domElement;
    const c = this.controls = new OrbitControls(camera, domElement);
    c.target.set(0, 1, 0); c.enableDamping = true;
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.DOLLY };
    // Capture phase on window: runs before OrbitControls' own pointerdown, so the Alt gate is decided first.
    window.addEventListener('pointerdown', e => this.#down(e), true);
    window.addEventListener('pointerup', e => this.#up(e), true);
    window.addEventListener('pointercancel', e => this.#up(e), true);
    domElement.addEventListener('contextmenu', e => e.preventDefault());
    domElement.addEventListener('auxclick', e => e.preventDefault());
  }
  /** The gizmo (TransformControls) is switched off while Alt navigation is in progress so the two never fight over a drag. */
  attachGizmo(transform) { this.#gizmo = transform; }
  get target() { return this.controls.target; }
  /** Used by the gizmo: true = free to navigate, false = a gizmo drag is running. */
  setEnabled(on) { this.#busy = !on; this.#sync(); }
  #sync() { this.controls.enabled = !this.#busy && !this.#blocked; }
  #down(e) {
    if (e.target !== this.domElement || e.pointerType !== 'mouse') return;
    this.#blocked = !e.altKey; this.navigating = e.altKey;
    this.#gizmo?.setInputEnabled(!e.altKey);
    if (e.button === 1) e.preventDefault();                       // no browser auto-scroll on middle click
    this.#sync();
  }
  #up(e) {
    if (e.pointerType !== 'mouse') return;
    this.#blocked = false; this.navigating = false; this.#gizmo?.setInputEnabled(true); this.#sync();
  }
  setTargetY(y) { this.controls.target.y = y; }
  reset() { this.controls.target.set(0, 1, 0); this.controls.update(); }
  update() { this.controls.update(); }
}
