// @id phatarian.shader.waves
// @version 1.0.0
// @schemaVersion 1
// @label Waves
// @order 10
// @contract surface@1
// @default uColor 0.2 0.7 1.0
// @default uSpeed 2
// @default uFrequency 20
uniform float uTime;
uniform vec3 uColor;
uniform float uSpeed;
uniform float uFrequency;
varying vec2 vUv;
void main() {
  float w = 0.5 + 0.5 * sin(vUv.x * uFrequency + uTime * uSpeed);
  gl_FragColor = vec4(uColor * w, 1.0);
}
