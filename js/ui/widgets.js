import { el } from '../utils/Helpers.js';

/** Small DOM builders shared by the compact panels. */
export const tip = text => { const e = el('span', 'tip', 'ⓘ'); e.dataset.tip = text; return e; };
export function grid(cols, ...kids) { const g = el('div', `grid g${cols}`); kids.forEach(k => k && g.append(k)); return g; }
export function subhead(text, ...extras) { const h = el('div', 'subhead', text); extras.forEach(x => x && h.append(x)); return h; }
export function field(label, input) { const f = el('div', 'f field'); f.title = label; f.append(el('label', '', label), input); return f; }
export function numInput(value, { step = .1, min, max, onChange, digits = 3 } = {}) {
  const i = el('input'); i.type = 'number'; i.step = step; i.value = Number.isFinite(+value) ? Number(value).toFixed(digits).replace(/\.?0+$/, '') || '0' : '0';
  if (min !== undefined) i.min = min; if (max !== undefined) i.max = max;
  if (onChange) i.onchange = () => { const v = Number(i.value); if (Number.isFinite(v)) onChange(v, i); };
  return i;
}
export function selectInput(options, value, onChange) {
  const s = el('select'); for (const [v, t] of options) { const o = el('option', '', t); o.value = v; s.append(o); }
  s.value = value; if (onChange) s.onchange = () => onChange(s.value); return s;
}
export function checkInput(label, checked, onChange) {
  const l = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = !!checked; c.onchange = () => onChange(c.checked); l.append(c, label); return l;
}
export function colorInput(hex, onChange) { const i = el('input'); i.type = 'color'; i.value = hex; i.onchange = () => onChange(i.value); return i; }
export const UNIFORM_DEFAULT = { float: 1, int: 1, bool: false, vec2: [1, 1], vec3: [1, 1, 1], vec4: [1, 1, 1, 1] };
/** Editor cell for one GLSL uniform. `value` is plain JSON (number | boolean | number[]); `set(next)` receives the new plain value. */
export function uniformCell(name, type, value, set) {
  const cell = el('div', 'f'); cell.append(el('label', '', `${name} (${type})`));
  if (type === 'bool') { const c = el('input'); c.type = 'checkbox'; c.checked = !!value; c.onchange = () => set(c.checked); cell.append(c); }
  else if (type === 'float' || type === 'int') cell.append(numInput(value, { step: type === 'int' ? 1 : .1, onChange: v => set(type === 'int' ? Math.round(v) : v) }));
  else {
    const comps = [].concat(value), row = el('div', 'grid'); row.style.gridTemplateColumns = `repeat(${comps.length}, 1fr)`;
    comps.forEach((c, i) => row.append(numInput(c, { step: .1, onChange: v => { const a = [...comps]; a[i] = v; set(a); } })));
    cell.append(row);
    if (type === 'vec3' && /colou?r|tint/i.test(name)) {
      const hex = '#' + comps.map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
      cell.append(colorInput(hex, v => set([parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255])));
    }
  }
  return cell;
}
