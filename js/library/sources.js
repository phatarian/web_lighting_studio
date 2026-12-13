/**
 * Where library files come from. The loader only talks to a "source", so the same code can read the shipped /library folder
 * over HTTP today and the contents of a ZIP package later (a ZIP source simply exposes the unzipped files as a Map).
 */
export const LIMITS = { maxFileBytes: 1024 * 1024, maxFiles: 2000 };

/** Rejects absolute paths, drive letters, backslashes, "." / ".." segments and control characters (path traversal protection). */
export function safeRelPath(p) {
  if (typeof p !== 'string' || !p || p.length > 200) throw new Error('invalid path');
  if (/[\\\u0000-\u001f]/.test(p) || p.startsWith('/') || /^[a-zA-Z]:/.test(p) || p.includes('//')) throw new Error(`unsafe path "${p}"`);
  for (const seg of p.split('/')) if (seg === '' || seg === '.' || seg === '..') throw new Error(`unsafe path "${p}"`);
  return p;
}
export const extOf = p => { const m = /(\.[A-Za-z0-9]+)$/.exec(p); return m ? m[1].toLowerCase() : ''; };

export class HttpSource {
  constructor(base = 'library/') { this.base = base.endsWith('/') ? base : base + '/'; this.kind = 'http'; }
  async text(path) {
    safeRelPath(path);
    const res = await fetch(this.base + path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const len = Number(res.headers.get('content-length')); if (len > LIMITS.maxFileBytes) throw new Error(`${path}: file is larger than ${LIMITS.maxFileBytes} bytes`);
    const t = await res.text(); if (t.length > LIMITS.maxFileBytes) throw new Error(`${path}: file is larger than ${LIMITS.maxFileBytes} bytes`);
    return t;
  }
}
/** In-memory source: { 'pack.json': '...', 'effect/manifest.json': '...' } (tests, and the future ZIP importer). */
export class MemorySource {
  constructor(files) { this.files = files instanceof Map ? files : new Map(Object.entries(files)); this.kind = 'memory'; }
  async text(path) {
    safeRelPath(path);
    if (!this.files.has(path)) throw new Error(`${path}: not found`);
    const v = this.files.get(path), t = typeof v === 'string' ? v : new TextDecoder().decode(v);
    if (t.length > LIMITS.maxFileBytes) throw new Error(`${path}: file is larger than ${LIMITS.maxFileBytes} bytes`);
    return t;
  }
  list() { return [...this.files.keys()]; }
}
