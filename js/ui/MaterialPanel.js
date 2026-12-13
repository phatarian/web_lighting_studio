import { el } from '../utils/Helpers.js';
import { MaterialManager } from '../materials/MaterialManager.js';
import { MULT_LIMITS, SLIDER_MAX, multiplierMax, validateMultiplier } from '../materials/MaterialMultiplier.js';
import { CHANNEL_LETTERS, SLOT_CHANNEL } from '../materials/ChannelPatch.js';
import { grid, field, numInput, selectInput, checkInput, colorInput, subhead, tip, uniformCell } from './widgets.js';

const pick = (accept, multiple, cb) => { const i = el('input'); i.type = 'file'; i.accept = accept; i.multiple = !!multiple; i.onchange = () => { if (i.files.length) cb([...i.files]); }; i.click(); };
const clamp01 = v => Math.min(1, Math.max(0, v));
const hex = c => '#' + c.getHexString();
const toJSON = v => v?.isVector2 || v?.isVector3 || v?.isVector4 ? v.toArray() : v;

/**
 * One row per material parameter. `base` is the numeric value (shown while no map is loaded), `mult` the slider that scales how strongly
 * a loaded map acts. `def` is the reset value (the glTF default). `needsMap`: the value has no visible effect until a map is loaded.
 */
const PARAMS = [
  { key: 'base', label: 'Base Color', slot: 'map' },
  { key: 'roughness', label: 'Roughness', slot: 'roughnessMap', mult: 'roughness', base: 'roughness', def: 1, min: 0, max: 1, pbr: true },
  { key: 'metallic', label: 'Metallic', slot: 'metalnessMap', mult: 'metallic', base: 'metalness', def: 0, min: 0, max: 1, pbr: true },
  { key: 'normal', label: 'Normal', slot: 'normalMap', mult: 'normal', def: 1, pbr: true, needsMap: true },
  { key: 'ao', label: 'AO', slot: 'aoMap', mult: 'ao', base: 'aoIntensity', def: 1, min: 0, max: MULT_LIMITS.max, needsMap: true },
  { key: 'emissive', label: 'Emissive', slot: 'emissiveMap', mult: 'emissive', base: 'emissiveIntensity', def: 1, min: 0, max: 100, pbr: true },
  { key: 'alpha', label: 'Alpha', slot: 'alphaMap', mult: 'alpha', base: 'opacity', def: 1, min: 0, max: 1 }
];
const MAP_TIP = {
  map: 'Base Color map. The color picker stays active and tints the map. RGB ignores the map\'s alpha; RGBA uses it as opacity (transparency is switched on).',
  roughnessMap: 'Roughness map. Default channel G (the ORM packing: R = AO, G = roughness, B = metallic).', metalnessMap: 'Metallic map. Default channel B (ORM packing).',
  normalMap: 'Normal map (RGB). Multiplier scales the normal strength on X and Y.', aoMap: 'Ambient occlusion map. Default channel R (ORM packing).',
  emissiveMap: 'Emissive map (RGB, sRGB). The emissive color tints it; a black color is switched to white when the map is loaded.', alphaMap: 'Alpha / opacity map. Default channel G.'
};

/** Material editor for one slot at a time: Shared/Unique, templates, one row per parameter (value, or slider once a map is loaded), per-map texture settings, custom GLSL. */
export class MaterialPanel {
  #choice = new Map();
  constructor({ materials, textures, shaders, templates, library, bus }) { Object.assign(this, { mm: materials, textures, shaders, templates, library, bus }); }

