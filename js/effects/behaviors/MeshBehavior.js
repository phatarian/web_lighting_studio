import * as THREE from 'three';

const geometryFor = p => {
  const s = p.size, n = Math.max(3, Math.floor(p.segments));
  switch (p.shape) {
    case 'plane': return new THREE.PlaneGeometry(s * 2, s * 2);
    case 'ring': return new THREE.RingGeometry(s * .8, s, n);
    case 'torus': return new THREE.TorusGeometry(s, s * .12, 16, n);
    case 'cylinder': return new THREE.CylinderGeometry(s * .5, s * .5, s * 2, n, 1, true);
    default: return new THREE.SphereGeometry(s, n, Math.max(8, Math.floor(n / 2)));
  }
};

/**
 * Behavior "mesh": a primitive surface whose look comes from a referenced library shader (surface@1) or material.
 * Shader uniforms are plain JSON in params.uniforms, so the effect stays serializable and undoable.
 */
export const MeshBehavior = {
  kind: 'mesh',
  create(group, params, ctx) {
    const material = ctx.makeMaterial(params), mesh = new THREE.Mesh(geometryFor(params), material);
    mesh.name = 'effect_surface'; ctx.markInternal(mesh); group.add(mesh);
    const rt = { mesh, key: JSON.stringify([params.shape, params.size, params.segments]), ctx };
    this.setParams(rt, params);
    return rt;
  },
  setParams(rt, params) {
    const key = JSON.stringify([params.shape, params.size, params.segments]);
    if (key !== rt.key) { rt.mesh.geometry.dispose(); rt.mesh.geometry = geometryFor(params); rt.key = key; }
    const m = rt.mesh.material; if (params.doubleSided !== undefined) m.side = params.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    rt.ctx.applyUniforms?.(m, params.uniforms ?? {});
  },
  update() {},                                  // uTime of shader materials is driven by ShaderManager.update
  restart() {}, burst() {},
  dispose(rt) { rt.mesh.geometry.dispose(); rt.mesh.material.dispose?.(); }
};
