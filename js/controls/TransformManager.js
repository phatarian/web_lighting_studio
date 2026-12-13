import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { captureEntity, applyEntity } from '../objects/EntityState.js';

/** TransformControls + active Q/W/E/R tool + World/Local space. One gizmo drag = one history command. */
export class TransformManager {
  #tx = null;
  constructor({ camera, domElement, sceneMgr, orbit, history, bus }) {
    this.bus = bus; this.tool = 'select'; this.space = 'world'; this.target = null;
    const c = this.controls = new TransformControls(camera, domElement);
    sceneMgr.markInternal(c.getHelper()); sceneMgr.scene.add(c.getHelper());
    c.setMode('translate');
    c.addEventListener('objectChange', () => bus.emit('transform:changed', this.target));      // real-time Inspector updates
    c.addEventListener('dragging-changed', e => {
      orbit.setEnabled(!e.value);
      if (e.value) { const o = this.target; this.#tx = o ? history.begin('Transform', () => captureEntity(o), s => applyEntity(o, s)) : null; }
      else { this.#tx?.commit(); this.#tx = null; bus.emit('transform:changed', this.target); }
    });
  }
  get dragging() { return this.controls.dragging; }
  /** Off while Alt-navigating the viewport, so Alt + drag never grabs the gizmo. */
  setInputEnabled(on) { this.controls.enabled = on; }
  attach(obj) { this.target = obj; if (this.tool !== 'select') this.controls.attach(obj); }
  detach() { this.target = null; this.controls.detach(); }
  setTool(mode) {
    if (!['select', 'translate', 'rotate', 'scale'].includes(mode)) return;
    this.tool = mode;
    if (mode === 'select') this.controls.detach();
    else { this.controls.setMode(mode); if (this.target) this.controls.attach(this.target); }
    this.bus.emit('tool:changed', mode);
  }
  setSpace(space) { this.space = space; this.controls.setSpace(space); this.bus.emit('space:changed', space); }
  toggleSpace() { this.setSpace(this.space === 'world' ? 'local' : 'world'); }
}
