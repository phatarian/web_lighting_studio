import { $, downloadBlob } from '../utils/Helpers.js';

const TOOL = { select: 'SELECT', translate: 'MOVE', rotate: 'ROTATE', scale: 'SCALE' };

/** Header actions: World/Local, Undo/Redo, and the items of the Scene / Project menu (Reset, Render PNG, Export JSON). */
export class Toolbar {
  constructor({ transform, history, serialization, rendererMgr, bus, onReset }) {
    this.bus = bus;
    bus.on('tool:changed', mode => { $('viewportLabel').textContent = `WEBGL · ${TOOL[mode]}`; });
    $('spaceBtn').onclick = () => transform.toggleSpace();
    bus.on('space:changed', s => { $('spaceBtn').textContent = s === 'world' ? 'World' : 'Local'; });
    $('undoBtn').onclick = () => history.undo();
    $('redoBtn').onclick = () => history.redo();
    bus.on('history:changed', () => {
      $('undoBtn').disabled = history.undoCount === 0; $('undoBtn').textContent = `↶ Undo${history.undoCount ? ` (${history.undoCount})` : ''}`;
      $('redoBtn').disabled = history.redoCount === 0; $('redoBtn').textContent = `↷ Redo${history.redoCount ? ` (${history.redoCount})` : ''}`;
    });
    $('resetBtn').onclick = onReset;
    $('exportBtn').onclick = () => {
      try {
        const { json, warnings } = serialization.exportJSON();
        downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), 'phatarian_scene.json');
        const missing = serialization.pending?.doc ? ' · some assets were missing on import and are not included' : '';
        bus.emit('toast', `JSON exported · ${json.length.toLocaleString()} characters${warnings.length ? ` · ${warnings.length} warning(s)` : ''}${missing}`);
      } catch (err) { console.error(err); bus.emit('toast', 'JSON export error: ' + err.message); }
    };
    $('pngBtn').onclick = async () => {
      try {
        const blob = await rendererMgr.captureBlob();
        if (!blob) { bus.emit('toast', 'PNG render failed'); return; }
        downloadBlob(blob, 'phatarian_render.png'); bus.emit('toast', 'PNG exported');
      } catch (err) { console.error(err); bus.emit('toast', 'Render error: ' + err.message); }
    };
  }
}
