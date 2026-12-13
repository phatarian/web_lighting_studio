// @id phatarian.shader.ripple
// @version 1.0.0
// @schemaVersion 1
// @label Ripple (custom vertex)
// @order 50
// @contract surface@1
// @default uColor 0.9 0.5 0.3
// @default uAmplitude 0.06
uniform vec3 uColor;
varying vec3 vNormal;
void main() {
  vec3 c = 0.5 + 0.5 * normalize(vNormal);
  gl_FragColor = vec4(mix(c, uColor, 0.35), 1.0);
}
