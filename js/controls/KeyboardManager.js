/** Global shortcuts: Q/W/E/R tools, F focus, Delete/Backspace, Ctrl/Cmd+Z (undo), Ctrl/Cmd+Shift+Z or Ctrl+Y (redo). */
export class KeyboardManager {
  constructor({ history, selection, objects, transform, focus }) {
    window.addEventListener('keydown', e => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? history.redo() : history.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); history.redo(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection.selected) { e.preventDefault(); objects.remove(selection.selected); }
        return;
      }
      if (mod || e.altKey) return;
      if (k === 'q') transform.setTool('select');
      if (k === 'w') transform.setTool('translate');
      if (k === 'e') transform.setTool('rotate');
      if (k === 'r') transform.setTool('scale');
      if (k === 'f') focus.focus(selection.selected);
    });
  }
}
