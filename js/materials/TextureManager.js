import * as THREE from 'three';
import { Command } from '../systems/HistoryManager.js';

export const TEXTURE_SLOT_DEFS = [
  { slot: 'map', label: 'Base color', srgb: true }, { slot: 'normalMap', label: 'Normal' }, { slot: 'roughnessMap', label: 'Roughness' },
  { slot: 'metalnessMap', label: 'Metalness' }, { slot: 'aoMap', label: 'AO' }, { slot: 'emissiveMap', label: 'Emissive', srgb: true }, { slot: 'alphaMap', label: 'Alpha' }
];
const SRGB = new Set(TEXTURE_SLOT_DEFS.filter(d => d.srgb).map(d => d.slot));

/** User textures for material slots (add / replace / remove), UV channel + UV transform. Image files live in the asset registry. */
export class TextureManager {
  constructor({ assets, history, bus, materials }) { Object.assign(this, { assets, history, bus, materials }); }
  /** UV channels (0..3) the geometry actually provides. */
  channels(mesh) { const a = mesh?.geometry?.attributes || {}; return [0, 1, 2, 3].filter(i => a[i === 0 ? 'uv' : `uv${i}`]); }
  create(assetId, slot, p = {}) {
    const e = this.assets.get(assetId); if (!e?.image) throw new Error('Texture asset is not available');
    const t = new THREE.Texture(e.image); t.name = e.fileName; t.userData.phatarianAssetId = assetId;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = SRGB.has(slot) ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4;
    t.flipY = p.flipY ?? true; t.channel = p.channel ?? 0;
    if (p.scale ?? p.repeat) t.repeat.fromArray(p.scale ?? p.repeat); if (p.offset) t.offset.fromArray(p.offset); if (p.rotation) t.rotation = p.rotation;
    if (p.sourceUuid) t.source.uuid = p.sourceUuid;
    t.needsUpdate = true; return t;
  }
  #defaultFlip(mesh) { for (let n = mesh; n; n = n.parent) if (n.userData?.phatarianAssetId) return false; return true; }   // glTF UVs are not flipped
  async assign(material, slot, file, mesh) {
    const entry = await this.assets.registerFile(file, 'texture');
    const t = this.create(entry.id, slot, { flipY: this.#defaultFlip(mesh) });
    this.#set(material, slot, t, material[slot] ? 'Replace texture' : 'Add texture', mesh);
    return t;
  }
  remove(material, slot, mesh) { if (material[slot]) this.#set(material, slot, null, 'Remove texture', mesh); }
  /** Adding a map has to leave the material in a state where the map is visible: an alpha map needs transparency, an emissive map needs a non-black emissive color. */
  #sideEffects(material, slot) {
    if (slot === 'alphaMap') material.transparent = true;
    if (slot === 'emissiveMap' && material.emissive && material.emissive.getHex() === 0) material.emissive.setHex(0xffffff);
  }
  #set(material, slot, tex, label, mesh) {
    const old = material[slot], entry = this.materials.entry(material), was = entry.removed.has(slot), before = this.materials.capture(material);
    const done = () => { material.needsUpdate = true; this.materials.reapply(material); this.bus.emit('material:assigned', mesh); };
    this.history.execute(new Command(label,
      () => { material[slot] = tex; if (tex) { entry.removed.delete(slot); this.#sideEffects(material, slot); } else entry.removed.add(slot); done(); },
      () => { material[slot] = old; if (was) entry.removed.add(slot); else entry.removed.delete(slot); this.materials.applyState(material, before); done(); }));
  }
  capture(t) { return { channel: t.channel, repeat: t.repeat.toArray(), offset: t.offset.toArray(), rotation: t.rotation, flipY: t.flipY }; }
  applyState(material, t, s) {
    const ch = t.channel !== s.channel, fl = t.flipY !== s.flipY;
    t.channel = s.channel; t.repeat.fromArray(s.repeat); t.offset.fromArray(s.offset); t.rotation = s.rotation; t.flipY = s.flipY;
    if (fl) t.needsUpdate = true; if (ch) material.needsUpdate = true;
  }
  edit(label, material, t, mutate) {
    return this.history.change(label, () => this.capture(t), s => this.applyState(material, t, s), () => {
      const ch = t.channel, fl = t.flipY; mutate();
      if (t.channel !== ch) material.needsUpdate = true;      // the UV channel is part of the shader program
      if (t.flipY !== fl) t.needsUpdate = true;
    });
  }
}
