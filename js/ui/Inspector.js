import * as THREE from 'three';
import { $, el } from '../utils/Helpers.js';
import { captureEntity, applyEntity } from '../objects/EntityState.js';
import { MaterialPanel } from './MaterialPanel.js';
import { EffectPanel } from './EffectPanel.js';
import { AnimationPanel } from './AnimationPanel.js';
import { grid, field, numInput, checkInput, colorInput } from './widgets.js';

const D = THREE.MathUtils;
const fmt = v => Number(v).toFixed(3);

/** Compact, context-sensitive property panel. Edits are history commands; transform inputs follow the gizmo in real time. */
export class Inspector {
  #live = [];
  constructor(deps) {
    Object.assign(this, deps);
    this.materialPanel = new MaterialPanel({ materials: deps.materials, textures: deps.textures, shaders: deps.shaders, templates: deps.materialTemplates, library: deps.library, bus: deps.bus });
    this.effectPanel = new EffectPanel({ effects: deps.effects, history: deps.history });
    this.animationPanel = new AnimationPanel({ animations: deps.animations, library: deps.library, history: deps.history, bus: deps.bus });
    deps.bus.on('selection:changed', () => this.render());
    deps.bus.on('material:assigned', () => this.render());
    deps.bus.on('library:loaded', () => this.render());
    deps.bus.on('transform:changed', () => this.#refreshLive());
  }
  #refreshLive() { for (const l of this.#live) if (l.input !== document.activeElement) l.input.value = fmt(l.get()); }
  #edit(label, sel, mutate) { this.history.change(label, () => captureEntity(sel), s => applyEntity(sel, s), mutate); }

  render() {
    const root = this.root, sel = this.selection.selected;
    this.#live = []; root.replaceChildren();
    if (!sel) { $('inspectorTitle').textContent = 'Inspector'; root.append(el('div', 'small', 'Select an object or light to inspect its properties.')); return; }
    const isLight = sel.isLight, isFx = this.effects.isEffect(sel);
    $('inspectorTitle').textContent = isLight ? 'Light properties' : 'Object properties';
    const head = el('div', 'entity-head'); head.append(el('span', 'entity-name', sel.name), el('span', 'pill', isFx ? 'EFFECT' : sel.type), el('span', 'grow small', `Parent: ${sel.parent === this.sceneMgr.scene ? 'Scene' : sel.parent?.name || '—'}`));
    root.append(head);
    root.append(this.#vector('Position', sel, () => sel.position.toArray(), (i, v) => sel.position.setComponent(i, v)));
    if (isLight) {
      root.append(grid(2, this.#color('Color', sel.color.getHex(), v => sel.color.set(v), sel), this.#num('Intensity', sel.intensity, v => sel.intensity = v, .1, sel)));
      if (sel.isPointLight || sel.isSpotLight) root.append(grid(2, this.#num('Distance', sel.distance, v => sel.distance = v, 1, sel), this.#num('Decay', sel.decay, v => sel.decay = v, .1, sel)));
      if (sel.isSpotLight) root.append(grid(2, this.#num('Spot angle (°)', D.radToDeg(sel.angle), v => sel.angle = D.degToRad(v), 1, sel), this.#num('Penumbra', sel.penumbra, v => sel.penumbra = v, .05, sel)));
      if (sel.isRectAreaLight) {
        root.append(grid(2, this.#num('Width', sel.width, v => sel.width = v, .1, sel), this.#num('Height', sel.height, v => sel.height = v, .1, sel)));
        root.append(this.#vector('Rotation (°)', sel, () => [D.radToDeg(sel.rotation.x), D.radToDeg(sel.rotation.y), D.radToDeg(sel.rotation.z)], (i, v) => { sel.rotation['xyz'[i]] = D.degToRad(v); }));
      }
      if (sel.target) {                                              // direction comes from the target position, never from rotation
        root.append(this.#vector('Target position', sel, () => sel.target.position.toArray(), (i, v) => sel.target.position.setComponent(i, v)));
        const tg = el('button', 'full' + (this.selection.targetMode ? ' active' : ''), this.selection.targetMode ? 'Gizmo moves: target (click for light)' : 'Move target with gizmo');
        tg.id = 'targetGizmoBtn'; tg.onclick = () => this.selection.setTargetMode(!this.selection.targetMode); root.append(tg);
      }
      if (sel.shadow) { const c = checkInput('Cast shadow', sel.castShadow, v => this.#edit('Edit Cast shadow', sel, () => sel.castShadow = v)); root.append(c); }
    } else {
      root.append(this.#vector('Rotation (°)', sel, () => [D.radToDeg(sel.rotation.x), D.radToDeg(sel.rotation.y), D.radToDeg(sel.rotation.z)], (i, v) => { sel.rotation['xyz'[i]] = D.degToRad(v); }));
      root.append(this.#vector('Scale', sel, () => sel.scale.toArray(), (i, v) => sel.scale.setComponent(i, v)));
      if (sel.userData.phatarianAssetId) { const a = this.assets.get(sel.userData.phatarianAssetId); root.append(el('div', 'small', `Asset: ${a ? a.fileName : 'missing'} · ${sel.animations?.length || 0} clip(s)`)); }
    }
    root.append(this.animationPanel.render(sel));
    if (isFx) root.append(this.effectPanel.render(sel));
    else if (!isLight) { const mp = this.materialPanel.render(sel); if (mp) root.append(mp); }
    const actions = el('div', 'two-buttons');
    const dup = el('button', '', 'Duplicate'); dup.onclick = () => this.objects.duplicate(sel);
    const del = el('button', 'danger', 'Delete'); del.onclick = () => this.objects.remove(sel);
    actions.append(dup, del); root.append(actions);
  }
  #num(label, value, onChange, step, sel) { const i = numInput(value, { step, onChange: v => this.#edit(`Edit ${label}`, sel, () => onChange(v)) }); return field(label, i); }
  #color(label, value, onChange, sel) { return field(label, colorInput('#' + new THREE.Color(value).getHexString(), v => this.#edit(`Edit ${label}`, sel, () => onChange(v)))); }
  #vector(title, sel, get, set) {
    const row = el('div', 'row three vec'), lab = el('label', '', title); lab.title = title; row.append(lab);
    [0, 1, 2].forEach(i => {
      const inp = el('input'); inp.type = 'number'; inp.step = .1; inp.title = 'XYZ'[i]; inp.value = fmt(get()[i]);
      inp.onchange = () => this.#edit(title, sel, () => set(i, Number(inp.value) || 0));
      this.#live.push({ input: inp, get: () => get()[i] }); row.append(inp);
    });
    return row;
  }
}
