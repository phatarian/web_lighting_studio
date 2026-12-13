import * as THREE from 'three';

/**
 * Channel selection for maps. The Viewer's default is the standard ORM packing used by glTF and three.js:
 * R = ambient occlusion, G = roughness, B = metallic (alpha maps read G). Those defaults need NO shader change, so default materials
 * keep three.js's stock program. Only when the user picks a different channel (or "RGB only" on a transparent base color) the
 * material gets a small onBeforeCompile patch that swaps one swizzle in the stock chunk; the data in the texture is never modified.
 */
export const DEFAULT_CHANNELS = Object.freeze({ roughness: 'g', metalness: 'b', ao: 'r', alpha: 'g' });
export const CHANNEL_LETTERS = ['r', 'g', 'b', 'a'];
/** texture slot -> key in the channel state. */
export const SLOT_CHANNEL = { map: 'baseAlpha', roughnessMap: 'roughness', metalnessMap: 'metalness', aoMap: 'ao', alphaMap: 'alpha' };
const PATCHES = [
  ['roughnessMap', 'roughness', 'roughnessmap_fragment', l => ['texelRoughness.g', `texelRoughness.${l}`]],
  ['metalnessMap', 'metalness', 'metalnessmap_fragment', l => ['texelMetalness.b', `texelMetalness.${l}`]],
  ['aoMap', 'ao', 'aomap_fragment', l => ['texture2D( aoMap, vAoMapUv ).r', `texture2D( aoMap, vAoMapUv ).${l}`]],
  ['alphaMap', 'alpha', 'alphamap_fragment', l => ['texture2D( alphaMap, vAlphaMapUv ).g', `texture2D( alphaMap, vAlphaMapUv ).${l}`]]
];
export const defaultChannels = m => ({ baseAlpha: m.map && (m.transparent || m.alphaTest > 0) ? 'rgba' : 'rgb', ...DEFAULT_CHANNELS });

/** The substitutions this material needs: [[chunk, from, to], ...] (empty = stock three.js shader). */
export function patchPlan(m, ch) {
  const plan = [];
  for (const [slot, key, chunk, sub] of PATCHES) {
    if (!m[slot] || ch[key] === DEFAULT_CHANNELS[key]) continue;
    plan.push([chunk, ...sub(ch[key])]);
  }
  if (m.map && ch.baseAlpha === 'rgb' && (m.transparent || m.alphaTest > 0)) plan.push(['map_fragment', 'diffuseColor *= sampledDiffuseColor;', 'diffuseColor.rgb *= sampledDiffuseColor.rgb;']);
  return plan;
}
const applied = new WeakMap();
/** Installs / updates / removes the patch so it matches the current maps, flags and channels. Cheap when nothing changed. */
export function syncChannelPatch(m, ch) {
  if (!m.isMeshStandardMaterial) return;
  const plan = patchPlan(m, ch), key = plan.length ? plan.map(p => p[2]).join('|') : null;
  if ((applied.get(m) ?? null) === key) return;
  applied.set(m, key);
  if (!key) { delete m.onBeforeCompile; delete m.customProgramCacheKey; }
  else {
    m.onBeforeCompile = shader => { for (const [chunk, from, to] of plan) shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk].replace(from, to)); };
    m.customProgramCacheKey = () => 'phat-ch:' + key;
  }
  m.needsUpdate = true;
}
