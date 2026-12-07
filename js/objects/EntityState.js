/** JSON-safe snapshot of an entity's editable state (transform, visibility, lock, light properties). Used by history. */
export function captureEntity(o) {
  const s = { name: o.name, visible: o.visible, locked: !!o.userData.phatarianLocked,
    p: o.position.toArray(), r: [o.rotation.x, o.rotation.y, o.rotation.z, o.rotation.order], s: o.scale.toArray() };
  s.anim = { layers: JSON.parse(JSON.stringify(o.userData.phatarianAnimations ?? [])), clips: o.userData.phatarianClips ? JSON.parse(JSON.stringify(o.userData.phatarianClips)) : null };
  if (o.isLight) s.light = { color: o.color.getHex(), intensity: o.intensity, distance: o.distance, decay: o.decay, angle: o.angle,
    penumbra: o.penumbra, width: o.width, height: o.height, castShadow: o.castShadow, target: o.target?.position.toArray() };
  return s;
}
export function applyEntity(o, s) {
  o.name = s.name; o.visible = s.visible; o.userData.phatarianLocked = s.locked;
  o.position.fromArray(s.p); o.rotation.set(s.r[0], s.r[1], s.r[2], s.r[3]); o.scale.fromArray(s.s);
  if (s.anim) { o.userData.phatarianAnimations = JSON.parse(JSON.stringify(s.anim.layers)); if (s.anim.clips) o.userData.phatarianClips = JSON.parse(JSON.stringify(s.anim.clips)); else delete o.userData.phatarianClips; }
  const L = s.light;
  if (L && o.isLight) {
    o.color.setHex(L.color); o.intensity = L.intensity; o.castShadow = !!L.castShadow;
    for (const k of ['distance', 'decay', 'angle', 'penumbra', 'width', 'height']) if (L[k] !== undefined && o[k] !== undefined) o[k] = L[k];
    if (L.target && o.target) o.target.position.fromArray(L.target);
  }
}
