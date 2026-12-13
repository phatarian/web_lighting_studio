/** Minimal semantic-version helpers (x.y.z only). Used by the runtime loader and by the CI/build tool, so it must stay DOM-free. */
const VER = /^(\d+)\.(\d+)\.(\d+)$/;
export const parseVersion = v => { const m = VER.exec(String(v ?? '').trim()); return m ? [+m[1], +m[2], +m[3]] : null; };
export const isVersion = v => !!parseVersion(v);
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b); if (!x || !y) return NaN;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}
const partial = s => { const m = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(s); return m ? [+m[1], m[2] === undefined ? null : +m[2], m[3] === undefined ? null : +m[3]] : null; };
const full = p => [p[0], p[1] ?? 0, p[2] ?? 0];
const cmp = (v, w) => { for (let i = 0; i < 3; i++) if (v[i] !== w[i]) return v[i] < w[i] ? -1 : 1; return 0; };

function termOk(v, term) {
  const m = /^(>=|<=|>|<|=|\^|~)?(.+)$/.exec(term); if (!m) return false;
  const p = partial(m[2]); if (!p) return false; const f = full(p);
  switch (m[1]) {
    case '>=': return cmp(v, f) >= 0;
    case '>': return cmp(v, f) > 0;
    case '<=': return cmp(v, f) <= 0;
    case '<': return cmp(v, f) < 0;
    case '^': { const hi = f[0] > 0 ? [f[0] + 1, 0, 0] : f[1] > 0 ? [0, f[1] + 1, 0] : [0, 0, f[2] + 1]; return cmp(v, f) >= 0 && cmp(v, hi) < 0; }
    case '~': return cmp(v, f) >= 0 && cmp(v, [f[0], f[1] + 1, 0]) < 0;
    default: return p.every((x, i) => x === null || x === v[i]);       // "1", "1.2" or "1.2.3" = prefix / exact match
  }
}
/** Valid range syntax: "*", or space-separated terms: >=1.2.0 <2.0.0, ^1.2, ~1.2.3, 1.2.3 ... (no space after the operator). */
export function isRange(range) {
  const r = String(range ?? '').trim(); if (r === '*' || r === '') return true;
  return r.split(/\s+/).every(t => { const m = /^(>=|<=|>|<|=|\^|~)?(.+)$/.exec(t); return !!m && !!partial(m[2]); });
}
export function satisfies(version, range) {
  const v = parseVersion(version); if (!v) return false;
  const r = String(range ?? '*').trim(); if (r === '*' || r === '') return true;
  return r.split(/\s+/).every(t => termOk(v, t));
}
