import { $ } from './utils/Helpers.js';
import { EventBus } from './core/EventBus.js';
import { SceneManager } from './core/SceneManager.js';
import { CameraManager } from './core/CameraManager.js';
import { RendererManager } from './core/RendererManager.js';
import { PostProcessManager } from './core/PostProcessManager.js';
import { OrbitManager } from './controls/OrbitManager.js';
import { TransformManager } from './controls/TransformManager.js';
import { KeyboardManager } from './controls/KeyboardManager.js';
import { FocusManager } from './controls/FocusManager.js';
import { HdriRotateControl } from './controls/HdriRotateControl.js';
import { LightingManager } from './lighting/LightingManager.js';
import { EnvironmentManager } from './lighting/EnvironmentManager.js';
import { ObjectManager } from './objects/ObjectManager.js';
import { SelectionManager } from './objects/SelectionManager.js';
import { MaterialManager } from './materials/MaterialManager.js';
import { TextureManager } from './materials/TextureManager.js';
import { EffectManager } from './effects/EffectManager.js';
import { ShaderManager } from './shaders/ShaderManager.js';
import { AnimationManager } from './animation/AnimationManager.js';
import { AssetManager } from './systems/AssetManager.js';
import { HistoryManager } from './systems/HistoryManager.js';
import { SerializationManager } from './systems/SerializationManager.js';
import { Outliner } from './ui/Outliner.js';
import { Inspector } from './ui/Inspector.js';
import { PostPanel } from './ui/PostPanel.js';
import { Toolbar } from './ui/Toolbar.js';
import { UIManager } from './ui/UIManager.js';
import { ProjectPanel } from './ui/ProjectPanel.js';
import { initMenus } from './ui/MenuManager.js';
import { initTooltips } from './ui/Tooltip.js';
import { LibraryManager } from './library/LibraryManager.js';
import { MaterialTemplates } from './materials/MaterialTemplates.js';
import { APP_VERSION } from './utils/Validation.js';

/** Creates every manager once and wires them together. No other module constructs managers. */
export class App {
  constructor() {
    const bus = new EventBus();
    const library = new LibraryManager({ bus, appVersion: APP_VERSION });          // plugin-based resource library (effects, animations, materials, shaders)
    const history = new HistoryManager({ bus });
    const sceneMgr = new SceneManager();
    const cameraMgr = new CameraManager();
    const rendererMgr = new RendererManager({ viewport: $('viewport'), scene: sceneMgr.scene, camera: cameraMgr.camera });
    const post = new PostProcessManager({ rendererMgr, sceneMgr, cameraMgr });
    const orbit = new OrbitManager(cameraMgr.camera, rendererMgr.domElement);
    const transform = new TransformManager({ camera: cameraMgr.camera, domElement: rendererMgr.domElement, sceneMgr, orbit, history, bus });
    orbit.attachGizmo(transform);
    const assets = new AssetManager();
    const lighting = new LightingManager({ sceneMgr, rendererMgr });
    rendererMgr.onShadowMapSize = n => lighting.applyShadowMapSize(n);
    const effects = new EffectManager({ sceneMgr, library });
    const animations = new AnimationManager({ sceneMgr, bus, library });
    rendererMgr.beforeRender = () => animations.applyAll();           // animations exist only while drawing
    rendererMgr.afterRender = () => animations.revertAll();
    rendererMgr.onCapture = capturing => effects.setMarkersVisible(!capturing);
    const objects = new ObjectManager({ sceneMgr, lighting, history, assets, effects, bus });
    const environment = new EnvironmentManager({ sceneMgr, rendererMgr, assets });
    new HdriRotateControl({ domElement: rendererMgr.domElement, environment, history, bus });
    const materials = new MaterialManager({ sceneMgr, history, bus });
    const textures = new TextureManager({ assets, history, bus, materials });
    const shaders = new ShaderManager({ assets, history, bus, rendererMgr, sceneMgr, objects, library });
    const materialTemplates = new MaterialTemplates({ library, shaders, history, bus, materials });
    effects.attach({ shaders, materialTemplates, animations });
    materials.shaderUniforms = m => shaders.uniformState(m);
    const selection = new SelectionManager({ sceneMgr, transform, rendererMgr, camera: cameraMgr.camera, bus });
    const focus = new FocusManager({ camera: cameraMgr.camera, orbit, sceneMgr });
    const serialization = new SerializationManager({ library, sceneMgr, lighting, objects, environment, rendererMgr, cameraMgr, orbit, selection, materials, assets, history, post, effects, textures, shaders, bus });

    initTooltips(); initMenus();
    new Outliner({ root: $('sceneOutliner'), sceneMgr, selection, history, objects, bus });
    new Inspector({ library, materialTemplates, root: $('inspector'), sceneMgr, selection, history, lighting, objects, materials, textures, shaders, effects, animations, assets, bus });
    new PostPanel({ root: $('postStack'), post, history, selection, bus });
    new UIManager({ library, selection, bus, environment, rendererMgr, cameraMgr, orbit, objects, assets, history, shaders, animations, effects });
    new ProjectPanel({ serialization, bus });
    new Toolbar({ transform, history, serialization, rendererMgr, bus, onReset: () => serialization.resetScene() });
    new KeyboardManager({ history, selection, objects, transform, focus });

    library.load();
    this.library = library; this.orbit = orbit; this.rendererMgr = rendererMgr; this.lighting = lighting; this.animations = animations; this.effects = effects; this.shaders = shaders; this.focus = focus; this.cameraMgr = cameraMgr;
    /** Managers, exposed for tests and debugging (see main.js: only with ?debug). */
    this.managers = { library, materialTemplates, bus, history, sceneMgr, cameraMgr, rendererMgr, orbit, transform, assets, lighting, objects, environment, materials, textures, shaders, effects, animations, post, selection, focus, serialization };
  }
  start() {
    let last = performance.now(), n = 0; const label = $('timeLabel');
    const frame = now => {
      requestAnimationFrame(frame);
      const dt = Math.min(.1, (now - last) / 1000); last = now;
      this.animations.advance(dt); this.effects.update(dt, this.animations.playing, this.cameraMgr.camera, this.rendererMgr);
      this.shaders.update(this.animations.time); this.focus.update(); this.orbit.update(); this.lighting.updateHelpers();
      this.rendererMgr.render();
      if (++n % 6 === 0) label.textContent = `${this.animations.time.toFixed(1)}s`;
    };
    requestAnimationFrame(frame);
  }
}
