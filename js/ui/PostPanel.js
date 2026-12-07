import { $, el } from '../utils/Helpers.js';
import { POST_TYPES } from '../core/PostProcessManager.js';
import { field, numInput, selectInput, checkInput } from './widgets.js';

/** Post Process section (left column): stack of effects with enable, reorder, remove and parameters. Every change is a history command. */
export class PostPanel {
  constructor({ root, post, history, selection, bus }) {
    Object.assign(this, { root, post, history, selection, bus });
    this.edit = (label, mutate) => history.change(label, () => post.capture(), s => post.applyState(s), mutate);
    $('postAdd').onchange = () => {
      const t = $('postAdd').value; $('postAdd').value = ''; if (!t) return;
      if (t === 'aa' && post.stack.some(s => s.type === 'aa')) { bus.emit('toast', 'Only one anti-aliasing effect can be used'); return; }
      this.edit(`Add ${POST_TYPES[t].label}`, () => post.addType(t)); this.render();
    };
    bus.on('history:applied', () => this.render()); bus.on('settings:changed', () => this.render());
    this.render();
  }
  render() {
    this.root.replaceChildren();
    this.post.stack.forEach((it, i) => {
      const def = POST_TYPES[it.type], card = el('div', 'card' + (it.enabled ? '' : ' off')), top = el('div', 'card-head');
      card.dataset.post = it.type;
      const on = checkInput('', it.enabled, v => { this.edit('Toggle effect', () => this.post.setEnabled(i, v)); this.render(); });
      const up = el('button', '', '▲'), dn = el('button', '', '▼'), rm = el('button', 'danger', '✕');
      up.title = 'Move up'; dn.title = 'Move down'; rm.title = 'Remove';
      up.onclick = () => { this.edit('Reorder effect', () => this.post.move(i, -1)); this.render(); };
      dn.onclick = () => { this.edit('Reorder effect', () => this.post.move(i, 1)); this.render(); };
      rm.onclick = () => { this.edit('Remove effect', () => this.post.removeAt(i)); this.render(); };
      top.append(on, el('span', 'title', def.label), up, dn, rm); card.append(top);
      const g = el('div', 'grid g3');
      for (const [k, label, min, max, step] of def.fields) {
        const inp = numInput(it.params[k], { step, min, max, digits: 4, onChange: v => this.edit('Edit effect', () => this.post.setParam(i, k, Math.min(max, Math.max(min, v)))) });
        inp.dataset.k = k; g.append(field(label, inp));
      }
      for (const [k, label] of def.checks || []) g.append(checkInput(label, it.params[k], v => this.edit('Edit effect', () => this.post.setParam(i, k, v))));
      for (const [k, label, opts] of def.selects || []) g.append(field(label, selectInput(opts, it.params[k], v => { this.edit('Edit effect', () => this.post.setParam(i, k, v)); this.render(); })));
      if (it.type === 'dof') {
        const b = el('button', '', 'Focus on selection'); b.dataset.k = 'focusBtn'; b.style.gridColumn = '1 / -1';
        b.onclick = () => { const d = this.post.focusDistance(this.selection.selected); this.edit('Depth of Field focus', () => this.post.setParam(i, 'focus', Math.max(.1, +d.toFixed(2)))); this.render(); };
        g.append(b);
      }
      card.append(g); this.root.append(card);
    });
  }
}
