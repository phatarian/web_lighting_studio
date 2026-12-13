/**
 * Shift + Right-drag rotates the HDRI. With "Link rotation" on, background and environment lighting rotate together; with it off only the
 * background rotates. One drag = one undo step. Alt is reserved for viewport navigation, so Alt+Shift+Right is not handled here.
 */
const DEG_PER_PX = .3;
const wrap = d => ((d + 540) % 360) - 180;

export class HdriRotateControl {
  #tx = null; #last = 0; #warned = false;
  constructor({ domElement, environment, history, bus }) {
    Object.assign(this, { dom: domElement, environment, history, bus });
    domElement.addEventListener('pointerdown', e => this.#down(e));
    domElement.addEventListener('pointermove', e => this.#move(e));
    for (const t of ['pointerup', 'pointercancel']) domElement.addEventListener(t, e => this.#up(e));
  }
  #down(e) {
    if (e.pointerType !== 'mouse' || e.button !== 2 || !e.shiftKey || e.altKey) return;
    if (!this.environment.assetId) { if (!this.#warned) this.bus.emit('toast', 'Load an HDRI first to rotate it (Shift + right drag)'); this.#warned = true; return; }
    e.preventDefault(); this.dom.setPointerCapture(e.pointerId); this.#last = e.clientX;
    const env = this.environment; this.#tx = this.history.begin('Rotate HDRI', () => env.capture(), s => env.applyState(s));
  }
  #move(e) {
    if (!this.#tx) return;
    const dx = e.clientX - this.#last; this.#last = e.clientX; if (!dx) return;
    const s = this.environment.settings, key = s.linkRotation ? 'rotation' : 'backgroundRotation';
    this.environment.setSettings({ [key]: wrap(s[key] + dx * DEG_PER_PX) });
    this.bus.emit('settings:changed');
  }
  #up(e) {
    if (!this.#tx) return;
    this.#tx.commit(); this.#tx = null; this.#warned = false;
    if (this.dom.hasPointerCapture?.(e.pointerId)) this.dom.releasePointerCapture(e.pointerId);
    this.bus.emit('settings:changed');
  }
}
