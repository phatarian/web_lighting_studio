/**
 * Three layers per material: Base (original values) -> Multipliers (user overrides) -> Effective (what the material really holds).
 * Entries are created lazily the first time a material is inspected/edited/serialized, from its then-current values.
 */
export class MaterialRegistry {
  #map = new WeakMap();
  get(m) {
    let e = this.#map.get(m);
    if (!e) {
      e = { base: { roughness: m.roughness, metalness: m.metalness, normalScale: m.normalScale ? m.normalScale.toArray() : [1, 1] },
        multipliers: { roughness: 1, metallic: 1, normal: 1 }, unique: false, uniqueOf: null, removed: new Set() };
      this.#map.set(m, e);
    }
    return e;
  }
  has(m) { return this.#map.has(m); }
  set(m, entry) { this.#map.set(m, entry); return entry; }
}
