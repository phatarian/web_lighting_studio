import { $, el } from '../utils/Helpers.js';
import { captureEntity, applyEntity } from '../objects/EntityState.js';

const typeLabel = o => o.isDirectionalLight ? 'DIR' : o.isPointLight ? 'POINT' : o.isSpotLight ? 'SPOT' : o.isRectAreaLight ? 'AREA'
  : o.userData.phatarianAssetId ? 'MODEL' : o.userData.phatarianType && o.userData.phatarianType !== 'model' ? o.userData.phatarianType.toUpperCase()
  : o.isBone ? 'BONE' : o.isMesh ? 'MESH' : o.isGroup ? 'GROUP' : o.isCamera ? 'CAM' : 'NODE';

/** Scene Outliner: LIGHTS / OBJECTS groups with the full hierarchy, expand/collapse, select, rename, visibility, lock, delete, drag-to-reparent. */
export class Outliner {
  #open = new Map([['LIGHTS', true], ['OBJECTS', true]]);
  #expanded = new Map();
  #dragged = null;
  constructor({ root, sceneMgr, selection, history, objects, bus }) {
    Object.assign(this, { root, sceneMgr, selection, history, objects, bus });
    bus.on('scene:changed', () => this.render());
    bus.on('selection:changed', obj => { for (let n = obj?.parent; n && n !== sceneMgr.scene; n = n.parent) this.#expanded.set(n.uuid, true); this.render(); });
    $('outlinerExpand').onclick = () => { this.#open.set('LIGHTS', true); this.#open.set('OBJECTS', true); sceneMgr.eachEntity(o => { if (o.children.length) this.#expanded.set(o.uuid, true); }); this.render(); };
    $('outlinerCollapse').onclick = () => { this.#open.set('LIGHTS', false); this.#open.set('OBJECTS', false); sceneMgr.eachEntity(o => this.#expanded.set(o.uuid, false)); this.render(); };
    this.render();
  }
  render() {
    const sm = this.sceneMgr;
    this.root.replaceChildren(this.#group('LIGHTS', sm.lights, '☼'), this.#group('OBJECTS', sm.objects, '▧'));
    let n = 0; sm.eachEntity(() => n++);
    $('lightCount').textContent = `${sm.lights.length} lights`;
    $('sceneStats').textContent = `${sm.objects.length} objects · ${sm.lights.length} lights`;
  }
  #group(title, items, icon) {
    const details = el('details', 'outliner-group'); details.open = this.#open.get(title);
    details.addEventListener('toggle', () => this.#open.set(title, details.open));
    const summary = el('summary', '', title); summary.append(el('span', 'group-count', String(items.length))); details.append(summary);
    if (title === 'OBJECTS') {                                    // dropping on the header moves an item back to the scene root
      summary.ondragover = e => { if (this.#dragged) { e.preventDefault(); summary.classList.add('drop'); } };
      summary.ondragleave = () => summary.classList.remove('drop');
      summary.ondrop = e => { e.preventDefault(); summary.classList.remove('drop'); if (this.#dragged) this.objects.reparent(this.#dragged, null); this.#dragged = null; };
    }
    if (!items.length) details.append(el('div', 'outliner-empty', 'Empty'));
    for (const o of items) this.#node(details, o, icon, 0);
    return details;
  }
  #node(container, obj, icon, depth) {
    const kids = obj.children.filter(c => !this.sceneMgr.isInternal(c));
    const expanded = kids.length && (this.#expanded.has(obj.uuid) ? this.#expanded.get(obj.uuid) : depth < 1);
    container.append(this.#item(obj, icon, depth, kids.length, expanded));
    if (expanded) for (const c of kids) this.#node(container, c, c.isLight ? '☼' : c.isMesh ? '▧' : '◇', depth + 1);
  }
  #edit(label, obj, mutate) { this.history.change(label, () => captureEntity(obj), s => applyEntity(obj, s), mutate); }
  #item(obj, icon, depth, kidCount, expanded) {
    const { selection } = this;
    const item = el('div', 'outliner-item' + (selection.selected === obj ? ' selected' : '')); item.title = obj.name; item.style.paddingLeft = `${17 + depth * 14}px`;
    const exp = el('button', 'outliner-expander', kidCount ? (expanded ? '▾' : '▸') : ''); exp.disabled = !kidCount;
    exp.onclick = e => { e.stopPropagation(); this.#expanded.set(obj.uuid, !expanded); this.render(); };
    item.append(exp, el('span', 'outliner-icon', icon));
    const name = el('span', 'outliner-name', obj.name);
    name.ondblclick = e => {
      e.stopPropagation();
      const next = window.prompt('Rename item', obj.name);
      if (next && next.trim()) this.#edit('Rename', obj, () => { obj.name = next.trim(); });
    };
    item.append(name, el('span', 'outliner-type', typeLabel(obj)));
    item.append(this.#action(obj.visible ? '◉' : '○', obj.visible ? 'Hide item' : 'Show item', !obj.visible, () => this.#edit('Toggle visibility', obj, () => { obj.visible = !obj.visible; })));
    const locked = !!obj.userData.phatarianLocked;
    item.append(this.#action(locked ? '🔒' : '🔓', locked ? 'Unlock selection' : 'Lock selection', !locked, () => {
      this.#edit('Toggle lock', obj, () => { obj.userData.phatarianLocked = !obj.userData.phatarianLocked; });
      if (selection.selected === obj && obj.userData.phatarianLocked) selection.select(null);
    }));
    item.append(this.#action('×', 'Delete item', false, () => this.objects.remove(obj)));
    item.onclick = () => selection.select(obj);
    if (!obj.isLight) {                                           // drag an item onto another to make it a child
      item.draggable = true;
      item.ondragstart = e => { this.#dragged = obj; e.dataTransfer.setData('text/plain', obj.uuid); e.dataTransfer.effectAllowed = 'move'; };
      item.ondragend = () => { this.#dragged = null; };
      item.ondragover = e => { const d = this.#dragged; if (d && d !== obj && !this.sceneMgr.isDescendant(obj, d) && d.parent !== obj) { e.preventDefault(); item.classList.add('drop'); } };
      item.ondragleave = () => item.classList.remove('drop');
      item.ondrop = e => { e.preventDefault(); e.stopPropagation(); item.classList.remove('drop'); if (this.#dragged) this.objects.reparent(this.#dragged, obj); this.#dragged = null; };
    }
    return item;
  }
  #action(text, title, off, handler) {
    const b = el('button', 'outliner-action' + (off ? ' off' : ''), text); b.title = title;
    b.onclick = e => { e.stopPropagation(); handler(); };
    return b;
  }
}
