import * as THREE from 'three';
import { SCENE_SCHEMA, SCHEMA_VERSION } from '../utils/Validation.js';

const gen = () => THREE.MathUtils.generateUUID();
const PRIMS = ['sphere', 'cube', 'torus', 'plane'];

/** Brings an older scene document to the current schema. Returns { doc, report }; anything that cannot be carried over is reported. */
export function migrateDocument(doc) {
  const report = { warnings: [], unsupported: [], missing: [] };
  if (!doc || doc.schema !== SCENE_SCHEMA) throw new Error('This is not a Phatarian scene JSON');
  const major = parseInt(String(doc.schemaVersion).split('.')[0], 10);
  if (major === 3) return { doc, report };
  if (doc.schemaVersion === '2.0.0') return { doc: migrateV2(doc, report), report };
  throw new Error(`Unsupported schema version ${doc.schemaVersion} (this app reads 2.0.0 and ${SCHEMA_VERSION})`);
}

function migrateV2(d, report) {
  const entities = [], materials = [], assets = [];
  for (const l of d.lights || []) {
    entities.push({ uuid: gen(), name: l.name, type: l.type, kind: 'light', parent: null, children: [],
      transform: { position: l.position, rotation: [...(l.rotation || [0, 0, 0]), 'XYZ'], scale: [1, 1, 1] },
      visible: l.visible !== false, locked: !!l.userData?.phatarianLocked, userData: {}, shadow: { cast: !!l.castShadow, receive: false },
      light: { type: l.type, color: l.color, intensity: l.intensity, distance: l.distance ?? null, decay: l.decay ?? null, angle: l.angle ?? null,
        penumbra: l.penumbra ?? null, width: l.width ?? null, height: l.height ?? null, shadow: l.shadow ?? null, target: l.target ?? null } });
  }
  for (const o of d.objects || []) {
    if (!PRIMS.includes(o.kind)) { report.unsupported.push(`Imported model "${o.name}" cannot be restored: schema 2.0.0 stores no asset reference for it`); continue; }
    const uuid = gen(), matUuid = gen(), md = Array.isArray(o.material) ? o.material[0] : o.material;
    materials.push({ uuid: matUuid, type: 'MeshStandardMaterial', name: '', baseProperties: { roughness: md?.roughness ?? .5, metalness: md?.metalness ?? .5, normalScale: [1, 1] },
      multipliers: { roughness: 1, metallic: 1, normal: 1 }, effectiveProperties: null, props: { color: md?.color ? '#' + md.color : null, opacity: md?.opacity, transparent: md?.transparent },
      textures: [], sharing: { mode: 'shared', uniqueOf: null }, slots: [{ entity: uuid, slot: 0 }] });
    entities.push({ uuid, name: o.name, type: o.objectType || 'Mesh', kind: 'primitive', primitive: { type: o.kind }, parent: null, children: [],
      transform: { position: o.position, rotation: [...o.rotation, 'XYZ'], scale: o.scale }, visible: o.visible !== false, locked: !!o.userData?.phatarianLocked,
      userData: {}, geometry: { type: o.geometry, parameters: {} }, materials: [matUuid], shadow: { cast: !!o.castShadow, receive: !!o.receiveShadow } });
  }
  const e = d.environment || {};
  if (e.hdriFile) assets.push({ id: 'legacy-hdri', kind: 'hdri', fileName: e.hdriFile, mimeType: '', byteLength: null });
  report.warnings.push('Migrated from schema 2.0.0');
  return { schema: SCENE_SCHEMA, schemaVersion: SCHEMA_VERSION, metadata: { migratedFrom: '2.0.0', exportedAt: d.exportedAt }, assets, materials, entities,
    environment: { assetId: e.hdriFile ? 'legacy-hdri' : null, hdriFile: e.hdriFile ?? null, intensity: e.intensity, rotationDegrees: e.rotationDegrees,
      backgroundStrength: e.backgroundStrength, backgroundBlur: e.backgroundBlur, backgroundRotationDegrees: e.rotationDegrees, linkBackgroundRotation: true, showBackground: e.showBackground },
    renderer: d.renderer || {}, camera: d.camera || null };
}
