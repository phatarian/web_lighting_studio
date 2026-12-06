import { el } from '../utils/Helpers.js';
import { MaterialManager } from '../materials/MaterialManager.js';
import { MULT_KEYS, MULT_LIMITS, validateMultiplier } from '../materials/MaterialMultiplier.js';

const LABELS = { roughness: 'Roughness', metallic: 'Metallic', normal: 'Normal' };

/** Material editor inside the Inspector: slot picker, Shared/Unique, base properties, texture list, Material Multiplier. */
export class MaterialPanel {
  #choice = new Map();
  constructor({ materials, bus }) { this.mm = materials; this.bus = bus; }

  render(entity) {
    const slots = this.mm.slots(entity); if (!slots.length) return null;
    const wrap = el('div', 'mat-panel'); wrap.append(el('label', 'subhead', 'MATERIALS'));
    let idx = Math.min(this.#choice.get(entity.uuid) ?? 0, slots.length - 1);
    const body = el('div', 'mat-body'), draw = () => { body.replaceChildren(); this.#material(body, slots[idx], draw); };
    if (slots.length > 1) {
      const sel = el('select', 'mat-slot');
      slots.forEach((s, i) => { const o = el('option', '', `${s.mesh.name || 'mesh'} · slot ${s.slot} · ${s.material.name || s.material.type}`); o.value = i; sel.append(o); });
      sel.value = idx; sel.onchange = () => { idx = Number(sel.value); this.#choice.set(entity.uuid, idx); draw(); };
      wrap.append(sel);
    }
    wrap.append(body); draw();
    return wrap;
  }

  #material(body, { mesh, slot, material }, redraw) {
    const mm = this.mm, pbr = MaterialManager.supportsPBR(material), entry = mm.entry(material), uses = mm.usage(material);
    const info = el('div', 'small', `${material.type} · ${entry.unique ? 'Unique' : uses > 1 ? `Shared by ${uses} slots` : 'Single user'}`);
    const uniq = el('button', 'full', 'Make Unique (this slot only)'); uniq.disabled = uses < 2;
    uniq.title = uses < 2 ? 'Only one slot uses this material' : 'Clone the material for this mesh slot; other meshes keep the original';
    uniq.onclick = () => mm.makeUnique(mesh, slot);
    body.append(info, uniq);

    const edit = (label, mutate) => { mm.edit(label, material, mutate); redraw(); };
    const num = (label, get, set, step = .01, min, max) => {
      const w = el('div', 'field'), i = el('input'); i.type = 'number'; i.step = step; i.value = Number(get()).toFixed(3);
      if (min !== undefined) i.min = min; if (max !== undefined) i.max = max;
      i.onchange = () => { const v = Number(i.value); if (!Number.isFinite(v)) { i.value = Number(get()).toFixed(3); return; } edit(`Edit ${label}`, () => set(v)); };
      w.append(el('label', '', label), i); return w;
    };
    const row = (...c) => { const r = el('div', 'row'); c.forEach(x => r.append(x)); return r; };
    const color = (label, get, set) => {
      const w = el('div', 'field'), i = el('input'); i.type = 'color'; i.value = '#' + get().getHexString();
      i.onchange = () => edit(`Edit ${label}`, () => set(i.value)); w.append(el('label', '', label), i); return w;
    };

    if (material.color) body.append(row(color('Base color', () => material.color, v => material.color.set(v)),
      num('Opacity', () => material.opacity, v => { material.opacity = Math.min(1, Math.max(0, v)); }, .05, 0, 1)));
    if (pbr) {
      body.append(row(num('Base roughness', () => entry.base.roughness, v => mm.setBase(material, 'roughness', Math.min(1, Math.max(0, v))), .05, 0, 1),
        num('Base metalness', () => entry.base.metalness, v => mm.setBase(material, 'metalness', Math.min(1, Math.max(0, v))), .05, 0, 1)));
      body.append(row(num('Normal scale X', () => entry.base.normalScale[0], v => mm.setBase(material, 'normalScaleX', v), .05),
        num('Normal scale Y', () => entry.base.normalScale[1], v => mm.setBase(material, 'normalScaleY', v), .05)));
      body.append(row(color('Emissive', () => material.emissive, v => material.emissive.set(v)), num('Emissive int.', () => material.emissiveIntensity, v => { material.emissiveIntensity = Math.max(0, v); }, .1, 0)));
    }
    const tr = el('label', 'checkline'), tc = el('input'); tc.type = 'checkbox'; tc.checked = material.transparent; tc.onchange = () => edit('Edit Transparent', () => { material.transparent = tc.checked; });
    tr.append(tc, 'Transparent'); body.append(tr);
    body.append(row(num('Alpha test', () => material.alphaTest, v => { material.alphaTest = Math.min(1, Math.max(0, v)); }, .05, 0, 1)));
    if (MaterialManager.isPhysical(material)) body.append(row(num('Clearcoat', () => material.clearcoat, v => { material.clearcoat = Math.min(1, Math.max(0, v)); }, .05, 0, 1),
      num('Clearcoat rough.', () => material.clearcoatRoughness, v => { material.clearcoatRoughness = Math.min(1, Math.max(0, v)); }, .05, 0, 1)));
    else if (pbr) body.append(el('div', 'small', 'Clearcoat needs MeshPhysicalMaterial (not converted automatically).'));

    this.#textures(body, material);
    this.#multipliers(body, material, pbr, redraw);
  }

  #textures(body, material) {
    const slots = Object.entries({ map: 'Base color', normalMap: 'Normal', roughnessMap: 'Roughness', metalnessMap: 'Metalness', emissiveMap: 'Emissive', aoMap: 'AO', alphaMap: 'Alpha' })
      .filter(([k]) => material[k]);
    if (!slots.length) { body.append(el('div', 'small', 'Textures: none')); return; }
    const box = el('div', 'tex-list'); box.append(el('label', '', 'Textures (read-only)'));
    for (const [k, label] of slots) { const t = material[k]; box.append(el('div', 'small', `${label}: ${t.name || 'texture'} · ${t.colorSpace || 'no-color-space'}`)); }
    body.append(box);
  }

  #multipliers(body, material, pbr, redraw) {
    const mm = this.mm, box = el('div', 'mult-box'); box.append(el('label', 'subhead', 'MATERIAL MULTIPLIER'));
    if (!pbr) { box.append(el('div', 'note', `Not available for ${material.type}: multipliers need MeshStandardMaterial or MeshPhysicalMaterial. The material is left unchanged.`)); body.append(box); return; }
    const entry = mm.entry(material), maps = MaterialManager.hasMaps(material);
    const eff = el('div', 'small eff'), showEff = () => { const e = mm.effective(material); eff.textContent = `Effective: roughness ${e.roughness.toFixed(3)} · metalness ${e.metalness.toFixed(3)} · normalScale ${e.normalScale.map(v => v.toFixed(2)).join(', ')}`; };
    for (const key of MULT_KEYS) {
      const r = el('div', 'mult-row'), range = el('input'), n = el('input'), reset = el('button', 'mult-reset', '↺');
      range.type = 'range'; range.min = MULT_LIMITS.min; range.max = MULT_LIMITS.sliderMax; range.step = .01; range.value = Math.min(entry.multipliers[key], MULT_LIMITS.sliderMax);
      n.type = 'number'; n.min = MULT_LIMITS.min; n.max = MULT_LIMITS.max; n.step = .01; n.value = entry.multipliers[key].toFixed(2);
      reset.title = `Reset ${LABELS[key]} multiplier to 1.00`;
      range.dataset.mult = key; n.dataset.mult = key;
      let tx = null;                                              // slider drag = one history command
      range.oninput = () => { tx ??= mm.begin(`${LABELS[key]} multiplier`, material); const v = Number(range.value); mm.setMultiplier(material, key, v); n.value = v.toFixed(2); showEff(); };
      range.onchange = () => { tx?.commit(); tx = null; };
      n.onchange = () => {
        const v = validateMultiplier(n.value);
        if (v === null) { this.bus.emit('toast', `Invalid ${LABELS[key]} multiplier: enter a number from ${MULT_LIMITS.min} to ${MULT_LIMITS.max}`); n.value = entry.multipliers[key].toFixed(2); return; }
        mm.edit(`${LABELS[key]} multiplier`, material, () => mm.setMultiplier(material, key, v));
        range.value = Math.min(v, MULT_LIMITS.sliderMax); n.value = v.toFixed(2); showEff();
      };
      reset.onclick = () => { mm.edit(`Reset ${LABELS[key]} multiplier`, material, () => mm.resetMultiplier(material, key)); redraw(); };
      r.append(el('span', 'mult-label', LABELS[key]), range, n, reset); box.append(r);
    }
    const all = el('button', 'full', 'Reset All'); all.onclick = () => { mm.edit('Reset all multipliers', material, () => mm.resetMultiplier(material, 'all')); redraw(); };
    box.append(all, eff);
    if (!maps.normal) box.append(el('div', 'note', 'This material has no normal map: the Normal multiplier has no visual effect.'));
    if (maps.roughness || maps.metalness) box.append(el('div', 'note', 'Roughness/metalness maps: the multiplier scales the material factor, not each texture pixel.'));
    showEff(); body.append(box);
  }
}