  render(entity) {
    const slots = this.mm.slots(entity); if (!slots.length) return null;
    const wrap = el('div', 'mat-panel'); wrap.append(subhead('MATERIALS', tip('Material slots are read from the model in their original order (basic shapes have one). Pick a slot to edit it. Each parameter has a value; once a map is loaded the value is replaced by a slider that scales the map.')));
    let idx = Math.min(this.#choice.get(entity.uuid) ?? 0, slots.length - 1);
    const body = el('div', 'mat-body'), draw = () => { body.replaceChildren(); this.#material(body, slots[idx], draw, entity); };
    if (slots.length > 1) {
      const sel = el('select', 'mat-slot');
      slots.forEach((s, i) => { const o = el('option', '', `${i + 1}. ${s.mesh.name || 'mesh'} · slot ${s.slot} · ${s.material.name || s.material.type}`); o.value = i; sel.append(o); });
      sel.value = idx; sel.onchange = () => { idx = Number(sel.value); this.#choice.set(entity.uuid, idx); draw(); };
      wrap.append(sel);
    }
    wrap.append(body); draw();
    return wrap;
  }

  #material(body, { mesh, slot, material }, redraw, entity) {
    const mm = this.mm, shader = this.shaders.isShader(material), pbr = MaterialManager.supportsPBR(material), entry = mm.entry(material), uses = mm.usage(material);
    const info = el('div', 'grid'); info.style.gridTemplateColumns = '1fr auto auto';
    const txt = el('div', 'small grow', `${material.type} · ${entry.unique ? 'Unique' : uses > 1 ? `Shared by ${uses} slots` : 'Single user'}`);
    const uniq = el('button', '', 'Make Unique'); uniq.disabled = uses < 2; uniq.dataset.act = 'unique';
    uniq.title = uses < 2 ? 'Only one slot uses this material' : 'Clone the material for this mesh slot only; other meshes keep the original. Textures stay shared.';
    uniq.onclick = () => mm.makeUnique(mesh, slot);
    const glsl = el('button', '', 'GLSL…'); glsl.title = 'Replace ALL material slots of this object with a custom GLSL shader (.frag / .vert / .glsl)'; glsl.dataset.act = 'glsl';
    glsl.onclick = () => pick('.glsl,.frag,.vert,.fs,.vs,.txt', true, files => this.shaders.addFromFiles(files, entity).then(() => this.bus.emit('toast', 'GLSL applied to all material slots')).catch(e => this.bus.emit('toast', 'GLSL: ' + e.message)));
    info.append(txt, uniq, glsl); body.append(info);
    const tpls = this.templates?.list() ?? [];
    if (tpls.length) {
      const sel = selectInput([['', 'Material template…'], ...tpls.map(t => [t.id, t.label])], '', id => {
        const res = this.library.get(id); if (!res) return;
        if (res.shader) this.shaders.addFromLibrary(res.shader, entity, res.uniforms ?? null).then(() => this.bus.emit('toast', `"${res.label}" applied to all material slots`)).catch(e => this.bus.emit('toast', 'Material: ' + e.message));
        else this.templates.applyToSlot(mesh, slot, res);
      });
      sel.id = 'matTemplate'; sel.title = 'Library material templates. A template gives this slot a new material (other slots and objects are not touched; a shader-based template replaces all slots).'; sel.style.width = '100%'; sel.style.marginTop = '3px'; body.append(sel);
    }
    if (shader) { this.#shader(body, material); return; }

    const edit = (label, mutate) => { mm.edit(label, material, mutate); redraw(); };
    for (const d of PARAMS) {
      if (d.pbr && !pbr) continue;
      if (!pbr && !(d.slot in material) && d.key !== 'alpha' && d.key !== 'base') continue;
      this.#row(body, d, { material, mesh, entry, pbr, edit, redraw });
    }
    if (!pbr) body.append(el('div', 'note', `Not available for ${material.type}: roughness, metallic, normal and emissive need MeshStandardMaterial or MeshPhysicalMaterial. The material is left unchanged.`));
    // alpha test / transparency (always visible) and clearcoat (physical only)
    const r3g = grid(2, checkInput('Transparent', material.transparent, v => edit('Edit Transparent', () => { material.transparent = v; })),
      field('Alpha test', numInput(material.alphaTest, { step: .05, min: 0, max: 1, onChange: v => edit('Edit Alpha test', () => { material.alphaTest = clamp01(v); }) }))); r3g.style.marginTop = '5px'; body.append(r3g);
    if (MaterialManager.isPhysical(material)) { const cc = grid(2, field('Clearcoat', numInput(material.clearcoat, { step: .05, min: 0, max: 1, onChange: v => edit('Edit Clearcoat', () => { material.clearcoat = clamp01(v); }) })), field('Coat rough.', numInput(material.clearcoatRoughness, { step: .05, min: 0, max: 1, onChange: v => edit('Edit Clearcoat roughness', () => { material.clearcoatRoughness = clamp01(v); }) }))); cc.style.marginTop = '3px'; body.append(cc); }
    if (pbr && !MaterialManager.isPhysical(material)) { const t = tip('Clearcoat needs MeshPhysicalMaterial. The material type is never converted automatically.'); t.style.marginTop = '2px'; body.append(t); }
    if (pbr) { const eff = el('div', 'small eff'), e = mm.effective(material); eff.textContent = `Effective: R ${e.roughness.toFixed(3)} · M ${e.metalness.toFixed(3)} · N ${e.normalScale.map(v => v.toFixed(2)).join(', ')} · AO ${e.aoIntensity.toFixed(2)} · E ${e.emissiveIntensity.toFixed(2)} · A ${e.opacity.toFixed(2)}`; body.append(eff); }
  }

  /** One parameter: [label] [value | slider] [reset] [Load map] [remove]. Below it, the settings of the loaded map. */
  #row(body, d, { material, mesh, entry, pbr, edit, redraw }) {
    const mm = this.mm, t = material[d.slot], row = el('div', 'prow' + (t && d.mult ? ' has-map' : '')); row.dataset.param = d.key;
    const label = el('span', 'plabel', d.label); label.title = MAP_TIP[d.slot] ?? '';
    const ctl = el('div', 'pctl'), reset = el('button', 'mult-reset', '↺'), load = el('button', 'tex-load', t ? 'Replace' : 'Load map'); load.dataset.slot = d.slot;
    load.onclick = () => pick('image/png,image/jpeg,image/webp', false, ([f]) => this.textures.assign(material, d.slot, f, mesh).catch(e => this.bus.emit('toast', 'Texture: ' + e.message)));
    const tag = (i, p) => { i.dataset.p = p; return i; };

    // ----- the value side
    if (d.key === 'base' || d.key === 'emissive') {
      if (material.color && d.key === 'base') ctl.append(tag(colorInput(hex(material.color), v => edit('Edit Base Color', () => material.color.set(v))), 'color'));
      if (d.key === 'emissive') ctl.append(tag(colorInput(hex(material.emissive), v => edit('Edit Emissive', () => material.emissive.set(v))), 'emissiveColor'));
    }
    if (d.key === 'base') {
      if (t) ctl.append(el('span', 'small', 'tint'));
      reset.onclick = () => edit('Reset Base Color', () => { material.color?.set('#ffffff'); });
      reset.title = 'Reset color to white';
    } else if (!t) {                                                                  // no map: direct value input
      if (d.key === 'normal') ctl.append(tag(numInput(entry.base.normalScale[0], { step: .05, onChange: v => edit('Edit Normal X', () => mm.setBase(material, 'normalScaleX', v)) }), 'normalX'), tag(numInput(entry.base.normalScale[1], { step: .05, onChange: v => edit('Edit Normal Y', () => mm.setBase(material, 'normalScaleY', v)) }), 'normalY'));
      else ctl.append(tag(numInput(entry.base[d.base], { step: d.key === 'emissive' ? .1 : .05, min: d.min, max: d.max, onChange: v => edit(`Edit ${d.label}`, () => {
        const n = Math.min(d.max, Math.max(d.min, v)); mm.setBase(material, d.base, n);
        if (d.key === 'alpha' && n < 1) material.transparent = true;                  // opacity below 1 only shows on a transparent material
      }) }), d.key === 'alpha' ? 'opacity' : d.key));
      reset.onclick = () => edit(`Reset ${d.label}`, () => { if (d.key === 'normal') { mm.setBase(material, 'normalScaleX', d.def); mm.setBase(material, 'normalScaleY', d.def); } else mm.setBase(material, d.base, d.def); mm.setMultiplier(material, d.mult, 1); });
      reset.title = `Reset to default (${d.def})`;
      const m = entry.multipliers[d.mult];
      if (Math.abs(m - 1) > 1e-6) { const chip = el('span', 'mchip', `× ${m.toFixed(2)}`); chip.title = 'A multiplier from an earlier map is still applied'; chip.dataset.mult = d.mult; ctl.append(chip); }
      if (d.needsMap) row.title = 'No visual effect until a map is loaded';
    }
    if (t && d.mult) {                                                                // map loaded: slider multiplier replaces the value input
      const key = d.mult, max = SLIDER_MAX[key], range = el('input'), n = el('input');
      range.type = 'range'; range.min = 0; range.max = max; range.step = .01; range.value = Math.min(entry.multipliers[key], max);
      n.type = 'number'; n.min = 0; n.max = multiplierMax(key); n.step = .01; n.value = entry.multipliers[key].toFixed(2); range.dataset.mult = key; n.dataset.mult = key; n.className = 'mult-num';
      let tx = null;                                                                  // slider drag = one history command
      range.oninput = () => { tx ??= mm.begin(`${d.label} multiplier`, material); const v = Number(range.value); mm.setMultiplier(material, key, v); n.value = v.toFixed(2); if (key === 'alpha' && v < 1) material.transparent = true; };
      range.onchange = () => { tx?.commit(); tx = null; redraw(); };
      n.onchange = () => {
        const v = validateMultiplier(n.value, key);
        if (v === null) { this.bus.emit('toast', `Invalid ${d.label} multiplier: enter a number from 0 to ${multiplierMax(key)}`); n.value = entry.multipliers[key].toFixed(2); return; }
        edit(`${d.label} multiplier`, () => { mm.setMultiplier(material, key, v); if (key === 'alpha' && v < 1) material.transparent = true; });
      };
      ctl.append(range, n);
      reset.onclick = () => edit(`Reset ${d.label} multiplier`, () => mm.resetMultiplier(material, key));
      reset.title = `Reset ${d.label} multiplier to 1.00`;
    }
    row.append(label, ctl, reset, load);
    if (t) { const rm = el('button', 'danger tex-remove', '✕'); rm.dataset.slot = d.slot; rm.title = 'Remove map'; rm.onclick = () => this.textures.remove(material, d.slot, mesh); row.append(rm); } else row.append(el('span'));
    body.append(row);
    if (t) this.#mapSettings(body, d, t, material, mesh, edit);
  }

  /** UV channel, channel selection, scale, offset and rotation of one loaded map. */
  #mapSettings(body, d, t, material, mesh, edit) {
    const mm = this.mm, entry = mm.entry(material), ed = (label, mutate) => this.textures.edit(label, material, t, mutate), ch = this.textures.channels(mesh), box = el('div', 'tex-uv'); box.dataset.slot = d.slot;
    const uv = ch.length > 1 ? Object.assign(selectInput(ch.map(c => [c, `UV${c}`]), t.channel, v => ed('Texture UV channel', () => { t.channel = Number(v); })), { className: 'tex-ch' }) : el('span', 'u', `UV${t.channel}`);
    const key = SLOT_CHANNEL[d.slot];
    let chSel;
    if (d.slot === 'map') chSel = selectInput([['rgb', 'RGB'], ['rgba', 'RGBA']], entry.channels.baseAlpha, v => edit('Base color channels', () => { mm.setChannel(material, 'baseAlpha', v); if (v === 'rgba') material.transparent = true; }));
    else if (key) chSel = selectInput(CHANNEL_LETTERS.map(c => [c, c.toUpperCase()]), entry.channels[key], v => edit(`${d.label} channel`, () => mm.setChannel(material, key, v)));
    else chSel = el('span', 'u', 'RGB');
    if (chSel.tagName === 'SELECT') chSel.className = 'tex-chan';
    const cell = (v, title, f) => { const i = numInput(v, { step: .1, onChange: n => ed('Texture UV', () => f(n)) }); i.title = title; return i; };
    box.append(el('div', 'tex-name', t.name || 'texture'),
      grid(3, field('UV', uv), field('Channel', chSel), field('Rotation', cell(t.rotation, 'Rotation (rad)', n => { t.rotation = n; }))),
      grid(4, field('Scale U', cell(t.repeat.x, 'Scale U', n => { t.repeat.x = n; })), field('Scale V', cell(t.repeat.y, 'Scale V', n => { t.repeat.y = n; })),
        field('Offset U', cell(t.offset.x, 'Offset U', n => { t.offset.x = n; })), field('Offset V', cell(t.offset.y, 'Offset V', n => { t.offset.y = n; }))));
    box.title = 'UV channel · channel read from the map · Scale U/V (tiling; use -1 to mirror) · Offset U/V · Rotation in radians';
    body.append(box);
  }

  #shader(body, material) {
    const sh = this.shaders, spec = material.userData.phatarianShader, A = sh.assets;
    body.append(subhead('CUSTOM GLSL', tip('Fragment and vertex shader are kept as assets. Contract surface@1: uniform float uTime (seconds); the default vertex shader provides varyings vUv, vNormal (view space), vWorldPosition, vViewPosition (view space). Other uniforms you declare (float, int, bool, vec2/3/4) appear below. The shader sits on every material slot of this object. GLSL compile errors are reported in a toast and the console.')));
    body.append(el('div', 'small', `${spec.libraryId ? `Library: ${spec.libraryId} · ` : ''}Fragment: ${A.get(spec.fragmentId)?.fileName ?? '—'} · Vertex: ${spec.vertexId ? A.get(spec.vertexId)?.fileName : 'default'}`));
    const edit = mutate => this.mm.history.change('Edit uniform', () => sh.uniformState(material), s => sh.applyUniforms(material, s), mutate);
    const g = el('div', 'grid g2');
    for (const [name, type] of Object.entries(spec.types)) g.append(uniformCell(name, type, toJSON(material.uniforms[name].value), v => edit(() => sh.applyUniformValues(material, { [name]: v }))));
    body.append(g);
  }
}
