export class Command {
  constructor(label, doFn, undoFn, disposeFn) { Object.assign(this, { label, doFn, undoFn, disposeFn }); }
  do() { this.doFn(); }
  undo() { this.undoFn(); }
  dispose() { this.disposeFn?.(); }
}

/**
 * Command-based Undo/Redo. Commands hold live references (objects, materials, assets), so Undo/Redo never
 * reloads or rebuilds anything. Continuous edits (gizmo drag, sliders) are transactions: begin() captures the
 * state at interaction start, commit() pushes ONE command if the state changed.
 */
export class HistoryManager {
  constructor({ bus, max = 100 }) { this.bus = bus; this.max = max; this.undoStack = []; this.redoStack = []; }
  get undoCount() { return this.undoStack.length; }
  get redoCount() { return this.redoStack.length; }

  execute(cmd) { cmd.do(); this.#push(cmd); }
  push(cmd) { this.#push(cmd); }
  #push(cmd) {
    this.undoStack.push(cmd);
    for (const c of this.redoStack) c.dispose();
    this.redoStack.length = 0;
    if (this.undoStack.length > this.max) this.undoStack.shift().dispose();
    this.bus.emit('history:changed'); this.bus.emit('scene:changed');
  }

  begin(label, getState, applyState) {
    const before = JSON.stringify(getState());
    return { commit: () => {
      const after = JSON.stringify(getState());
      if (after === before) return false;
      const b = JSON.parse(before), a = JSON.parse(after);
      this.#push(new Command(label, () => applyState(a), () => applyState(b)));
      return true;
    } };
  }
  change(label, getState, applyState, mutate) { const tx = this.begin(label, getState, applyState); mutate(); return tx.commit(); }

  undo() {
    const c = this.undoStack.pop(); if (!c) return false;
    c.undo(); this.redoStack.push(c); this.#applied(`Undo: ${c.label}`); return true;
  }
  redo() {
    const c = this.redoStack.pop(); if (!c) return false;
    c.do(); this.undoStack.push(c); this.#applied(`Redo: ${c.label}`); return true;
  }
  #applied(msg) {
    this.bus.emit('history:changed'); this.bus.emit('scene:changed'); this.bus.emit('history:applied'); this.bus.emit('toast', msg);
  }
}
