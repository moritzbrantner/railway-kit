// What the eye gets from a model: the surface and the mean colour of each material.
import * as THREE from "three";

export type Shade = { area: number; tint: THREE.Vector3 };
export type Look = Map<string, Shade>;
export function look(scene: THREE.Object3D): Look {
  const out: Look = new Map(), p = [0, 1, 2].map(() => new THREE.Vector3()), t = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    const { position, color } = mesh.geometry.attributes, index = mesh.geometry.index, name = (mesh.material as THREE.Material).name, at = out.get(name) ?? { area: 0, tint: new THREE.Vector3() };
    for (let i = 0; i < (index?.count ?? position.count); i += 3) { const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k)); ids.forEach((k, j) => p[j].fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld)); const area = p[1].sub(p[0]).cross(p[2].sub(p[0])).length() / 2; at.area += area; for (const k of ids) at.tint.addScaledVector(color ? t.fromBufferAttribute(color, k) : t.set(1, 1, 1), area / 3); }
    out.set(name, at);
  });
  for (const v of out.values()) v.tint.divideScalar(v.area || 1);
  return out;
}
const eye = (x: number) => Math.max(0, x) ** (1 / 2.2);
/** How far two mean colours are apart, as the largest step of a channel on the screen from 0 to 1. */
export const shift = (a: Shade, b: Shade) => Math.max(...(["x", "y", "z"] as const).map((k) => Math.abs(eye(a.tint[k]) - eye(b.tint[k]))));
