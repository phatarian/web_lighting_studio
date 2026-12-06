/** Pure multiplier math. Always computed from BASE properties, never from an already-modified value. */
export const MULT_KEYS = ['roughness', 'metallic', 'normal'];
export const MULT_LIMITS = { min: 0, max: 10, sliderMax: 2 };
export const DEFAULT_MULTIPLIERS = Object.freeze({ roughness: 1, metallic: 1, normal: 1 });

const clamp01 = v => Math.min(1, Math.max(0, v));

/** Returns a valid multiplier number, or null when the input is not a finite number inside the allowed range. */
export function validateMultiplier(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= MULT_LIMITS.min && n <= MULT_LIMITS.max ? n : null;
}
export function computeEffective(base, m) {
  const ns = base.normalScale ?? [1, 1];
  return { roughness: clamp01(base.roughness * m.roughness), metalness: clamp01(base.metalness * m.metallic),
    normalScale: [ns[0] * m.normal, ns[1] * m.normal] };      // X and Y are scaled independently, so a non-uniform base scale is preserved
}
export function writeEffective(material, eff) {
  if (!material.isMeshStandardMaterial) return;
  material.roughness = eff.roughness; material.metalness = eff.metalness; material.normalScale.set(eff.normalScale[0], eff.normalScale[1]);
}
