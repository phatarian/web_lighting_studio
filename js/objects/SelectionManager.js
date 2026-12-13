import * as THREE from 'three';

/** Selection state, outline targets, gizmo attachment (object or light target) and viewport picking. */
export class SelectionManager {
  constructor({ sceneMgr, transform, rendererMgr, camera, bus }) {
    Object.assign(this, { sceneMgr, transform, rendererMgr, camera, bus });
    this.selected = null; this.targetMode = false;
    this.raycaster = new THREE.Raycaster(); this.pointer = new THREE.Vector2();
    rendererMgr.domElement.addEventListener('pointerdown', e => this.#onPointerDown(e));
    bus.on('entity:added', obj => this.select(obj));
    bus.on('entity:removed', () => this.select(null));
    bus.on('history:applied', () => {
      if (this.selected && !this.sceneMgr.isEntity(this.selected)) this.select(null);
      else { this.#sync(); this.bus.emit('selection:changed', this.selected); }
    });
  }
  select(obj) {
    if (obj && this.sceneMgr.isLocked(obj)) { this.bus.emit('toast', 'This item is locked in the Outliner'); return; }
    this.selected = obj; this.targetMode = false;
    this.#sync();
    this.bus.emit('selection:changed', obj);
  }
  /** Gizmo edits the selected light's target instead of the light itself. */
  setTargetMode(on) {
    if (!this.selected?.target) return;
    this.targetMode = on;
    if (on && this.transform.tool === 'select') this.transform.setTool('translate');
    this.#sync();
    this.bus.emit('selection:changed', this.selected);
  }
  #sync() {
    const sel = this.selected;
    this.transform.detach();
    const t = this.targetMode && sel?.target ? sel.target : sel;
    if (t && t !== this.sceneMgr.scene) this.transform.attach(t);
    const meshes = []; if (sel && !sel.isLight) sel.traverse(o => { if (o.isMesh) meshes.push(o); });
    this.rendererMgr.setOutlined(meshes);
  }
  #onPointerDown(e) {
    if (e.button !== 0 || e.altKey || this.transform.dragging) return;       // Alt + drag navigates the viewport; it never picks
    const sm = this.sceneMgr, rect = this.rendererMgr.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    sm.scene.updateMatrixWorld();                                   // picks must use the current transforms, not the last drawn frame
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const roots = sm.roots.filter(o => o.visible && !o.userData?.phatarianLocked);
    const hit = this.raycaster.intersectObjects(roots, true).find(h => sm.isShown(h.object) && !sm.isLocked(h.object));
    if (hit) { const t = e.shiftKey && !sm.isInternal(hit.object) ? hit.object : sm.rootOf(hit.object); this.select(t); }   // Shift+click picks the exact mesh inside a model
    else if (this.transform.tool === 'select') this.select(null);
  }
}
