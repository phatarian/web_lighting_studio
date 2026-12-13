/** Registered resources by id (with type aliases for legacy short names). The registry only stores; loading and validation happen elsewhere. */
export class ResourceRegistry {
  #byId = new Map(); #alias = new Map();
  register(res, meta = {}) {
    if (this.#byId.has(res.id)) throw new Error(`duplicate resource id "${res.id}" (already registered from ${this.#byId.get(res.id).meta.file ?? 'another file'})`);
    const entry = { res, meta, available: true, reasons: [] }; this.#byId.set(res.id, entry);
    for (const a of res.aliases ?? []) { const k = `${res.type}:${a}`; if (!this.#alias.has(k)) this.#alias.set(k, res.id); }
    return entry;
  }
  has(id) { return this.#byId.has(id); }
  entry(id) { return this.#byId.get(id) ?? null; }
  /** Available resource by id (or null). */
  get(id) { const e = this.#byId.get(id); return e && e.available ? e.res : null; }
  /** Id or legacy alias ("spin") -> id, for resources of one type. */
  idOf(type, idOrAlias) { if (this.#byId.get(idOrAlias)?.res.type === type) return idOrAlias; return this.#alias.get(`${type}:${idOrAlias}`) ?? null; }
  find(type, idOrAlias) { const id = this.idOf(type, idOrAlias); return id ? this.get(id) : null; }
  all() { return [...this.#byId.values()]; }
  list(type, { includeUnavailable = false } = {}) {
    return this.all().filter(e => (!type || e.res.type === type) && (includeUnavailable || e.available)).map(e => e.res)
      .sort((a, b) => (a.order ?? 1e6) - (b.order ?? 1e6) || a.label.localeCompare(b.label));
  }
  markUnavailable(id, reason) { const e = this.#byId.get(id); if (e) { e.available = false; e.reasons.push(reason); } }
}
