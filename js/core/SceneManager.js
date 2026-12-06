import * as THREE from 'three';

/**
 * Owns the THREE.Scene. The scene graph is the single source of truth: "roots" are the scene's
 * children that are not internal (helpers, light targets, gizmo). Lights/objects are derived views.
 */
export class SceneManager {
  #internal = new WeakSet();
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x242a2e);
  }
  markInternal(o) { this.#internal.add(o); return o; }
  isInternal(o) { return this.#internal.has(o); }
  get roots() { return this.scene.children.filter(c => !this.#internal.has(c)); }
  get lights() { return this.roots.filter(o => o.isLight); }
  get objects() { return this.roots.filter(o => !o.isLight); }
  isLight(o) { return !!o?.isLight; }
  rootOf(o) { for (let n = o; n; n = n.parent) if (n.parent === this.scene) return n; return null; }
  isEntity(o) { const r = this.rootOf(o); return !!r && !this.#internal.has(r); }
  isLocked(o) { for (let n = o; n && n !== this.scene; n = n.parent) if (n.userData?.phatarianLocked) return true; return false; }
  isShown(o) { for (let n = o; n && n !== this.scene; n = n.parent) if (!n.visible) return false; return true; }
  isDescendant(o, ancestor) { for (let n = o; n; n = n.parent) if (n === ancestor) return true; return false; }
  eachEntity(fn) { for (const r of this.roots) r.traverse(fn); }

  insert(o, parent, index) {
    parent.add(o);
    if (index !== undefined) { const a = parent.children; a.splice(a.indexOf(o), 1); a.splice(Math.min(index, a.length), 0, o); }
    if (parent === this.scene) this.#syncTarget(o);
  }
  remove(o) {
    if (o.parent === this.scene && o.target) o.target.removeFromParent();
    o.removeFromParent();
  }
  #syncTarget(o) {
    if (o.isLight && o.target) { this.#internal.add(o.target); if (o.target.parent !== this.scene) this.scene.add(o.target); }
  }
}
