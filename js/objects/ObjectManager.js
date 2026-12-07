import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Command } from '../systems/HistoryManager.js';
import { disposeUnused } from '../utils/Resources.js';

const material = (color = 0x9aa5aa, metalness = .65, roughness = .28) => new THREE.MeshStandardMaterial({ color, metalness, roughness });

/** Entity lifecycle: create, attach/detach (with light helpers), duplicate, delete, reparent. All user actions are history commands. */
export class ObjectManager {
  #serial = 0;
  constructor({ sceneMgr, lighting, history, assets, effects, bus }) { Object.assign(this, { sceneMgr, lighting, history, assets, effects, bus }); }

  createPrimitive(type, name, p = {}) {
    let geo, mat = material();
    if (type === 'sphere') geo = new THREE.SphereGeometry(p.radius ?? .85, p.widthSegments ?? 96, p.heightSegments ?? 64);
    else if (type === 'cube') geo = new THREE.BoxGeometry(p.width ?? 1.4, p.height ?? 1.4, p.depth ?? 1.4);
    else if (type === 'torus') geo = new THREE.TorusKnotGeometry(p.radius ?? .65, p.tube ?? .22, p.tubularSegments ?? 180, p.radialSegments ?? 24, p.p ?? 2, p.q ?? 3);
    else if (type === 'plane') { geo = new THREE.PlaneGeometry(p.width ?? 20, p.height ?? 20); mat = new THREE.MeshStandardMaterial({ color: 0x555b60, roughness: .8 }); }
    else throw new Error(`Unknown primitive: ${type}`);
    const mesh = new THREE.Mesh(geo, mat); mesh.name = name || `${type}_${++this.#serial}`;
    if (type === 'plane') { mesh.rotation.x = -Math.PI / 2; mesh.position.y = -.9; mesh.receiveShadow = true; }
    else { mesh.position.y = .15; mesh.castShadow = true; mesh.receiveShadow = true; }
    mesh.userData.phatarianType = type;
    return mesh;
  }

  // --- structural primitives (used by commands and by scene replacement) ---
  attach(obj, parent, index, silent = false) {
    parent ??= this.sceneMgr.scene;
    this.sceneMgr.insert(obj, parent, index);
    if (parent === this.sceneMgr.scene && obj.isLight) this.lighting.helpers.create(obj);
    if (!silent) this.bus.emit('entity:added', obj);
  }
  detach(obj, silent = false) {
    if (obj.parent === this.sceneMgr.scene && obj.isLight) this.lighting.helpers.remove(obj);
    this.sceneMgr.remove(obj);
    if (!silent) this.bus.emit('entity:removed', obj);
  }
  #orphanDispose = obj => { if (!this.sceneMgr.isEntity(obj)) disposeUnused(obj, this.sceneMgr.scene); };

  // --- user actions ---
  #addCommand(obj, label, parent, index) {
    parent ??= this.sceneMgr.scene;
    this.history.execute(new Command(label, () => this.attach(obj, parent, index), () => this.detach(obj), () => this.#orphanDispose(obj)));
    return obj;
  }
  add(type, name) { return this.#addCommand(this.createPrimitive(type, name), 'Add object'); }
  addLight(type) { return this.#addCommand(this.lighting.createLight(type), 'Add light'); }
  addModel(root, label = 'Import model') { return this.#addCommand(root, label); }
  addEffect(preset) { return this.#addCommand(this.effects.create(preset), 'Add effect'); }
  addEntity(obj, label = 'Add object') { return this.#addCommand(obj, label); }
  async importModelFile(file) {
    const entry = await this.assets.registerFile(file, 'model');
    try { const { root } = await this.assets.instantiateModel(entry.id); return this.addModel(root); }
    catch (err) { this.assets.remove(entry.id); throw err; }
  }
  duplicate(obj) {
    if (!obj) return null;
    let cp;
    if (obj.isLight) cp = this.lighting.cloneLight(obj);
    else if (this.effects.isEffect(obj)) cp = this.effects.clone(obj);
    else {
      cp = obj.userData.phatarianAssetId ? cloneSkinned(obj) : obj.clone(true);
      if (obj.animations) cp.animations = obj.animations;
      cp.name = obj.name + '_Copy'; cp.position.x += .5;
    }
    const parent = obj.parent, index = parent.children.indexOf(obj) + 1;
    return this.#addCommand(cp, 'Duplicate', parent, index);
  }
  remove(obj) {
    if (!obj || !obj.parent) return;
    const parent = obj.parent, index = parent.children.indexOf(obj);
    this.history.execute(new Command('Delete', () => this.detach(obj), () => this.attach(obj, parent, index), () => this.#orphanDispose(obj)));
  }
  /** Moves obj under newParent (null = scene root) keeping its world transform. Returns false if the move is not allowed. */
  reparent(obj, newParent) {
    const scene = this.sceneMgr.scene; newParent ??= scene;
    if (obj.isLight || newParent.isLight || newParent === obj || obj.parent === newParent || this.sceneMgr.isDescendant(newParent, obj)) return false;
    const oldParent = obj.parent, oldIndex = oldParent.children.indexOf(obj);
    const before = { p: obj.position.toArray(), q: obj.quaternion.toArray(), s: obj.scale.toArray() };
    this.history.execute(new Command('Reparent',
      () => { newParent.attach(obj); this.bus.emit('entity:moved', obj); },
      () => { this.sceneMgr.insert(obj, oldParent, oldIndex); obj.position.fromArray(before.p); obj.quaternion.fromArray(before.q); obj.scale.fromArray(before.s); this.bus.emit('entity:moved', obj); }));
    return true;
  }
}
