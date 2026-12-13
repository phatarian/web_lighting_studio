import * as THREE from 'three';
import { Command } from './HistoryManager.js';
import { migrateDocument } from './SceneMigration.js';
import { SCENE_SCHEMA, SCHEMA_VERSION, APP_VERSION, normalize, validateDocument } from '../utils/Validation.js';
import { zipStore, unzip } from '../utils/Zip.js';

export class ExportError extends Error {}
const num = (v, d) => { const n = Number(v); return v !== undefined && v !== null && v !== '' && Number.isFinite(n) ? n : d; };
const lightType = t => t === 'DirectionalLight' ? 'directional' : t === 'SpotLight' ? 'spot' : t === 'RectAreaLight' ? 'area' : 'point';
const lightName = l => l.isDirectionalLight ? 'DirectionalLight' : l.isSpotLight ? 'SpotLight' : l.isRectAreaLight ? 'RectAreaLight' : 'PointLight';
const finiteOrNull = v => Number.isFinite(v) ? v : null;      // e.g. OrbitControls.maxDistance is Infinity (= unbounded) -> null in JSON
const userDataOf = o => { const u = {}; for (const k of Object.keys(o.userData)) if (!k.startsWith('phatarian')) u[k] = o.userData[k]; return u; };

/** Scene JSON v3 (export, validation, bundle, import, migration) and whole-scene replacement (Reset / Import) as one undoable command. */
export class SerializationManager {
  constructor(deps) { Object.assign(this, deps); this.pending = null; }

