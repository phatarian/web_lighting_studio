import { $ } from '../utils/Helpers.js';

/** Sidebar bindings (add buttons, HDRI, renderer, camera, model file), toast, and DOM sync after history/import. Every change is a history command. */
export class UIManager {
  constructor({ bus, environment, rendererMgr, cameraMgr, orbit, objects, assets, history, shaders, animations, effects }) {
    Object.assign(this, { bus, environment, rendererMgr, cameraMgr, orbit });
    bus.on('toast', msg => this.toast(msg));
    bus.on('settings:changed', () => this.sync());
    bus.on('history:applied', () => this.sync());

    document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => objects.addLight(b.dataset.add));
    document.querySelectorAll('[data-object]').forEach(b => b.onclick = () => objects.add(b.dataset.object));
    document.querySelectorAll('[data-effect]').forEach(b => b.onclick = () => objects.addEffect(b.dataset.effect));
    $('addModelBtn').onclick = () => $('modelFile').click();
    $('addGlslBtn').onclick = () => $('glslFile').click();
    $('glslFile').onchange = async e => {
      const files = [...e.target.files]; if (!files.length) return;
      try { await shaders.addObject(files); this.toast('GLSL shader object added'); } catch (err) { console.error(err); this.toast('GLSL: ' + err.message); } finally { e.target.value = ''; }
    };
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
