// @id phatarian.shader.particle-star
// @version 1.0.0
// @schemaVersion 1
// @label Star sprite
// @order 60
// @contract particle-sprite@1
varying vec4 vColor;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float a = atan(p.y, p.x);
  float star = 1.0 - smoothstep(0.0, 1.0, d * (1.0 + 1.6 * abs(sin(a * 2.0))));
  float core = smoothstep(0.35, 0.0, d);
  gl_FragColor = vec4(vColor.rgb, vColor.a * clamp(star + core, 0.0, 1.0));
}
