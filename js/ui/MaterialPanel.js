import { el } from '../utils/Helpers.js';
import { MaterialManager } from '../materials/MaterialManager.js';
import { TEXTURE_SLOT_DEFS } from '../materials/TextureManager.js';
import { MULT_KEYS, MULT_LIMITS, validateMultiplier } from '../materials/MaterialMultiplier.js';
import { grid, field, numInput, selectInput, checkInput, colorInput, subhead, tip } from './widgets.js';

const LABELS = { roughness: 'Roughness', metallic: 'Metallic', normal: 'Normal' };
const pick = (accept, multiple, cb) => { const i = el('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.onchange = () => { if (i.files.length) cb([...i.files]); }; i.click(); };

/** Compact material editor: slot picker, Shared/Unique, base values, textures (add/replace/remove, UV channel + transform), Multiplier, custom GLSL. */
export class MaterialPanel {
  #choice = new Map();
  constructor({ materials, textures, shaders, bus }) { Object.assign(this, { mm: materials, textures, shaders, bus }); }

  render(entity) {
    const slots = this.mm.slots(entity); if (!slots.length) return null;
    const wrap = el('div', 'mat-panel'); wrap.append(subhead('MATERIALS'));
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
    const mm = this.mm, shader = this.shaders.isShader(material), pbr = MaterialManager.supportsPBR(material), entry = mm.entry(material), uses = mm.usage(material);
    const info = el('div', 'grid'); info.style.gridTemplateColumns = '1fr auto auto';
    const txt = el('div', 'small grow', `${material.type} · ${entry.unique ? 'Unique' : uses > 1 ? `Shared by ${uses} slots` : 'Single user'}`);
    const uniq = el('button', '', 'Make Unique'); uniq.disabled = uses < 2; uniq.dataset.act = 'unique';
    uniq.title = uses < 2 ? 'Only one slot uses this material' : 'Clone the material for this mesh slot only; other meshes keep the original. Textures stay shared.';
    uniq.onclick = () => mm.makeUnique(mesh, slot);
    const glsl = el('button', '', 'GLSL…'); glsl.title = 'Apply a custom GLSL shader to this material slot (.frag / .vert / .glsl)'; glsl.dataset.act = 'glsl';
    glsl.onclick = () => pick('.glsl,.frag,.vert,.fs,.vs,.txt', true, files => this.shaders.applyToSlot(mesh, slot, files).catch(e => this.bus.emit('toast', 'GLSL: ' + e.message)));
    info.append(txt, uniq, glsl); body.append(info);
    if (shader) { this.#shader(body, material); return; }

    const edit = (label, mutate) => { mm.edit(label, material, mutate); redraw(); };
    const num = (label, get, set, step, min, max) => field(label, numInput(get(), { step, min, max, onChange: v => edit(`Edit ${label}`, () => set(v)) }));
    const clamp01 = v => Math.min(1, Math.max(0, v));
    const row1 = [];
    if (material.color) row1.push(field('Base color', colorInput('#' + material.color.getHexString(), v => edit('Edit Base color', () => material.color.set(v)))));
    row1.push(num('Opacity', () => material.opacity, v => { material.opacity = clamp01(v); }, .05, 0, 1));
    if (pbr) row1.push(num('Base roughness', () => entry.base.roughness, v => mm.setBase(material, 'roughness', clamp01(v)), .05, 0, 1), num('Base metalness', () => entry.base.metalness, v => mm.setBase(material, 'metalness', clamp01(v)), .05, 0, 1));
    body.append(grid(4, ...row1));
    if (pbr) body.append(grid(4, num('Normal scale X', () => entry.base.normalScale[0], v => mm.setBase(material, 'normalScaleX', v), .05), num('Normal scale Y', () => entry.base.normalScale[1], v => mm.setBase(material, 'normalScaleY', v), .05),
      field('Emissive', colorInput('#' + material.emissive.getHexString(), v => edit('Edit Emissive', () => material.emissive.set(v)))), num('Emissive int.', () => material.emissiveIntensity, v => { material.emissiveIntensity = Math.max(0, v); }, .1, 0)));
    const r3 = [checkInput('Transparent', material.transparent, v => edit('Edit Transparent', () => { material.transparent = v; })), num('Alpha test', () => material.alphaTest, v => { material.alphaTest = clamp01(v); }, .05, 0, 1)];
    if (MaterialManager.isPhysical(material)) r3.push(num('Clearcoat', () => material.clearcoat, v => { material.clearcoat = clamp01(v); }, .05, 0, 1), num('Clearcoat rough.', () => material.clearcoatRoughness, v => { material.clearcoatRoughness = clamp01(v); }, .05, 0, 1));
    const r3g = grid(4, ...r3); r3g.style.marginTop = '3px'; body.append(r3g);
    if (pbr && !MaterialManager.isPhysical(material)) { const t = tip('Clearcoat needs MeshPhysicalMaterial. The material type is never converted automatically.'); t.style.marginTop = '2px'; body.append(t); }
    this.#textures(body, material, mesh, pbr);
    this.#multipliers(body, material, pbr, redraw);
  }

  #textures(body, material, mesh, pbr) {
    const defs = TEXTURE_SLOT_DEFS.filter(d => d.slot in material || (pbr && d.slot !== 'alphaMap'));
    body.append(subhead('TEXTURES', tip('Load an image (PNG / JPG / WebP) into a slot, replace it or remove it (✕). Images are kept in the asset registry and travel in Export Bundle. Colour space is chosen per slot (sRGB for Base color / Emissive, linear for the rest). UV: channel (uv, uv1, uv2, uv3 — the choice appears only when the mesh has several), R = repeat, O = offset, ∠ = rotation in radians, Y↕ = flip Y (glTF textures are not flipped).')));
    for (const d of defs) {
      const t = material[d.slot], row = el('div', 'tex-row');
      row.append(el('span', 'small', d.label), el('span', 'tname', t ? (t.name || 'texture') : '—'));
      const load = el('button', 'tex-load', t ? 'Replace' : 'Load'); load.dataset.slot = d.slot;
      load.onclick = () => pick('image/png,image/jpeg,image/webp', false, ([f]) => this.textures.assign(material, d.slot, f, mesh).catch(e => this.bus.emit('toast', 'Texture: ' + e.message)));
      row.append(load);
      if (t) { const rm = el('button', 'danger tex-remove', '✕'); rm.dataset.slot = d.slot; rm.title = 'Remove texture'; rm.onclick = () => this.textures.remove(material, d.slot, mesh); row.append(rm); } else row.append(el('span'));
      body.append(row);
      if (!t) continue;
      const ed = (label, mutate) => this.textures.edit(label, material, t, mutate), ch = this.textures.channels(mesh), uv = el('div', 'tex-uv');
      uv.append(ch.length > 1 ? Object.assign(selectInput(ch.map(c => [c, `UV${c}`]), t.channel, v => ed('Texture UV channel', () => { t.channel = Number(v); })), { className: 'tex-ch' }) : el('span', 'u', `UV${t.channel}`));
      const cell = (v, title, f) => { const i = numInput(v, { step: .1, onChange: n => ed('Texture UV', () => f(n)) }); i.title = title; return i; };
      uv.append(cell(t.repeat.x, 'Repeat U', n => { t.repeat.x = n; }), cell(t.repeat.y, 'Repeat V', n => { t.repeat.y = n; }), cell(t.offset.x, 'Offset U', n => { t.offset.x = n; }), cell(t.offset.y, 'Offset V', n => { t.offset.y = n; }), cell(t.rotation, 'Rotation (rad)', n => { t.rotation = n; }));
      const fl = el('label', 'check'), fc = el('input'); fc.type = 'checkbox'; fc.checked = t.flipY; fc.title = 'Flip Y'; fc.onchange = () => ed('Texture flip Y', () => { t.flipY = fc.checked; }); fl.append(fc, 'Y↕'); uv.append(fl);
      body.append(uv);
    }
  }

  #multipliers(body, material, pbr, redraw) {
    const mm = this.mm, box = el('div', 'mult-box');
    if (!pbr) { box.append(subhead('MATERIAL MULTIPLIER')); box.append(el('div', 'note', `Not available for ${material.type}: multipliers need MeshStandardMaterial or MeshPhysicalMaterial. The material is left unchanged.`)); body.append(box); return; }
    const entry = mm.entry(material), maps = MaterialManager.hasMaps(material), tips = ['Final = clamp(base × multiplier); Normal = base × multiplier on X and Y. Range 0–10. Calculated from the base values, never from an already-modified value.'];
    if (!maps.normal) tips.push('This material has no normal map: the Normal multiplier has no visual effect.');
    if (maps.roughness || maps.metalness) tips.push('Roughness/metalness maps: the multiplier scales the material factor, not each texture pixel.');
    const all = el('button', '', 'Reset All'); all.onclick = () => { mm.edit('Reset all multipliers', material, () => mm.resetMultiplier(material, 'all')); redraw(); };
    const head = subhead('MATERIAL MULTIPLIER', tip(tips.join(' '))); head.append(el('span', 'grow'), all); box.append(head);
    const eff = el('div', 'small eff'), showEff = () => { const e = mm.effective(material); eff.textContent = `Effective: R ${e.roughness.toFixed(3)} · M ${e.metalness.toFixed(3)} · N ${e.normalScale.map(v => v.toFixed(2)).join(', ')}`; };
    for (const key of MULT_KEYS) {
      const r = el('div', 'mult-row'), range = el('input'), n = el('input'), reset = el('button', 'mult-reset', '↺');
      range.type = 'range'; range.min = MULT_LIMITS.min; range.max = MULT_LIMITS.sliderMax; range.step = .01; range.value = Math.min(entry.multipliers[key], MULT_LIMITS.sliderMax);
      n.type = 'number'; n.min = MULT_LIMITS.min; n.max = MULT_LIMITS.max; n.step = .01; n.value = entry.multipliers[key].toFixed(2);
      reset.title = `Reset ${LABELS[key]} multiplier to 1.00`; range.dataset.mult = key; n.dataset.mult = key;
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
    box.append(eff); showEff(); body.append(box);
  }

  #shader(body, material) {
    const sh = this.shaders, spec = material.userData.phatarianShader, A = sh.assets;
    body.append(subhead('CUSTOM GLSL', tip('Fragment and vertex shader are kept as assets. Built-ins: uniform float uTime (seconds); the default vertex shader provides varyings vUv, vNormal, vWorldPosition. Other uniforms you declare (float, int, bool, vec2/3/4) appear below. GLSL compile errors are reported in a toast and the console.')));
    body.append(el('div', 'small', `Fragment: ${A.get(spec.fragmentId)?.fileName ?? '—'} · Vertex: ${spec.vertexId ? A.get(spec.vertexId)?.fileName : 'default'}`));
    const edit = (mutate) => this.mm.history.change('Edit uniform', () => sh.uniformState(material), s => sh.applyUniforms(material, s), mutate);
    const g = el('div', 'grid g2');
    for (const [name, type] of Object.entries(spec.types)) {
      const u = material.uniforms[name], cell = el('div', 'f'); cell.append(el('label', '', `${name} (${type})`));
      if (type === 'bool') { const c = el('input'); c.type = 'checkbox'; c.checked = u.value; c.onchange = () => edit(() => { u.value = c.checked; }); cell.append(c); }
      else if (type === 'float' || type === 'int') cell.append(numInput(u.value, { step: type === 'int' ? 1 : .1, onChange: v => edit(() => { u.value = type === 'int' ? Math.round(v) : v; }) }));
      else {
        const comps = u.value.toArray(), row = el('div', 'grid'); row.style.gridTemplateColumns = `repeat(${comps.length}, 1fr)`;
        comps.forEach((c, i) => row.append(numInput(c, { step: .1, onChange: v => edit(() => { const a = u.value.toArray(); a[i] = v; u.value.fromArray(a); }) })));
        cell.append(row);
        if (type === 'vec3' && /colou?r|tint/i.test(name)) {
          const hex = '#' + comps.map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
          cell.append(colorInput(hex, v => edit(() => u.value.set(parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255))));
        }
      }
      g.append(cell);
    }
    body.append(g);
  }
}
