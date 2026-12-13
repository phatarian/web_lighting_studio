uniform float uTime;
uniform float uAmplitude;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPosition;
void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vec3 p = position + normal * sin(position.y * 6.0 + uTime * 3.0) * uAmplitude;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPosition = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
