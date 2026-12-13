import { ResourceRegistry } from './ResourceRegistry.js';
import { resolveDependencies } from './DependencyResolver.js';
import { TYPE_PLUGINS, pluginFor } from './types/index.js';
import { HttpSource, safeRelPath, extOf } from './sources.js';
import { validate as validateNode, str, int, obj } from './schema.js';
import { satisfies, isVersion, isRange } from './semver.js';
import { hashTexts } from './hash.js';
import { THREE_PIN } from './contracts.js';

export const LIBRARY_SCHEMA = 1;
const entryNode = { type: 'object', additional: true };
export const MANIFEST_SCHEMA = obj({ schemaVersion: int(1, 99), type: str(), resources: { type: 'array', items: entryNode } }, { required: ['schemaVersion', 'type', 'resources'] });
export const PACK_SCHEMA = obj({
  schemaVersion: int(1, 99), id: str({ pattern: /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/ }), name: str({ minLength: 1, maxLength: 80 }), author: str({ minLength: 1, maxLength: 80 }),
  version: str({ check: v => isVersion(v) ? null : 'must be a version such as "1.0.0"' }), description: str({ maxLength: 400 }),
  requires: obj({ app: str({ check: v => isRange(v) ? null : 'must be a version range' }), schema: str({ check: v => isRange(v) ? null : 'must be a version range' }) }, { required: ['app'] }),
  resources: { type: 'array', items: str() }, dependencies: { type: 'array', items: obj({ pack: str(), version: str() }, { required: ['pack'] }) }
}, { required: ['schemaVersion', 'id', 'author', 'version', 'requires', 'resources'] });

/**
 * Plugin-based resource loader. Reads pack.json and one manifest per resource type from a source, loads and validates every
 * listed resource with its type plugin, registers it, then resolves dependencies. A resource that fails is skipped and reported;
 * nothing here can take the Viewer down.
 */
export class LibraryManager {
  constructor({ source = new HttpSource('library/'), bus = null, appVersion, plugins = TYPE_PLUGINS } = {}) {
    Object.assign(this, { source, bus, appVersion, plugins });
    this.registry = new ResourceRegistry(); this.errors = []; this.warnings = []; this.pack = null; this.loaded = false; this.ready = null;
  }
  /** Loads once; later calls return the same promise. Never rejects. */
  load() { return this.ready ??= this.#load().catch(e => { this.errors.push({ id: '(library)', message: String(e?.message ?? e) }); }).finally(() => { this.loaded = true; this.bus?.emit('library:loaded', this.summary()); }); }
  #fail(id, message) { this.errors.push({ id, message }); console.warn(`[library] ${id}: ${message}`); }
  #warn(id, message) { this.warnings.push({ id, message }); }

  async #load() {
    try {
      const pack = JSON.parse(await this.source.text('pack.json')), v = validateNode(pack, PACK_SCHEMA, 'pack.json');
      v.errors.forEach(m => this.#fail('pack.json', m));
      if (!v.errors.length) {
        this.pack = pack;
        if (this.appVersion && !satisfies(this.appVersion, pack.requires.app)) this.#fail('pack.json', `the package needs app ${pack.requires.app} (this is ${this.appVersion})`);
        if (pack.requires.schema && !satisfies(`${LIBRARY_SCHEMA}.0.0`, pack.requires.schema)) this.#fail('pack.json', `the package needs library schema ${pack.requires.schema} (this app reads ${LIBRARY_SCHEMA}.x)`);
        for (const d of pack.dependencies ?? []) this.#warn('pack.json', `pack dependency ${d.pack} ${d.version ?? ''} is not loaded (only one pack is supported in this version)`);
      }
    } catch (e) { this.#warn('pack.json', `not loaded (${e.message})`); }
    if (this.pack && this.errors.some(e => e.id === 'pack.json')) return;       // an incompatible package is not loaded at all
    await Promise.all(this.plugins.map(p => this.#loadType(p)));
    const { problems } = resolveDependencies(this.registry, { appVersion: this.appVersion });
    for (const p of problems) this.#fail(p.id, p.reason);
    if (this.pack) { for (const id of this.pack.resources) if (!this.registry.has(id)) this.#warn('pack.json', `lists ${id}, which was not loaded`); }
    await this.#checkHashes();
  }
  async #loadType(plugin) {
    let manifest;
    try { manifest = JSON.parse(await this.source.text(`${plugin.folder}/manifest.json`)); }
    catch (e) { this.#warn(`${plugin.folder}/manifest.json`, `not loaded (${e.message})`); return; }
    const v = validateNode(manifest, MANIFEST_SCHEMA, `${plugin.folder}/manifest.json`);
    if (v.errors.length) { v.errors.forEach(m => this.#fail(`${plugin.folder}/manifest.json`, m)); return; }
    if (manifest.type !== plugin.type) { this.#fail(`${plugin.folder}/manifest.json`, `type is "${manifest.type}", expected "${plugin.type}"`); return; }
    await Promise.all(manifest.resources.map(entry => this.#loadEntry(plugin, entry)));
  }
  async #loadEntry(plugin, entry) {
    const label = entry?.id ?? '(entry without id)';
    try {
      const rel = plugin.files(entry), texts = {}, files = {};
      for (const [role, path] of Object.entries(rel)) {
        safeRelPath(path);
        if (!plugin.extensions.includes(extOf(path))) throw new Error(`${path}: file type not allowed for ${plugin.type} (allowed: ${plugin.extensions.join(', ')})`);
        texts[role] = await this.source.text(`${plugin.folder}/${path}`); files[role] = path;
      }
      const res = plugin.parse(texts, { name: label, files }), out = plugin.validate(res);
      if (out.errors.length) throw new Error(out.errors.slice(0, 4).join('; ') + (out.errors.length > 4 ? ` (+${out.errors.length - 4} more)` : ''));
      out.warnings.forEach(m => this.#warn(label, m));
      if (res.id !== entry.id) throw new Error(`manifest lists "${entry.id}" but the file declares "${res.id}" (run npm run library)`);
      if (res.version !== entry.version) this.#warn(label, `manifest version ${entry.version} differs from the file (${res.version}); run npm run library`);
      this.registry.register(res, { file: Object.values(files).join(' + '), hash: entry.hash ?? null, texts });
    } catch (e) { this.#fail(label, String(e?.message ?? e)); }
  }
  async #checkHashes() {
    for (const e of this.registry.all()) {
      const t = e.meta.texts; if (!e.meta.hash || !t) continue;
      const h = await hashTexts(Object.keys(t).sort().map(k => t[k]));
      if (h && h !== e.meta.hash) this.#warn(e.res.id, 'changed since the manifest was generated; run npm run library');
      delete e.meta.texts;
    }
  }

  // ------------------------------------------------------------------ queries (available resources only)
  list(type) { return this.registry.list(type); }
  get(id) { return this.registry.get(id); }
  /** id or legacy alias -> resource. */
  find(type, idOrAlias) { return this.registry.find(type, idOrAlias); }
  entry(id) { return this.registry.entry(id); }
  shaderSource(id) { const r = this.registry.get(id); if (!r || r.type !== 'shader') throw new Error(`Shader ${id} is not available in the library`); return r.source; }
  summary() {
    const counts = {}; for (const p of this.plugins) counts[p.type] = this.registry.list(p.type).length;
    return { counts, errors: [...this.errors], warnings: [...this.warnings], pack: this.pack ? { id: this.pack.id, version: this.pack.version } : null, three: THREE_PIN };
  }
}
export { pluginFor };
