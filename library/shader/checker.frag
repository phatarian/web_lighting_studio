// @id phatarian.shader.checker
// @version 1.0.0
// @schemaVersion 1
// @label UV checker
// @order 40
// @contract surface@1
// @default uColorA 0.9 0.9 0.9
// @default uColorB 0.1 0.1 0.12
// @default uTiles 8
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uTiles;
varying vec2 vUv;
void main() {
  vec2 c = floor(vUv * uTiles);
  float k = mod(c.x + c.y, 2.0);
  gl_FragColor = vec4(mix(uColorA, uColorB, k), 1.0);
}
