// @id phatarian.shader.gradient
// @version 1.0.0
// @schemaVersion 1
// @label Height gradient
// @order 30
// @contract surface@1
// @default uColorA 0.1 0.15 0.4
// @default uColorB 1.0 0.5 0.2
// @default uHeight 2
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uHeight;
varying vec3 vWorldPosition;
void main() {
  float t = clamp(vWorldPosition.y / uHeight + 0.5, 0.0, 1.0);
  gl_FragColor = vec4(mix(uColorA, uColorB, t), 1.0);
}
