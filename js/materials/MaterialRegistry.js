import { defaultChannels } from './ChannelPatch.js';
import { DEFAULT_MULTIPLIERS } from './MaterialMultiplier.js';

/**
 * Three layers per material: Base (the numeric values) -> Multipliers (per-parameter sliders for loaded maps) -> Effective (what the
 * material really holds). `channels` records which channel of each map is read. Entries are created lazily the first time a material is
 * inspected / edited / serialized, from its then-current values.
 */
export class MaterialRegistry {
  #map = new WeakMap();
  get(m) {
    let e = this.#map.get(m);
    if (!e) {
      e = { base: { roughness: m.roughness, metalness: m.metalness, normalScale: m.normalScale ? m.normalScale.toArray() : [1, 1],
          aoIntensity: 'aoMapIntensity' in m ? m.aoMapIntensity : undefined, emissiveIntensity: 'emissiveIntensity' in m ? m.emissiveIntensity : undefined, opacity: m.opacity },
        multipliers: { ...DEFAULT_MULTIPLIERS }, channels: defaultChannels(m), unique: false, uniqueOf: null, removed: new Set() };
      this.#map.set(m, e);
    }
    return e;
  }
  has(m) { return this.#map.has(m); }
  set(m, entry) { this.#map.set(m, entry); return entry; }
}
