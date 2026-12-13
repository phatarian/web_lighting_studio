import { Command } from '../systems/HistoryManager.js';
import { MaterialRegistry } from './MaterialRegistry.js';
import { computeEffective, writeEffective, DEFAULT_MULTIPLIERS } from './MaterialMultiplier.js';
import { syncChannelPatch } from './ChannelPatch.js';

export const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap',
  'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap', 'thicknessMap', 'specularIntensityMap', 'sheenColorMap', 'sheenRoughnessMap', 'iridescenceMap'];

/** Material queries, multiplier/base/property edits, Shared vs Unique assignment, state capture for history and JSON. */
export class MaterialManager {
  constructor({ sceneMgr, history, bus }) { Object.assign(this, { sceneMgr, history, bus }); this.registry = new MaterialRegistry(); }
  static supportsPBR(m) { return !!m?.isMeshStandardMaterial; }         // Standard + Physical
  static isPhysical(m) { return !!m?.isMeshPhysicalMaterial; }
  static hasMaps(m) { return { normal: !!m.normalMap, roughness: !!m.roughnessMap, metalness: !!m.metalnessMap }; }

  slots(entity) {
    const out = [];
    entity.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m, i) => { if (m) out.push({ mesh: o, slot: i, material: m }); }); });
    return out;
  }
  usage(material) {
    let n = 0;
    this.sceneMgr.eachEntity(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m === material) n++; }); });
    return n;
  }
  entry(m) { return this.registry.get(m); }
  effective(m) { const e = this.entry(m); return computeEffective(e.base, e.multipliers); }
  /** Writes base x multiplier into the material and keeps the channel-selection patch in step with maps / flags. */
  reapply(m) { const e = this.entry(m); writeEffective(m, this.effective(m)); syncChannelPatch(m, e.channels); }
  /** Which channel of a map is read: 'r'|'g'|'b'|'a' for roughness / metalness / ao / alpha, 'rgb'|'rgba' for baseAlpha. */
  setChannel(m, key, v) { this.entry(m).channels[key] = v; this.reapply(m); }

  setMultiplier(m, key, v) { this.entry(m).multipliers[key] = v; this.reapply(m); }
  resetMultiplier(m, key) {
    const e = this.entry(m);
    if (key === 'all') Object.assign(e.multipliers, DEFAULT_MULTIPLIERS); else e.multipliers[key] = 1;
    this.reapply(m);
  }
  setBase(m, key, v) {
    const e = this.entry(m);
    if (key === 'normalScaleX') e.base.normalScale[0] = v; else if (key === 'normalScaleY') e.base.normalScale[1] = v; else e.base[key] = v;
    this.reapply(m);
  }

  capture(m) {
    const e = this.entry(m);
    return { base: { ...e.base, normalScale: [...e.base.normalScale] }, multipliers: { ...e.multipliers }, channels: { ...e.channels },
      props: { color: m.color?.getHex(), emissive: m.emissive?.getHex(), emissiveIntensity: m.emissiveIntensity, opacity: m.opacity,
        transparent: m.transparent, alphaTest: m.alphaTest, clearcoat: m.clearcoat, clearcoatRoughness: m.clearcoatRoughness } };
  }
  applyState(m, s) {
    const e = this.entry(m), p = s.props || {};
    e.base = { ...s.base, normalScale: [...(s.base.normalScale ?? [1, 1])] }; e.multipliers = { ...DEFAULT_MULTIPLIERS, ...s.multipliers }; if (s.channels) e.channels = { ...s.channels };
    if (p.color !== undefined && m.color) m.color.setHex(p.color);
    if (p.emissive !== undefined && m.emissive) m.emissive.setHex(p.emissive);
    for (const k of ['emissiveIntensity', 'opacity', 'transparent', 'alphaTest', 'clearcoat', 'clearcoatRoughness']) if (p[k] !== undefined && k in m) m[k] = p[k];
    this.reapply(m);
  }
  /** Runs one edit as a single undoable command. */
  edit(label, m, mutate) { return this.history.change(label, () => this.capture(m), s => this.applyState(m, s), mutate); }
  begin(label, m) { return this.history.begin(label, () => this.capture(m), s => this.applyState(m, s)); }

  /** Shared (default) -> Unique: clones the material for ONE mesh slot. Textures stay shared references. */
  makeUnique(mesh, slot) {
    const isArr = Array.isArray(mesh.material), old = isArr ? mesh.material[slot] : mesh.material;
    if (!old || this.usage(old) < 2) return null;
    const e = this.entry(old), clone = old.clone();
    clone.name = (old.name || old.type) + ' (Unique)';
    this.registry.set(clone, { base: { ...e.base, normalScale: [...e.base.normalScale] }, multipliers: { ...e.multipliers }, channels: { ...e.channels }, unique: true, uniqueOf: old.uuid, removed: new Set(e.removed) });
    this.reapply(clone);
    const assign = m => { if (Array.isArray(mesh.material)) { const a = mesh.material.slice(); a[slot] = m; mesh.material = a; } else mesh.material = m; this.bus.emit('material:assigned', mesh); };
    this.history.execute(new Command('Make material unique', () => assign(clone), () => assign(old)));
    return clone;
  }

  /** Everything the JSON needs about one material (slots are added by the serializer). */
  describe(m) {
    const e = this.entry(m), eff = MaterialManager.supportsPBR(m) ? this.effective(m) : null, tex = [];
    for (const slot of TEXTURE_SLOTS) {
      const t = m[slot]; if (!t) continue;
      tex.push({ slot, uuid: t.uuid, name: t.name || '', sourceUuid: t.source?.uuid ?? null, colorSpace: t.colorSpace, channel: t.channel, flipY: t.flipY,
        scale: t.repeat.toArray(), offset: t.offset.toArray(), rotation: t.rotation, assetId: t.userData?.phatarianAssetId ?? null });
    }
    return { uuid: m.uuid, type: m.type, name: m.name,
      baseProperties: MaterialManager.supportsPBR(m) ? { roughness: e.base.roughness, metalness: e.base.metalness, normalScale: [...e.base.normalScale], aoIntensity: e.base.aoIntensity, emissiveIntensity: e.base.emissiveIntensity, opacity: e.base.opacity } : null,
      multipliers: MaterialManager.supportsPBR(m) ? { ...e.multipliers } : null, channels: MaterialManager.supportsPBR(m) ? { ...e.channels } : null,
      effectiveProperties: eff,
      props: { color: m.color ? '#' + m.color.getHexString() : null, emissive: m.emissive ? '#' + m.emissive.getHexString() : null, emissiveIntensity: m.emissiveIntensity,
        opacity: m.opacity, transparent: m.transparent, alphaTest: m.alphaTest, side: m.side, clearcoat: m.clearcoat, clearcoatRoughness: m.clearcoatRoughness },
      textures: tex, removedSlots: [...e.removed], sharing: { mode: e.unique ? 'unique' : 'shared', uniqueOf: e.uniqueOf },
      shader: m.userData?.phatarianShader ? { vertexAssetId: m.userData.phatarianShader.vertexId, fragmentAssetId: m.userData.phatarianShader.fragmentId, uniforms: this.shaderUniforms?.(m) ?? {},
        ...(m.userData.phatarianShader.libraryId ? { libraryId: m.userData.phatarianShader.libraryId } : {}), ...(m.userData.phatarianShader.render ? { render: m.userData.phatarianShader.render } : {}) } : null };
  }
  /** Applies a described material (from JSON) onto a live material and rebuilds its registry entry. */
  restoreDescription(m, rec) {
    const e = this.entry(m), p = rec.props || {};
    const bp = rec.baseProperties;       // schema 3.0 / 3.1 documents lack the AO, emissive and alpha entries: fall back to the stored live values
    if (bp) e.base = { roughness: bp.roughness, metalness: bp.metalness, normalScale: [...(bp.normalScale ?? [1, 1])],
      aoIntensity: bp.aoIntensity ?? e.base.aoIntensity, emissiveIntensity: bp.emissiveIntensity ?? p.emissiveIntensity ?? e.base.emissiveIntensity, opacity: bp.opacity ?? p.opacity ?? e.base.opacity };
    else if (!MaterialManager.supportsPBR(m)) { if (p.opacity !== undefined && p.opacity !== null) e.base.opacity = p.opacity; }
    if (rec.multipliers) e.multipliers = { ...DEFAULT_MULTIPLIERS, ...rec.multipliers };
    if (rec.channels) e.channels = { ...e.channels, ...rec.channels };
    e.unique = rec.sharing?.mode === 'unique'; e.uniqueOf = rec.sharing?.uniqueOf ?? null;
    if (p.color && m.color) m.color.set(p.color);
    if (p.emissive && m.emissive) m.emissive.set(p.emissive);
    for (const k of ['emissiveIntensity', 'opacity', 'transparent', 'alphaTest', 'side', 'clearcoat', 'clearcoatRoughness']) if (p[k] !== undefined && p[k] !== null && k in m) m[k] = p[k];
    for (const slot of rec.removedSlots || []) { m[slot] = null; e.removed.add(slot); }
    if (rec.name !== undefined) m.name = rec.name;
    this.reapply(m);
  }
}
