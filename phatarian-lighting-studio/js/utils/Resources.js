/** Resource bookkeeping: dispose geometry/material/texture only when nothing in the scene still uses it. */
export function collectResources(root, set = new Set()) {
  root.traverse(o => {
    if (o.geometry) set.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      set.add(m);
      for (const v of Object.values(m)) if (v && v.isTexture) set.add(v);
    }
  });
  return set;
}
export function disposeUnused(obj, scene) {
  const used = collectResources(scene);
  for (const r of collectResources(obj)) if (!used.has(r)) r.dispose();
}