  // ------------------------------------------------------------------ scene state
  captureSceneState() {
    return { roots: this.sceneMgr.roots.slice(), env: this.environment.capture(), renderer: this.rendererMgr.snapshot(), camera: this.cameraMgr.capture(this.orbit), post: this.post.capture() };
  }
  applySceneState(s) {
    for (const r of this.sceneMgr.roots) this.objects.detach(r, true);
    for (const r of s.roots) this.objects.attach(r, null, undefined, true);
    this.environment.applyState(s.env); this.rendererMgr.applySettings(s.renderer); this.post.applyState(s.post ?? []); this.cameraMgr.apply(s.camera, this.orbit);
    this.selection.select(null);
    this.bus.emit('scene:changed'); this.bus.emit('settings:changed');
  }
  #replace(label, after) {
    const before = this.captureSceneState();
    this.history.execute(new Command(label, () => this.applySceneState(after), () => this.applySceneState(before)));
  }
  resetScene() {
    const sphere = this.objects.createPrimitive('sphere', 'Preview_Sphere'), plane = this.objects.createPrimitive('plane', 'Ground_Plane');
    const cur = this.captureSceneState();
    this.#replace('Reset scene', { ...cur, roots: [sphere, plane], camera: { ...cur.camera, position: [5, 3.2, 7], target: [0, 1, 0] } });
    this.selection.select(plane);
  }

  // ------------------------------------------------------------------ export
  #collect() {
    const sm = this.sceneMgr, issues = [], entities = [], mats = new Map(), usedAssets = new Set();
    const visit = (o, parent) => {
      const kind = o.isLight ? 'light' : o.userData.phatarianAssetId ? 'model' : o.userData.phatarianType === 'effect' ? 'effect' : (o.userData.phatarianType && o.userData.phatarianType !== 'model') ? 'primitive' : 'node';
      const e = { uuid: o.uuid, name: o.name, type: o.type, kind, parent: parent ? parent.uuid : null,
        children: o.children.filter(c => !sm.isInternal(c)).map(c => c.uuid),
        transform: { position: o.position.toArray(), rotation: [o.rotation.x, o.rotation.y, o.rotation.z, o.rotation.order], scale: o.scale.toArray() },
        visible: o.visible, locked: !!o.userData.phatarianLocked, userData: normalize(userDataOf(o), `$.entities["${o.name}"].userData`, issues, true) ?? {},
        shadow: { cast: o.castShadow, receive: o.receiveShadow } };
      if (kind === 'model') { e.asset = { assetId: o.userData.phatarianAssetId }; e.modelPath = ''; usedAssets.add(o.userData.phatarianAssetId); if (o.animations?.length) e.clipNames = o.animations.map(a => a.name); }
      if (o.userData.phatarianPath !== undefined && kind !== 'model') {
        let r = parent; while (r && !r.userData.phatarianAssetId) r = r.parent;
        e.modelRoot = r ? r.uuid : o.userData.phatarianModelRoot; e.modelPath = o.userData.phatarianPath;
      }
      if (kind === 'primitive') e.primitive = { type: o.userData.phatarianType };
      if (kind === 'effect') { const fx = o.userData.phatarianEffect; e.effect = { preset: fx.preset, kind: fx.kind, ...(fx.refs ? { refs: fx.refs } : {}), params: fx.params }; }
      if (o.userData.phatarianAnimations?.length) e.animations = o.userData.phatarianAnimations;
      if (o.userData.phatarianClips) e.clips = o.userData.phatarianClips;
      if (o.geometry) e.geometry = kind === 'primitive' ? { type: o.geometry.type, parameters: o.geometry.parameters } : { type: o.geometry.type };
      if (o.isMesh) {
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        e.materials = arr.map((m, slot) => {
          let r = mats.get(m); if (!r) { r = { rec: this.materials.describe(m), slots: [] }; mats.set(m, r); }
          r.slots.push({ entity: o.uuid, slot }); return m.uuid;
        });
        e.materialArray = Array.isArray(o.material);
      }
      if (o.isLight) e.light = { type: lightName(o), color: '#' + o.color.getHexString(), intensity: o.intensity, distance: o.distance ?? null, decay: o.decay ?? null,
        angle: o.angle ?? null, penumbra: o.penumbra ?? null, width: o.width ?? null, height: o.height ?? null,
        target: o.target ? o.target.position.toArray() : null,
        shadow: o.shadow ? { mapSize: [o.shadow.mapSize.width, o.shadow.mapSize.height], bias: o.shadow.bias, normalBias: o.shadow.normalBias, radius: o.shadow.radius } : null };
      entities.push(e);
      for (const c of o.children) if (!sm.isInternal(c)) visit(c, o);
    };
    for (const r of sm.roots) visit(r, null);

    const env = this.environment.snapshot(), assets = [];
    for (const r of mats.values()) {
      for (const t of r.rec.textures) if (t.assetId) usedAssets.add(t.assetId);
      const sh = r.rec.shader; if (sh) { if (sh.vertexAssetId) usedAssets.add(sh.vertexAssetId); if (sh.fragmentAssetId) usedAssets.add(sh.fragmentAssetId); }
    }
    if (env.assetId) usedAssets.add(env.assetId);
    for (const id of usedAssets) {
      const a = this.assets.get(id);
      if (!a) { issues.push({ path: `$.assets["${id}"]`, problem: 'missing asset reference (asset is not in the registry)', fatal: true }); continue; }
      assets.push({ id: a.id, kind: a.kind, fileName: a.fileName, mimeType: a.mimeType, byteLength: a.byteLength, ...(a.libraryId ? { libraryId: a.libraryId } : {}) });
    }
    if (!env.assetId && env.hdriFile) { assets.push({ id: 'missing-hdri', kind: 'hdri', fileName: env.hdriFile, mimeType: '', byteLength: null }); env.assetId = 'missing-hdri'; }

    const cam = this.cameraMgr.camera, oc = this.orbit.controls;
    const doc = { schema: SCENE_SCHEMA, schemaVersion: SCHEMA_VERSION,
      metadata: { application: { name: 'Phatarian Web Lighting Studio', version: APP_VERSION }, engine: { name: 'Three.js', version: `0.${THREE.REVISION}.0` },
        exportedAt: new Date().toISOString(), renderer: { type: 'WebGLRenderer' },
        colorManagement: { enabled: THREE.ColorManagement.enabled, workingColorSpace: THREE.ColorManagement.workingColorSpace, outputColorSpace: this.rendererMgr.renderer.outputColorSpace },
        coordinateSystem: { handedness: 'right', up: '+Y', forward: '-Z' }, units: { length: 'meter', angle: 'radian (environment rotation fields are in degrees)' } },
      assets, environment: env, renderer: this.rendererMgr.snapshot(), postProcess: this.post.capture().map(({ type, enabled, params }) => ({ type, enabled, params })),
      camera: { type: 'PerspectiveCamera', fov: cam.fov, aspect: cam.aspect, near: cam.near, far: cam.far, zoom: cam.zoom, position: cam.position.toArray(),
        rotation: [cam.rotation.x, cam.rotation.y, cam.rotation.z, cam.rotation.order],
        orbit: { target: this.orbit.target.toArray(), enableDamping: oc.enableDamping, dampingFactor: oc.dampingFactor, minDistance: finiteOrNull(oc.minDistance), maxDistance: finiteOrNull(oc.maxDistance),
          minPolarAngle: finiteOrNull(oc.minPolarAngle), maxPolarAngle: finiteOrNull(oc.maxPolarAngle), enablePan: oc.enablePan, enableZoom: oc.enableZoom, enableRotate: oc.enableRotate } },
      materials: [...mats.values()].map(r => ({ ...r.rec, slots: r.slots })), entities };
    return { doc: normalize(doc, '$', issues), issues };
  }
  /** 1 collect -> 2 normalize -> 3 validate -> 4 stringify -> 5 parse-check. The caller downloads only if this returns. */
  #finalize({ doc, issues }) {
    const fatal = issues.filter(i => i.fatal);
    if (fatal.length) throw new ExportError(`Export blocked: ${fatal.slice(0, 3).map(i => `${i.path} ${i.problem}`).join('; ')}${fatal.length > 3 ? ` (+${fatal.length - 3} more)` : ''}`);
    const v = validateDocument(doc);
    if (v.errors.length) throw new ExportError(`Export blocked (schema): ${v.errors.slice(0, 3).join('; ')}`);
    const json = JSON.stringify(doc, null, 2);
    if (!json || json.length < 10) throw new ExportError('Scene data is empty');
    const back = JSON.parse(json), vb = validateDocument(back);
    if (vb.errors.length || back.entities.length !== doc.entities.length || back.materials.length !== doc.materials.length) throw new ExportError('Export blocked: parse-check failed');
    return { json, warnings: issues.filter(i => !i.fatal).map(i => `${i.path}: ${i.problem}`) };
  }
  exportJSON() { return this.#finalize(this.#collect()); }
  buildDocument() { return this.#collect().doc; }
  exportBundle() {
    const c = this.#collect(), files = [];
    c.doc.assets = c.doc.assets.map(a => {
      const e = this.assets.get(a.id); if (!e) return a;
      const path = `assets/${a.id}/${a.fileName}`; files.push({ name: path, data: new Uint8Array(e.bytes) }); return { ...a, path };
    });
    const { json, warnings } = this.#finalize(c);
    return { bytes: zipStore([{ name: 'scene.json', data: new TextEncoder().encode(json) }, ...files]), warnings };
  }

  // ------------------------------------------------------------------ import
  async importText(text) {
    let raw; try { raw = JSON.parse(text); } catch (e) { throw new Error('File is not valid JSON: ' + e.message); }
    return this.importDocument(raw);
  }
  async importBundle(buffer) {
    const files = await unzip(buffer), sceneBytes = files.get('scene.json');
    if (!sceneBytes) throw new Error('Bundle has no scene.json');
    const raw = JSON.parse(new TextDecoder().decode(sceneBytes)), bundleAssets = new Map();
    for (const a of raw.assets || []) { const b = a.path && files.get(a.path); if (b) bundleAssets.set(a.id, { ...a, bytes: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }); }
    return this.importDocument(raw, { bundleAssets });
  }
  /** A shader asset that came from the library: rebuilt from the library's GLSL when the file name matches one of the resource's files. */
  async #libraryAsset(a) {
    const res = this.library?.get(a.libraryId); if (!res || res.type !== 'shader') return null;
    const src = this.library.shaderSource(a.libraryId), role = res.files.fragment === a.fileName ? 'fragment' : res.files.vertex === a.fileName ? 'vertex' : null;
    if (!role || !src[role]) return null;
    return this.assets.registerBytes({ id: a.id, kind: 'shader', fileName: a.fileName, mimeType: a.mimeType, bytes: new TextEncoder().encode(src[role]).buffer, libraryId: a.libraryId });
  }
  async relinkAsset(assetId, file) {
    if (!this.pending) throw new Error('Nothing to relink');
    const rec = this.pending.doc.assets.find(a => a.id === assetId); if (!rec) throw new Error('Unknown asset');
    await this.assets.registerFile(file, rec.kind, assetId);
    return this.importDocument(this.pending.doc, { bundleAssets: this.pending.bundleAssets });
  }
  async importDocument(raw, { bundleAssets } = {}) {
    await this.library?.ready;                                                       // effects / animations / shaders resolve against the library
    const { doc, report } = migrateDocument(raw), v = validateDocument(doc);
    if (v.errors.length) throw new Error(`Invalid scene file: ${v.errors.slice(0, 3).join('; ')}${v.errors.length > 3 ? ` (+${v.errors.length - 3} more)` : ''}`);
    const resolved = new Map();
    for (const a of doc.assets) {
      let entry = this.assets.resolve(a);
      if (!entry && bundleAssets?.has(a.id)) entry = await this.assets.registerBytes({ id: a.id, kind: a.kind, fileName: a.fileName, mimeType: a.mimeType, bytes: bundleAssets.get(a.id).bytes });
      if (!entry && a.kind === 'shader' && a.libraryId) entry = await this.#libraryAsset(a);   // library GLSL is re-linked by id, no file needed
      if (entry) resolved.set(a.id, entry);
      else {
        const users = doc.entities.filter(e => e.asset?.assetId === a.id).map(e => e.name);
        if (doc.environment?.assetId === a.id) users.push('Environment');
        report.missing.push({ id: a.id, kind: a.kind, fileName: a.fileName, byteLength: a.byteLength ?? null, users });
      }
    }
    const built = await this.#build(doc, resolved, report);
    this.pending = report.missing.length ? { doc, bundleAssets } : null;
    this.#replace('Import scene', built);
    this.bus.emit('import:report', report);
    return report;
  }

  async #build(doc, resolved, report) {
    const byUuid = new Map(), modelNodes = new Map(), loaded = [], ents = doc.entities;
    for (const e of ents) {                                                          // pass A: models, primitives, lights
      let obj = null;
      if (e.kind === 'model') {
        const entry = resolved.get(e.asset.assetId); if (!entry) continue;
        const m = await this.assets.instantiateModel(entry.id);
        obj = m.root; modelNodes.set(e.uuid, m.nodes); loaded.push(...m.nodes.values());
        for (const n of m.nodes.values()) n.userData.phatarianModelRoot = e.uuid;
      } else if (e.kind === 'primitive') obj = this.objects.createPrimitive(e.primitive.type, e.name, e.geometry?.parameters || {});
      else if (e.kind === 'light') obj = this.lighting.createLight(lightType(e.light.type), e.name);
      else if (e.kind === 'effect') { try { obj = this.effects.create(e.effect.preset, e.name, e.effect.params, { kind: e.effect.kind, refs: e.effect.refs }); } catch (err) { report.warnings.push(`Effect "${e.name}" could not be restored: ${err.message}`); continue; } }
      else if (e.kind !== 'node') { report.unsupported.push(`Entity "${e.name}" has unsupported kind "${e.kind}"`); continue; }
      if (obj) { obj.uuid = e.uuid; this.#applyEntity(obj, e); byUuid.set(e.uuid, obj); }
    }
    for (const e of ents) {                                                          // pass B: nodes inside models
      if (e.kind !== 'node') continue;
      const nodes = modelNodes.get(e.modelRoot);
      if (!nodes) { if (!ents.some(x => x.uuid === e.modelRoot)) report.warnings.push(`"${e.name}": its source model is not part of this file; skipped`); continue; }
      const obj = nodes.get(e.modelPath);
      if (!obj) { report.warnings.push(`Node "${e.name}" (${e.modelPath}) does not exist in the model file; skipped`); continue; }
      obj.uuid = e.uuid; this.#applyEntity(obj, e); byUuid.set(e.uuid, obj);
    }
    for (const n of loaded) n.removeFromParent();                                    // rebuild the hierarchy exactly as saved
    for (const e of ents) { const o = byUuid.get(e.uuid); if (o) for (const cu of e.children || []) { const c = byUuid.get(cu); if (c) o.add(c); } }
    const skipped = ents.filter(e => !byUuid.has(e.uuid)).length;
    if (skipped && !report.missing.length) report.warnings.push(`${skipped} entities could not be restored`);
    const roots = ents.filter(e => !e.parent && byUuid.has(e.uuid)).map(e => byUuid.get(e.uuid));
    this.#applyMaterials(doc, byUuid, report, resolved);

    const ev = doc.environment || {}, missingEnv = ev.assetId && !resolved.has(ev.assetId);
    const env = { assetId: ev.assetId && resolved.has(ev.assetId) ? resolved.get(ev.assetId).id : null, pendingName: missingEnv ? ev.hdriFile ?? null : null,
      settings: { intensity: num(ev.intensity, 1), rotation: num(ev.rotationDegrees, 0), backgroundStrength: num(ev.backgroundStrength, 1), backgroundBlur: num(ev.backgroundBlur, 0),
        backgroundRotation: num(ev.backgroundRotationDegrees, 0), linkRotation: ev.linkBackgroundRotation ?? true, showBackground: ev.showBackground ?? true } };
    const c = doc.camera, cur = this.cameraMgr.capture(this.orbit);
    const camera = c ? { fov: c.fov, near: c.near, far: c.far, position: c.position, target: c.orbit?.target ?? c.target } : cur;
    return { roots, env, renderer: Object.keys(doc.renderer || {}).length ? doc.renderer : this.rendererMgr.snapshot(), camera, post: doc.postProcess ?? [] };
  }
  #applyEntity(o, e) {
    const t = e.transform;
    o.name = e.name; o.position.fromArray(t.position); o.rotation.set(t.rotation[0], t.rotation[1], t.rotation[2], t.rotation[3] || 'XYZ'); o.scale.fromArray(t.scale);
    o.visible = e.visible !== false; o.userData = { ...o.userData, ...(e.userData || {}), phatarianLocked: !!e.locked };
    o.userData.phatarianAnimations = JSON.parse(JSON.stringify(e.animations ?? [])); if (e.clips) o.userData.phatarianClips = JSON.parse(JSON.stringify(e.clips));
    if (e.shadow) { o.castShadow = !!e.shadow.cast; o.receiveShadow = !!e.shadow.receive; }
    const L = e.light; if (!L || !o.isLight) return;
    o.color.set(L.color); o.intensity = L.intensity;
    for (const k of ['distance', 'decay', 'angle', 'penumbra', 'width', 'height']) if (L[k] !== null && L[k] !== undefined && o[k] !== undefined) o[k] = L[k];
    if (L.target && o.target) o.target.position.fromArray(L.target);
    if (L.shadow && o.shadow) { o.shadow.mapSize.set(...L.shadow.mapSize); o.shadow.bias = L.shadow.bias; o.shadow.normalBias = L.shadow.normalBias; o.shadow.radius = L.shadow.radius; }
  }
  #applyMaterials(doc, byUuid, report, resolved) {
    const claimed = new Map();
    const get = (mesh, slot) => Array.isArray(mesh.material) ? mesh.material[slot] : mesh.material;
    const put = (mesh, slot, m) => { if (Array.isArray(mesh.material)) { const a = mesh.material.slice(); a[slot] = m; mesh.material = a; } else mesh.material = m; };
    for (const rec of doc.materials) {
      if (rec.shader) {
        const fE = resolved.get(rec.shader.fragmentAssetId), vE = rec.shader.vertexAssetId ? resolved.get(rec.shader.vertexAssetId) : null;
        const sl = (rec.slots || []).map(s => ({ mesh: byUuid.get(s.entity), slot: s.slot })).filter(s => s.mesh?.isMesh);
        if (fE && sl.length) { const m = this.shaders.createMaterial({ vertexId: vE?.id ?? null, fragmentId: fE.id, uniforms: rec.shader.uniforms, libraryId: rec.shader.libraryId ?? null, render: rec.shader.render ?? null }); m.uuid = rec.uuid; m.name = rec.name; for (const s of sl) put(s.mesh, s.slot, m); }
        continue;
      }
      const slots = (rec.slots || []).map(s => ({ mesh: byUuid.get(s.entity), slot: s.slot })).filter(s => s.mesh?.isMesh && get(s.mesh, s.slot));
      if (!slots.length) continue;
      let mat = get(slots[0].mesh, slots[0].slot);
      if (claimed.has(mat) && claimed.get(mat) !== rec.uuid) mat = mat.clone();                 // Unique material: own clone, textures stay shared
      claimed.set(mat, rec.uuid);
      for (const s of slots) put(s.mesh, s.slot, mat);                                          // Shared material: one object for every slot
      if (mat.type !== rec.type) report.warnings.push(`Material "${rec.name || rec.uuid}" is ${mat.type} in the model but ${rec.type} in the file; values applied where supported`);
      mat.uuid = rec.uuid; this.materials.restoreDescription(mat, rec);
      for (const tx of rec.textures || []) {
        const uvp = { channel: tx.channel, repeat: tx.scale ?? tx.repeat, offset: tx.offset, rotation: tx.rotation, flipY: tx.flipY, sourceUuid: tx.sourceUuid };
        if (tx.assetId) {                                                                          // user texture: rebuilt from its asset
          const a = resolved.get(tx.assetId);
          if (a) { const t = this.textures.create(a.id, tx.slot, uvp); t.uuid = tx.uuid; mat[tx.slot] = t; mat.needsUpdate = true; }
          continue;
        }
        const t = mat[tx.slot];                                                                    // GLB texture: keep identity and UV edits
        if (t) { t.uuid = tx.uuid; if (tx.sourceUuid && t.source) t.source.uuid = tx.sourceUuid; if (tx.channel !== undefined) t.channel = tx.channel; if (tx.scale ?? tx.repeat) t.repeat.fromArray(tx.scale ?? tx.repeat); if (tx.offset) t.offset.fromArray(tx.offset); if (tx.rotation !== undefined) t.rotation = tx.rotation; }
      }
      this.materials.reapply(mat);                                                                 // maps are in place now: sync channel selection patch
    }
  }
}
