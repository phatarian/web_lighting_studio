// @id phatarian.shader.fresnel-glow
// @version 1.0.0
// @schemaVersion 1
// @label Fresnel glow
// @order 20
// @contract surface@1
// @transparent true
// @blending additive
// @depthWrite false
// @side double
// @default uColor 0.3 0.8 1.0
// @default uPower 2.5
// @default uIntensity 1.5
uniform float uTime;
uniform vec3 uColor;
uniform float uPower;
uniform float uIntensity;
varying vec3 vNormal;
varying vec3 vViewPosition;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(-vViewPosition);
  float f = pow(1.0 - abs(dot(n, v)), uPower);
  float pulse = 0.85 + 0.15 * sin(uTime * 2.0);
  gl_FragColor = vec4(uColor * f * uIntensity * pulse, clamp(f, 0.0, 1.0));
}
