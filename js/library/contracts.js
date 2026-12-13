/**
 * Shader contracts: the versioned promise between a GLSL resource and the engine. A shader names its contract in the header
 * ("// @contract surface@1"); the engine guarantees the listed uniforms and varyings, nothing else.
 * THREE_PIN is the three.js version the contracts were verified against (package.json and the import map must use exactly this one).
 */
export const THREE_PIN = '0.170.0';
export const CONTRACTS = {
  'surface@1': {
    target: 'mesh', title: 'Surface shader (THREE.ShaderMaterial on a mesh)',
    engineUniforms: { uTime: 'float' },                                         // seconds, driven by the play bar
    varyings: { vUv: 'vec2', vNormal: 'vec3', vWorldPosition: 'vec3', vViewPosition: 'vec3' },   // produced by the default vertex shader (vNormal / vViewPosition are view space)
    vertex: 'optional',                                                         // a custom .vert may replace the default one
    notes: 'Skinning and morph targets are not part of this contract; a custom vertex shader must provide them itself.'
  },
  'particle-sprite@1': {
    target: 'particles', title: 'Particle sprite fragment shader (THREE.Points)',
    engineUniforms: { uTime: 'float' },
    varyings: { vColor: 'vec4' },                                               // per-particle color + alpha; gl_PointCoord is the sprite UV
    vertex: 'forbidden',
    notes: 'Write gl_FragColor; the engine supplies position, size and color per particle.'
  }
};
export const RESERVED_UNIFORMS = new Set(['uTime', 'uScale', 'modelMatrix', 'modelViewMatrix', 'projectionMatrix', 'viewMatrix', 'normalMatrix', 'cameraPosition', 'bindMatrix', 'bindMatrixInverse', 'boneTexture']);
export const contractIds = () => Object.keys(CONTRACTS);
