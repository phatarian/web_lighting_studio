import * as THREE from 'three';
import { $, el } from '../utils/Helpers.js';
import { captureEntity, applyEntity } from '../objects/EntityState.js';
import { MaterialPanel } from './MaterialPanel.js';

const D = THREE.MathUtils;
const fmt = v => Number(v).toFixed(3);

/** Context-sensitive property panel. Edits are history commands; transform inputs follow the gizmo in real time without rebuilding the panel. */
export class Inspector {
  #live = [];
  constructor(deps) {
    Object.assign(this, deps);
    this.materialPanel = new MaterialPanel({ materials: deps.materials, bus: deps.bus });
    deps.bus.on('selection:changed', () => this.render());
    deps.bus.on('material:assigned', () => this.render());
    deps.bus.on('transform:changed', () => this.#refreshLive());
  }
  #refreshLive() { for (const l of this.#live) if (l.input !== document.activeElement) l.input.value = fmt(l.get()); }
  #edit(label, sel, mutate) { this.history.change(label, () => captureEntity(sel), s => applyEntity(sel, s), mutate); }

  render() {
    const root = this.root, sel = this.selection.selected;
    this.#live = []; root.replaceChildren();
    if (!sel) { $('inspectorTitle').textContent = 'Inspector'; root.append(el('div', 'small', 'Select an object or light to inspect its properties.')); return; }
    const isLight = sel.isLight;
    $('inspectorTitle').textContent = isLight ? 'Light properties' : 'Object properties';
    root.append(this.#field('Name', sel.name, v => { sel.name = v; }, 'text', undefined, sel));
    root.append(el('div', 'small', `Parent: ${sel.parent === this.sceneMgr.scene ? 'Scene' : sel.parent?.name || '—'}`));
    root.append(this.#vector('Position', sel, () => sel.position.toArray(), (i, v) => sel.position.setComponent(i, v)));
    if (isLight) {
      root.append(this.#row(this.#field('Color', sel.color.getHex(), v => sel.color.set(v), 'color', undefined, sel),
        this.#field('Intensity', sel.intensity, v => sel.intensity = v, 'number', '.1', sel)));
      if (sel.isPointLight || sel.isSpotLight) root.append(this.#row(this.#field('Distance', sel.distance, v => sel.distance = v, 'number', undefined, sel), this.#field('Decay', sel.decay, v => sel.decay = v, 'number', undefined, sel)));
      if (sel.isSpotLight) root.append(this.#row(this.#field('Spot angle (°)', D.radToDeg(sel.angle), v => sel.angle = D.degToRad(v), 'number', undefined, sel), this.#field('Penumbra', sel.penumbra, v => sel.penumbra = v, 'number', undefined, sel)));
      if (sel.isRectAreaLight) {
        root.append(this.#row(this.#field('Width', sel.width, v => sel.width = v, 'number', undefined, sel), this.#field('Height', sel.height, v => sel.height = v, 'number', undefined, sel)));
        root.append(this.#vector('Rotation (°)', sel, () => [D.radToDeg(sel.rotation.x), D.radToDeg(sel.rotation.y), D.radToDeg(sel.rotation.z)], (i, v) => { sel.rotation['xyz'[i]] = D.degToRad(v); }));
      }
      if (sel.target) {                                              // direction comes from the target position, never from rotation
        root.append(this.#vector('Target position', sel, () => sel.target.position.toArray(), (i, v) => sel.target.position.setComponent(i, v)));
        const tg = el('button', 'full' + (this.selection.targetMode ? ' active' : ''), this.selection.targetMode ? 'Gizmo moves: target (click for light)' : 'Move target with gizmo');
        tg.id = 'targetGizmoBtn'; tg.onclick = () => this.selection.setTargetMode(!this.selection.targetMode); root.append(tg);
      }
      if (sel.shadow) root.append(this.#field('Cast shadow', sel.castShadow, v => sel.castShadow = v, 'checkbox', undefined, sel));
    } else {
      root.append(this.#vector('Rotation (°)', sel, () => [D.radToDeg(sel.rotation.x), D.radToDeg(sel.rotation.y), D.radToDeg(sel.rotation.z)], (i, v) => { sel.rotation['xyz'[i]] = D.degToRad(v); }));
      root.append(this.#vector('Scale', sel, () => sel.scale.toArray(), (i, v) => sel.scale.setComponent(i, v)));
      if (sel.userData.phatarianAssetId) {
        const a = this.assets.get(sel.userData.phatarianAssetId);
        root.append(el('div', 'small', `Asset: ${a ? a.fileName : 'missing'} · ${sel.animations?.length || 0} animation clip(s)`));
      }
      const mp = this.materialPanel.render(sel); if (mp) root.append(mp);
    }
    const actions = el('div', 'two-buttons');
    const dup = el('button', '', 'Duplicate'); dup.onclick = () => this.objects.duplicate(sel);
    const del = el('button', 'danger', 'Delete'); del.onclick = () => this.objects.remove(sel);
    actions.append(dup, del); root.append(actions);
  }

  #row(...items) { const r = el('div', 'row'); items.forEach(x => r.append(x)); return r; }
  #field(label, value, onChange, type = 'number', step, sel) {
    const w = el('div', 'field'), input = el('input'); input.type = type;
    if (type === 'color') input.value = '#' + new THREE.Color(value).getHexString(); else if (type === 'checkbox') input.checked = !!value; else input.value = value;
    if (step !== undefined) input.step = step;
    input.onchange = () => {
      const v = type === 'color' || type === 'text' ? input.value : type === 'checkbox' ? input.checked : Number(input.value);
      this.#edit(`Edit ${label}`, sel, () => onChange(v));
    };
    w.append(el('label', '', label), input); return w;
  }
  #vector(title, sel, get, set) {
    const box = el('div'); box.style.margin = '10px 0'; box.append(el('label', '', title));
    const r = el('div', 'row three');
    ['X', 'Y', 'Z'].forEach((axis, i) => {
      const w = el('div'), inp = el('input'); inp.type = 'number'; inp.step = .1; inp.value = fmt(get()[i]);
      inp.onchange = () => this.#edit(title, sel, () => set(i, Number(inp.value) || 0));
      this.#live.push({ input: inp, get: () => get()[i] });
      w.append(el('label', '', axis), inp); r.append(w);
    });
    box.append(r); return box;
  }
}
