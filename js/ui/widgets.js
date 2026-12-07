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
