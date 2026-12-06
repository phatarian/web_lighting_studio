import * as THREE from 'three';

/** Environment (PMREM) + background settings. The HDRI itself lives in the AssetManager and is referenced by asset id. */
export class EnvironmentManager {
  constructor({ sceneMgr, rendererMgr, assets }) {
    this.scene = sceneMgr.scene; this.rendererMgr = rendererMgr; this.assets = assets;
    this.settings = { intensity: 1, rotation: 0, backgroundStrength: 1, backgroundBlur: 0, backgroundRotation: 0, linkRotation: true, showBackground: true };
    this.assetId = null; this.pendingName = null;
  }
  get label() {
    const a = this.assetId && this.assets.get(this.assetId);
    return a ? a.fileName : this.pendingName ? `Reload required: ${this.pendingName}` : 'No environment loaded';
  }
  get texture() { return this.assetId ? this.assets.get(this.assetId)?.texture ?? null : null; }

  apply() {
    const s = this.settings, scene = this.scene, d = THREE.MathUtils.degToRad;
    scene.environmentRotation.set(0, d(s.rotation), 0);
    scene.backgroundRotation.set(0, d(s.linkRotation ? s.rotation : s.backgroundRotation), 0);
    scene.environmentIntensity = s.intensity; scene.backgroundIntensity = s.backgroundStrength; scene.backgroundBlurriness = s.backgroundBlur;
    scene.background = s.showBackground && this.texture ? this.texture : new THREE.Color(0x242a2e);
  }
  setSettings(patch) { Object.assign(this.settings, patch); this.apply(); }
  setAsset(id) {
    const e = this.assets.get(id); if (!e?.texture) throw new Error('HDRI asset is not available');
    if (!e.envRT) e.envRT = this.rendererMgr.pmrem.fromEquirectangular(e.texture);   // cached on the asset, reused by Undo/Redo
    this.scene.environment = e.envRT.texture; this.assetId = id; this.pendingName = null; this.apply();
  }
  clear() { this.scene.environment = null; this.assetId = null; this.pendingName = null; this.apply(); }

  capture() { return { assetId: this.assetId, pendingName: this.pendingName, settings: { ...this.settings } }; }
  applyState(s) {
    if (s.assetId && this.assets.has(s.assetId)) this.setAsset(s.assetId); else this.clear();
    this.pendingName = s.assetId ? null : s.pendingName ?? null;
    Object.assign(this.settings, s.settings); this.apply();
  }
  snapshot() {
    const s = this.settings, a = this.assetId && this.assets.get(this.assetId);
    return { assetId: this.assetId, hdriFile: a ? a.fileName : this.pendingName, loaded: !!a, intensity: s.intensity, rotationDegrees: s.rotation,
      backgroundStrength: s.backgroundStrength, backgroundBlur: s.backgroundBlur, backgroundRotationDegrees: s.backgroundRotation,
      linkBackgroundRotation: s.linkRotation, showBackground: s.showBackground,
      pmrem: { generator: 'PMREMGenerator', source: 'equirectangular' },
      note: 'HDRI pixel data is not embedded in the JSON manifest. Use Export Bundle or keep the source HDR/EXR file.' };
  }
}
