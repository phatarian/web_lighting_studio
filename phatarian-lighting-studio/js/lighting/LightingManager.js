import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { LightHelpers } from './LightHelpers.js';

/** Light factory (Directional / Point / Spot / Area), helpers and shadow-map sizing. Adding to the scene goes through ObjectManager. */
export class LightingManager {
  #serial = 0;
  constructor({ sceneMgr, rendererMgr }) {
    this.sceneMgr = sceneMgr; this.rendererMgr = rendererMgr;
    this.helpers = new LightHelpers(sceneMgr);
    RectAreaLightUniformsLib.init();
  }
  static typeOf(l) { return l.isDirectionalLight ? 'directional' : l.isSpotLight ? 'spot' : l.isRectAreaLight ? 'area' : 'point'; }

  createLight(type, name) {
    let light;
    if (type === 'directional') light = new THREE.DirectionalLight(0xffffff, 3);
    else if (type === 'point') light = new THREE.PointLight(0xffffff, 80, 20, 2);
    else if (type === 'spot') light = new THREE.SpotLight(0xffffff, 120, 30, Math.PI / 6, .25, 2);
    else if (type === 'area') light = new THREE.RectAreaLight(0xffffff, 5, 3, 2);
    else throw new Error(`Unknown light type: ${type}`);
    light.name = name || `${type[0].toUpperCase() + type.slice(1)}_Light_${++this.#serial}`;
    light.position.set(type === 'directional' ? -3 : 2, 4, 3);
    light.castShadow = type !== 'area';
    if (light.shadow) { const n = this.rendererMgr.settings.shadowMapSize; light.shadow.mapSize.set(n, n); }
    return light;
  }
  cloneLight(src) {
    const cp = this.createLight(LightingManager.typeOf(src));
    cp.copy(src); cp.name = src.name + '_Copy'; cp.position.x += .5;
    return cp;
  }
  updateHelpers() { this.helpers.update(); }
  applyShadowMapSize(n) {
    this.sceneMgr.eachEntity(l => { if (l.isLight && l.shadow) { l.shadow.mapSize.set(n, n); l.shadow.map?.dispose(); l.shadow.map = null; } });
  }
}
