import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TONE_MAPPING = {
  aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping,
  none: THREE.NoToneMapping, reinhard: THREE.ReinhardToneMapping
};

/** WebGLRenderer, post-processing chain (outline), PMREM generator and renderer settings. */
export class RendererManager {
  constructor({ viewport, scene, camera }) {
    this.viewport = viewport; this.camera = camera;
    this.settings = { toneMapping: 'aces', exposure: 1, pixelRatio: 1.5, shadowMapSize: 2048, shadows: true, outlines: true };
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    viewport.appendChild(renderer.domElement);

    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    const outline = this.outlinePass = new OutlinePass(new THREE.Vector2(1, 1), scene, camera);
    outline.edgeStrength = 4; outline.edgeGlow = 0; outline.edgeThickness = 1.5;      // outline only, no glow
    outline.visibleEdgeColor.set('#8be2da'); outline.hiddenEdgeColor.set('#355b59');
    this.composer.addPass(outline);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
    this.msaa = 0;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    new ResizeObserver(() => this.resize()).observe(viewport);
    this.resize();
  }
  get domElement() { return this.renderer.domElement; }

  resize() {
    const w = this.viewport.clientWidth, h = this.viewport.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h); this.composer.setSize(w, h); this.outlinePass.setSize(w, h);
    this.onResize?.(w, h);
  }
  /** Chain: RenderPass -> user effects -> outline -> OutputPass (tone mapping) -> anti-aliasing passes. */
  setPasses(before, after) {
    const c = this.composer; c.passes.length = 0;
    for (const p of [this.renderPass, ...before, this.outlinePass, this.outputPass, ...after]) c.addPass(p);
    this.resize();
  }
  /** Hardware multisampling of the composer targets (the renderer's own antialias flag does not reach them). */
  setMSAA(n) {
    if (n === this.msaa) return; this.msaa = n;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) { rt.samples = n; rt.dispose(); }
  }
  render() { this.beforeRender?.(); this.composer.render(); this.afterRender?.(); }
  captureBlob() {
    this.onCapture?.(true);
    this.render();
    const blob = new Promise(res => this.renderer.domElement.toBlob(res, 'image/png'));
    return blob.finally(() => this.onCapture?.(false));
  }
  setOutlined(list) { this.outlinePass.selectedObjects = list; }

  setToneMapping(key) {
    const mode = TONE_MAPPING[key]; if (mode === undefined) return;
    this.settings.toneMapping = key; this.renderer.toneMapping = mode;
  }
  setExposure(v) { this.renderer.toneMappingExposure = this.settings.exposure = Number(v) || 1; }
  setPixelRatio(v) { this.settings.pixelRatio = Number(v); this.renderer.setPixelRatio(Number(v)); this.resize(); }
  setShadows(on) { this.settings.shadows = !!on; this.renderer.shadowMap.enabled = !!on; }
  setOutlines(on) { this.settings.outlines = !!on; this.outlinePass.enabled = !!on; }
  setShadowMapSize(n) { this.settings.shadowMapSize = n; this.onShadowMapSize?.(n); }

  snapshot() {
    const s = this.settings, o = this.outlinePass;
    return { type: 'WebGLRenderer', antialias: !!this.renderer.getContextAttributes()?.antialias, toneMapping: s.toneMapping,
      exposure: this.renderer.toneMappingExposure, outputColorSpace: this.renderer.outputColorSpace, pixelRatio: s.pixelRatio,
      shadows: this.renderer.shadowMap.enabled, shadowMapType: 'PCFSoftShadowMap', shadowMapSize: s.shadowMapSize,
      outline: { enabled: o.enabled, edgeStrength: o.edgeStrength, edgeGlow: o.edgeGlow, edgeThickness: o.edgeThickness,
        visibleEdgeColor: '#' + o.visibleEdgeColor.getHexString(), hiddenEdgeColor: '#' + o.hiddenEdgeColor.getHexString() } };
  }
  applySettings(r) {
    this.setToneMapping(r.toneMapping ?? 'aces'); this.setExposure(r.exposure ?? 1);
    this.setPixelRatio(r.pixelRatio ?? 1.5); this.setShadows(r.shadows ?? true);
    this.setOutlines(r.outline?.enabled ?? r.outlineEnabled ?? true);
    this.setShadowMapSize(r.shadowMapSize ?? 2048);
  }
}
