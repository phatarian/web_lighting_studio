import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Asset registry. Every imported file (GLB/GLTF model, HDR/EXR environment) is stored once, by id, with its original
 * bytes. History, serialization and bundles reference assets by id; nothing is disposed while the registry holds it.
 */
export class AssetManager {
  constructor() { this.assets = new Map(); }
  get(id) { return this.assets.get(id); }
  has(id) { return this.assets.has(id); }
  list() { return [...this.assets.values()]; }
  remove(id) { this.assets.delete(id); }

  async registerFile(file, kind, id) {
    return this.registerBytes({ id, kind, fileName: file.name, mimeType: file.type || '', bytes: await file.arrayBuffer() });
  }
  /** An existing asset of the same kind and file name with identical bytes, if any (so loading a file twice does not duplicate it). */
  findDuplicate(kind, fileName, bytes) {
    const a = new Uint8Array(bytes);
    return this.list().find(e => {
      if (e.kind !== kind || e.fileName !== fileName || e.byteLength !== a.length) return false;
      const b = new Uint8Array(e.bytes); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true;
    }) || null;
  }
  async registerBytes({ id, kind, fileName, mimeType = '', bytes, libraryId }) {
    if (!id) { const dup = this.findDuplicate(kind, fileName, bytes); if (dup) return dup; }
    const entry = { id: id || THREE.MathUtils.generateUUID(), kind, fileName, mimeType, bytes, byteLength: bytes.byteLength, ...(libraryId ? { libraryId } : {}) };
    if (kind === 'hdri') {
      const url = URL.createObjectURL(new Blob([bytes]));
      try {
        const loader = fileName.toLowerCase().endsWith('.exr') ? new EXRLoader() : new RGBELoader();
        entry.texture = await loader.loadAsync(url);
        entry.texture.mapping = THREE.EquirectangularReflectionMapping;
      } finally { URL.revokeObjectURL(url); }
    }
    if (kind === 'texture') {
      entry.url = URL.createObjectURL(new Blob([bytes], { type: mimeType || 'image/png' }));
      const img = new Image(); img.src = entry.url;
      try { await img.decode(); } catch (e) { URL.revokeObjectURL(entry.url); throw new Error(`Cannot read image ${fileName}`); }
      entry.image = img;
    }
    this.assets.set(entry.id, entry);
    return entry;
  }
  /** Finds an asset already in the session for a document asset record (same id, or same kind + file name + size). */
  resolve(rec) {
    if (this.assets.has(rec.id)) return this.assets.get(rec.id);
    return this.list().find(a => a.kind === rec.kind && a.fileName === rec.fileName && (rec.byteLength == null || a.byteLength === rec.byteLength)) || null;
  }
  /** Parses a stored GLB/GLTF into a fresh hierarchy. Every node keeps its original child-index path in userData. */
  async instantiateModel(id) {
    const e = this.get(id); if (!e) throw new Error(`Asset ${id} is not in the registry`);
    let gltf;
    try { gltf = await new GLTFLoader().parseAsync(e.bytes, ''); }
    catch (err) { throw new Error(`Cannot read ${e.fileName}: ${err.message || err}`); }
    const root = gltf.scene, nodes = new Map();
    root.name = e.fileName.replace(/\.(glb|gltf)$/i, '');
    root.animations = gltf.animations || [];
    const walk = (n, path) => { n.userData.phatarianPath = path; n.userData.phatarianModelRoot = root.uuid; nodes.set(path, n); n.children.forEach((c, i) => walk(c, path === '' ? String(i) : `${path}/${i}`)); };
    walk(root, '');
    root.userData.phatarianType = 'model'; root.userData.phatarianAssetId = id;
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { root, nodes };
  }
}
