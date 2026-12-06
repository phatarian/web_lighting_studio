import { $ } from './utils/Helpers.js';
import { EventBus } from './core/EventBus.js';
import { SceneManager } from './core/SceneManager.js';
import { CameraManager } from './core/CameraManager.js';
import { RendererManager } from './core/RendererManager.js';
import { OrbitManager } from './controls/OrbitManager.js';
import { TransformManager } from './controls/TransformManager.js';
import { KeyboardManager } from './controls/KeyboardManager.js';
import { LightingManager } from './lighting/LightingManager.js';
import { EnvironmentManager } from './lighting/EnvironmentManager.js';
import { ObjectManager } from './objects/ObjectManager.js';
import { SelectionManager } from './objects/SelectionManager.js';
import { MaterialManager } from './materials/MaterialManager.js';
import { AssetManager } from './systems/AssetManager.js';
import { HistoryManager } from './systems/HistoryManager.js';
import { SerializationManager } from './systems/SerializationManager.js';
import { Outliner } from './ui/Outliner.js';
import { Inspector } from './ui/Inspector.js';
import { Toolbar } from './ui/Toolbar.js';
import { UIManager } from './ui/UIManager.js';
import { ProjectPanel } from './ui/ProjectPanel.js';

/** Creates every manager once and wires them together. No other module constructs managers. */
export class App {
  constructor() {
    const bus = new EventBus();
    const history = new HistoryManager({ bus });
    const sceneMgr = new SceneManager();
    const cameraMgr = new CameraManager();
    const rendererMgr = new RendererManager({ viewport: $('viewport'), scene: sceneMgr.scene, camera: cameraMgr.camera });
    const orbit = new OrbitManager(cameraMgr.camera, rendererMgr.domElement);
    const transform = new TransformManager({ camera: cameraMgr.camera, domElement: rendererMgr.domElement, sceneMgr, orbit, history, bus });
    const assets = new AssetManager();
    const lighting = new LightingManager({ sceneMgr, rendererMgr });
    rendererMgr.onShadowMapSize = n => lighting.applyShadowMapSize(n);
    const objects = new ObjectManager({ sceneMgr, lighting, history, assets, bus });
    const environment = new EnvironmentManager({ sceneMgr, rendererMgr, assets });
    const materials = new MaterialManager({ sceneMgr, history, bus });
    const selection = new SelectionManager({ sceneMgr, transform, rendererMgr, camera: cameraMgr.camera, bus });
    const serialization = new SerializationManager({ sceneMgr, lighting, objects, environment, rendererMgr, cameraMgr, orbit, selection, materials, assets, history, bus });

    new Outliner({ root: $('sceneOutliner'), sceneMgr, selection, history, objects, bus });
    new Inspector({ root: $('inspector'), sceneMgr, selection, history, lighting, objects, materials, assets, bus });
    new UIManager({ bus, environment, rendererMgr, cameraMgr, orbit, objects, assets, history });
    new ProjectPanel({ serialization, bus });
    new Toolbar({ transform, history, serialization, rendererMgr, bus, onReset: () => serialization.resetScene() });
    new KeyboardManager({ history, selection, objects, transform });

    this.lighting = lighting; this.orbit = orbit; this.rendererMgr = rendererMgr;
    /** Managers, exposed for tests and debugging (see main.js: only with ?debug). */
    this.managers = { bus, history, sceneMgr, cameraMgr, rendererMgr, orbit, transform, assets, lighting, objects, environment, materials, selection, serialization };
  }
  start() {
    const frame = () => { requestAnimationFrame(frame); this.orbit.update(); this.lighting.updateHelpers(); this.rendererMgr.render(); };
    frame();
  }
}
