/**
 * Pure multiplier math. Always computed from BASE values, never from an already-modified value.
 * Each material parameter has a base value (the numeric input, used when no map is loaded) and a multiplier (the slider, used when a map
 * is loaded and scales how strongly the map acts). The material holds base x multiplier.
 */
export const MULT_KEYS = ['roughness', 'metallic', 'normal', 'ao', 'emissive', 'alpha'];
export const MULT_LIMITS = { min: 0, max: 10, sliderMax: 2 };
export const SLIDER_MAX = { roughness: 2, metallic: 2, normal: 3, ao: 2, emissive: 5, alpha: 1 };
export const DEFAULT_MULTIPLIERS = Object.freeze({ roughness: 1, metallic: 1, normal: 1, ao: 1, emissive: 1, alpha: 1 });
export const multiplierMax = key => key === 'alpha' ? 1 : MULT_LIMITS.max;

const clamp01 = v => Math.min(1, Math.max(0, v));

/** Returns a valid multiplier number, or null when the input is not a finite number inside the allowed range (alpha: 0..1). */
export function validateMultiplier(v, key) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= MULT_LIMITS.min && n <= (key ? multiplierMax(key) : MULT_LIMITS.max) ? n : null;
}
export function computeEffective(base, m) {
  const ns = base.normalScale ?? [1, 1], out = {};
  if (Number.isFinite(base.roughness)) out.roughness = clamp01(base.roughness * m.roughness);
  if (Number.isFinite(base.metalness)) out.metalness = clamp01(base.metalness * m.metallic);
  out.normalScale = [ns[0] * m.normal, ns[1] * m.normal];                 // X and Y scale independently, so a non-uniform base scale is preserved
  if (Number.isFinite(base.aoIntensity)) out.aoIntensity = Math.min(MULT_LIMITS.max, Math.max(0, base.aoIntensity * m.ao));
  if (Number.isFinite(base.emissiveIntensity)) out.emissiveIntensity = Math.max(0, base.emissiveIntensity * m.emissive);
  if (Number.isFinite(base.opacity)) out.opacity = clamp01(base.opacity * m.alpha);
  return out;
}
export function writeEffective(material, eff) {
  if (material.isMeshStandardMaterial) {
    material.roughness = eff.roughness; material.metalness = eff.metalness; material.normalScale.set(eff.normalScale[0], eff.normalScale[1]);
  }
  if (eff.aoIntensity !== undefined && 'aoMapIntensity' in material) material.aoMapIntensity = eff.aoIntensity;
  if (eff.emissiveIntensity !== undefined && 'emissiveIntensity' in material) material.emissiveIntensity = eff.emissiveIntensity;
  if (eff.opacity !== undefined && 'opacity' in material) material.opacity = eff.opacity;
}
