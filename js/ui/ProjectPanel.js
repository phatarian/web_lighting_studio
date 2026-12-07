import { $, el, downloadBlob } from '../utils/Helpers.js';

/** Scene / Project section: import (JSON manifest or bundle), Export Bundle, and the import report with Relink buttons. */
export class ProjectPanel {
  constructor({ serialization, bus }) {
    this.serialization = serialization; this.bus = bus;
    $('importBtn').onclick = () => $('jsonFile').click();
    $('jsonFile').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const report = file.name.toLowerCase().endsWith('.zip') ? await serialization.importBundle(await file.arrayBuffer()) : await serialization.importText(await file.text());
        bus.emit('toast', report.missing.length ? `Scene imported with ${report.missing.length} missing asset(s). See the import report.` : 'Scene imported.');
      } catch (err) { console.error(err); bus.emit('toast', 'Import failed: ' + err.message); } finally { e.target.value = ''; }
    };
    $('bundleBtn').onclick = () => {
      try {
        const { bytes, warnings } = serialization.exportBundle();
        downloadBlob(new Blob([bytes], { type: 'application/zip' }), 'phatarian_bundle.zip');
        bus.emit('toast', `Bundle exported · ${(bytes.length / 1024).toFixed(1)} KB${warnings.length ? ` · ${warnings.length} warning(s)` : ''}`);
      } catch (err) { console.error(err); bus.emit('toast', 'Bundle export error: ' + err.message); }
    };
    bus.on('import:report', r => this.#render(r));
  }
  #render(report) {
    const box = $('importReport'); box.replaceChildren();
    const any = report.missing.length || report.unsupported.length || report.warnings.length;
    box.hidden = !any; if (!any) return;
    box.append(el('label', 'subhead', 'IMPORT REPORT'));
    for (const m of report.missing) {
      const row = el('div', 'report-item missing');
      row.append(el('div', 'small', `Missing ${m.kind}: ${m.fileName}${m.users.length ? ` (used by ${m.users.join(', ')})` : ''}`));
      const btn = el('button', 'full', `Relink ${m.fileName}…`), input = el('input'); input.type = 'file'; input.hidden = true;
      input.accept = { hdri: '.hdr,.exr', texture: 'image/*', shader: '.glsl,.frag,.vert,.fs,.vs,.txt' }[m.kind] || '.glb,.gltf';
      btn.onclick = () => input.click();
      input.onchange = async () => {
        const f = input.files[0]; if (!f) return;
        try { await this.serialization.relinkAsset(m.id, f); this.bus.emit('toast', 'Asset relinked'); }
        catch (err) { console.error(err); this.bus.emit('toast', 'Relink failed: ' + err.message); }
      };
      row.append(btn, input); box.append(row);
    }
    for (const u of report.unsupported) box.append(el('div', 'report-item unsupported small', `Unsupported: ${u}`));
    for (const w of report.warnings) box.append(el('div', 'report-item small', w));
  }
}
