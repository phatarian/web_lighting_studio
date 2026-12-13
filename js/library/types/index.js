import { EffectType } from './EffectType.js';
import { AnimationType } from './AnimationType.js';
import { MaterialType } from './MaterialType.js';
import { ShaderType } from './ShaderType.js';

/** The resource-type plugins. A new resource type = one more plugin object here (loader, schema, version support, references). */
export const TYPE_PLUGINS = [EffectType, AnimationType, MaterialType, ShaderType];
export const pluginFor = type => TYPE_PLUGINS.find(p => p.type === type);
export { EffectType, AnimationType, MaterialType, ShaderType };
