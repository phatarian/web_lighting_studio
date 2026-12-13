import * as THREE from 'three';
import { Command } from '../systems/HistoryManager.js';

/** Library material resources -> THREE materials. A template is a starting point: applying one gives the slot a NEW material. */
export class MaterialTemplates {
  constructor({ library, shaders, history, bus, materials }) { Object.assign(this, { library, shaders, history, bus, materials }); }
  list() { return this.library?.list('material') ?? []; }
  /** Builds the material of a template (standard / physical, or a shader material when the template references a shader). */
  create(res) {
    if (res.shader) return this.shaders.createLibraryMaterial(res.shader, {}, res.uniforms ?? null);
    const p = res.params ?? {}, m = res.model === 'physical' ? new THREE.MeshPhysicalMaterial() : new THREE.MeshStandardMaterial();
    m.name = res.label; m.color.set(p.baseColor ?? '#ffffff'); m.roughness = p.roughness ?? 1; m.metalness = p.metallic ?? 0;
    if (p.normalScale) m.normalScale.set(p.normalScale[0], p.normalScale[1]);
    if (p.aoIntensity !== undefined) m.aoMapIntensity = p.aoIntensity;
    m.emissive.set(p.emissive ?? '#000000'); m.emissiveIntensity = p.emissiveIntensity ?? 1;
    m.opacity = p.opacity ?? 1; m.transparent = p.transparent ?? (m.opacity < 1); m.alphaTest = p.alphaTest ?? 0;
    if (p.doubleSided) m.side = THREE.DoubleSide;
    if (m.isMeshPhysicalMaterial) { m.clearcoat = p.clearcoat ?? 0; m.clearcoatRoughness = p.clearcoatRoughness ?? 0; }
    if (m.transparent) m.depthWrite = m.opacity >= 1;
    return m;
  }
  /** Replaces only `slot` of `mesh` with a new material built from the template. One undo step. Shader-based templates go through ShaderManager (all slots). */
  applyToSlot(mesh, slot, res) {
    const mat = this.create(res), arr = Array.isArray(mesh.material), old = arr ? mesh.material[slot] : mesh.material;
    const assign = m => { if (Array.isArray(mesh.material)) { const a = mesh.material.slice(); a[slot] = m; mesh.material = a; } else mesh.material = m; this.bus.emit('material:assigned', mesh); };
    this.history.execute(new Command(`Apply material "${res.label}"`, () => assign(mat), () => assign(old)));
    return mat;
  }
}
