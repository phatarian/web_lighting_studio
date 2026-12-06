import * as THREE from 'three';
import { RectAreaLightHelper } from 'three/addons/helpers/RectAreaLightHelper.js';

/** Owns the helper object for each root light (create, per-frame update, dispose). */
export class LightHelpers {
  #map = new Map();
  constructor(sceneMgr) { this.sceneMgr = sceneMgr; }
  create(light) {
    if (this.#map.has(light)) return this.#map.get(light);
    let helper;
    if (light.isDirectionalLight) helper = new THREE.DirectionalLightHelper(light, .35);
    else if (light.isSpotLight) helper = new THREE.SpotLightHelper(light);
    else if (light.isPointLight) helper = new THREE.PointLightHelper(light, .18);
    else helper = new RectAreaLightHelper(light);
    this.sceneMgr.markInternal(helper); this.sceneMgr.scene.add(helper); this.#map.set(light, helper);
    return helper;
  }
  remove(light) {
    const h = this.#map.get(light); if (!h) return;
    h.removeFromParent(); h.dispose?.(); this.#map.delete(light);
  }
  update() { for (const [l, h] of this.#map) { h.visible = l.visible; h.update?.(); } }
}
