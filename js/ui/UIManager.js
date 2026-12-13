import { $ } from '../utils/Helpers.js';

/** Sidebar bindings (add buttons, HDRI, renderer, camera, model file), toast, and DOM sync after history/import. Every change is a history command. */
export class UIManager {
  constructor({ bus, environment, rendererMgr, cameraMgr, orbit, objects, assets, history, shaders, animations, effects, library, selection }) {
    Object.assign(this, { bus, environment, rendererMgr, cameraMgr, orbit });
    bus.on('toast', msg => this.toast(msg));
    bus.on('settings:changed', () => this.sync());
    bus.on('history:applied', () => this.sync());

    document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => objects.addLight(b.dataset.add));
    document.querySelectorAll('[data-object]').forEach(b => b.onclick = () => objects.add(b.dataset.object));
    $('addModelBtn').onclick = () => $('modelFile').click();
    $('addGlslBtn').onclick = () => $('glslFile').click();
    $('glslFile').onchange = async e => {
      const files = [...e.target.files]; if (!files.length) return;
      try { this.#shaderResult(await shaders.addFromFiles(files, selection?.selected)); } catch (err) { console.error(err); this.toast('GLSL: ' + err.message); } finally { e.target.value = ''; }
    };
    // Library-driven Add menu groups (Effect, Shader): built from the loaded library, so new resources appear without UI changes
    const buildLibraryMenus = () => {
      const btn = (d, attr, fn) => { const b = document.createElement('button'); b.textContent = d.label; b.dataset[attr] = d.id; if (d.description) b.dataset.tip = d.description; b.onclick = fn; return b; };
      $('fxList').replaceChildren(...library.list('effect').map(d => btn(d, 'effect', () => { try { objects.addEffect(d.id); } catch (err) { console.error(err); this.toast('Effect: ' + err.message); } })));
      $('shaderList').replaceChildren(...library.list('shader').filter(d => d.contract === 'surface@1').map(d => btn(d, 'shader', async () => {
        try { this.#shaderResult(await shaders.addFromLibrary(d.id, selection?.selected)); } catch (err) { console.error(err); this.toast('Shader: ' + err.message); }
      })));
      if (!library.list('effect').length) $('fxList').replaceChildren(Object.assign(document.createElement('span'), { className: 'lib-note', textContent: 'No effects available' }));
      const sum = library.summary(), n = sum.counts, bad = sum.errors.length;
      $('libStatus').innerHTML = `Library: ${n.effect} effects · ${n.animation} animations · ${n.material} materials · ${n.shader} shaders` + (bad ? ` · <b title=\"${sum.errors.map(e => (e.id + ': ' + e.message).replace(/\"/g, "'")).join('\n')}\">${bad} skipped</b>` : '');
      if (bad) this.toast(`Library: ${bad} resource(s) skipped (see console)`);
    };
    bus.on('library:loaded', buildLibraryMenus); if (library.loaded) buildLibraryMenus();
    // Play / pause for animations + effects
    $('playBtn').onclick = () => animations.setPlaying(!animations.playing);
    $('timeResetBtn').onclick = () => { animations.resetTime(); effects.restartAll(); };
    bus.on('play:changed', on => { $('playBtn').textContent = on ? '⏸' : '▶'; });

    // Environment
    const envEdit = (label, mutate) => history.change(label, () => environment.capture(), s => environment.applyState(s), mutate);
    const readEnv = () => ({ intensity: Number($('envIntensity').value) || 0, rotation: Number($('envRotation').value) || 0,
      backgroundStrength: Number($('bgStrength').value) || 0, backgroundBlur: Number($('bgBlur').value) || 0,
      backgroundRotation: Number($('bgRotation').value) || 0, linkRotation: $('linkBgRotation').checked, showBackground: $('showBackground').checked });
    ['envIntensity', 'envRotation', 'bgStrength', 'bgBlur', 'bgRotation', 'linkBgRotation', 'showBackground'].forEach(id =>
      $(id).addEventListener('change', () => { envEdit('Edit environment', () => environment.setSettings(readEnv())); this.sync(); }));
    $('hdriFile').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      this.toast('Loading HDRI…');
      try {
        const entry = await assets.registerFile(file, 'hdri');
        envEdit(environment.assetId ? 'Replace HDRI' : 'Load HDRI', () => environment.setAsset(entry.id));
        this.sync(); this.toast('HDRI loaded successfully');
      } catch (err) { console.error(err); this.toast('HDRI load failed. Check file format.'); } finally { e.target.value = ''; }
    };
    $('clearHdri').onclick = () => { envEdit('Remove HDRI', () => environment.clear()); this.sync(); this.toast('HDRI cleared'); };

    // Renderer
    const rEdit = (label, mutate) => history.change(label, () => rendererMgr.snapshot(), s => rendererMgr.applySettings(s), mutate);
    $('toneMapping').onchange = () => rEdit('Tone mapping', () => rendererMgr.setToneMapping($('toneMapping').value));
    $('exposure').onchange = () => rEdit('Exposure', () => rendererMgr.setExposure($('exposure').value));
    $('pixelRatio').onchange = () => rEdit('Pixel ratio', () => rendererMgr.setPixelRatio($('pixelRatio').value));
    $('shadows').onchange = () => rEdit('Shadows', () => rendererMgr.setShadows($('shadows').checked));
    $('outlines').onchange = () => rEdit('Outline', () => rendererMgr.setOutlines($('outlines').checked));
    $('shadowQuality').onchange = () => rEdit('Shadow map size', () => rendererMgr.setShadowMapSize(Number($('shadowQuality').value)));

    // Camera
    const cEdit = (label, mutate) => history.change(label, () => cameraMgr.capture(orbit), s => cameraMgr.apply(s, orbit), mutate);
    $('cameraFov').onchange = () => cEdit('Camera FOV', () => cameraMgr.setFov(Number($('cameraFov').value)));
    $('cameraNear').onchange = () => cEdit('Camera near', () => cameraMgr.setNear(Number($('cameraNear').value)));
    $('cameraFar').onchange = () => cEdit('Camera far', () => cameraMgr.setFar(Number($('cameraFar').value)));
    $('cameraTargetY').onchange = () => cEdit('Camera target', () => orbit.setTargetY(Number($('cameraTargetY').value)));
    $('cameraReset').onclick = () => cEdit('Reset camera', () => { cameraMgr.resetPosition(); orbit.reset(); });

    // Model file
    $('modelFile').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try { await objects.importModelFile(file); this.toast('3D model loaded'); }
      catch (err) { console.error(err); this.toast('Model loading failed: ' + err.message); } finally { e.target.value = ''; }
    };
    this.sync();
  }
  #shaderResult(r) { this.toast(r.created ? 'GLSL shader object added' : `Shader applied to ${r.object.name} (all material slots)`); }
  toast(msg) {
    const el = $('status'); el.textContent = msg; el.classList.add('show');
    clearTimeout(this.timer); this.timer = setTimeout(() => el.classList.remove('show'), 2800);
  }
  sync() {
    const env = this.environment.settings, r = this.rendererMgr.settings, c = this.cameraMgr.capture(this.orbit);
    $('envIntensity').value = env.intensity; $('envRotation').value = env.rotation; $('bgStrength').value = env.backgroundStrength; $('bgBlur').value = env.backgroundBlur;
    $('bgRotation').value = env.backgroundRotation; $('linkBgRotation').checked = env.linkRotation; $('bgRotation').disabled = env.linkRotation; $('showBackground').checked = env.showBackground;
    $('hdriName').textContent = this.environment.label;
    $('toneMapping').value = r.toneMapping; $('exposure').value = r.exposure; $('pixelRatio').value = String(r.pixelRatio);
    $('shadows').checked = r.shadows; $('outlines').checked = r.outlines; $('shadowQuality').value = String(r.shadowMapSize);
    $('cameraFov').value = c.fov; $('cameraNear').value = c.near; $('cameraFar').value = c.far; $('cameraTargetY').value = c.target[1];
  }
}
