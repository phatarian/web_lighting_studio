import { satisfies } from './semver.js';
import { pluginFor } from './types/index.js';
import { allDeps } from './types/common.js';

/** Dependencies of one resource as [{ id, version?, type? }]: declared "dependencies" plus every reference the type plugin finds. */
export function dependenciesOf(res) {
  const plugin = pluginFor(res.type), refs = plugin?.refsOf?.(res) ?? [], typeOf = new Map(refs.map(r => [r.id, r.type]));
  return allDeps(res, refs).map(d => { const id = d.id ?? d; return { id, ...(d.version ? { version: d.version } : {}), ...(typeOf.has(id) ? { type: typeOf.get(id) } : {}) }; });
}

/**
 * Checks, before anything is used, that every dependency exists, has the expected type and a compatible version, that the app
 * version satisfies "requires", and that the graph has no cycles. Resources that fail (or depend on one that fails) are marked
 * unavailable with a reason; everything else keeps working. Returns { order, problems } (order = dependencies first).
 */
export function resolveDependencies(registry, { appVersion } = {}) {
  const problems = [], order = [], state = new Map();
  const fail = (id, reason) => { if (!registry.entry(id)?.reasons.includes(reason)) { registry.markUnavailable(id, reason); problems.push({ id, reason }); } };
  const visit = (id, stack) => {
    const st = state.get(id);
    if (st === 1) return;
    if (st === 0) { const cyc = [...stack.slice(stack.indexOf(id)), id]; for (const c of cyc) fail(c, `dependency cycle: ${cyc.join(' -> ')}`); return; }
    state.set(id, 0); stack.push(id);
    const e = registry.entry(id), res = e.res;
    if (appVersion && res.requires?.app && !satisfies(appVersion, res.requires.app)) fail(id, `needs app ${res.requires.app} (this is ${appVersion})`);
    for (const dep of dependenciesOf(res)) {
      const t = registry.entry(dep.id);
      if (!t) { fail(id, `missing dependency ${dep.id}`); continue; }
      if (dep.type && t.res.type !== dep.type) fail(id, `${dep.id} is ${/^[aeiou]/.test(t.res.type) ? 'an' : 'a'} ${t.res.type}, expected ${/^[aeiou]/.test(dep.type) ? 'an' : 'a'} ${dep.type}`);
      if (dep.version && !satisfies(t.res.version, dep.version)) fail(id, `${dep.id}@${t.res.version} does not satisfy ${dep.version}`);
      visit(dep.id, stack);
      if (!registry.entry(dep.id).available) fail(id, `dependency ${dep.id} is unavailable`);
    }
    const plugin = pluginFor(res.type);
    for (const m of plugin?.checkRefs?.(res, rid => registry.entry(rid)?.res) ?? []) fail(id, m);
    stack.pop(); state.set(id, 1); order.push(id);
  };
  for (const e of registry.all()) visit(e.res.id, []);
  return { order: order.filter(id => registry.entry(id).available), problems };
}
