// Join what stands still, so that a long railway takes few draw calls: meshes with one material become one mesh, and parts
// that are drawn many times are drawn together wherever their shapes are the same.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const print = (g: THREE.BufferGeometry) => { const p = g.attributes.position.array, c = g.attributes.color?.array; let h = 2166136261; for (const a of [p, c]) if (a) for (let i = 0; i < a.length; i += Math.max(1, Math.floor(a.length / 240))) h = Math.imul(h ^ Math.round(a[i] * 1e4), 16777619); return `${p.length}/${g.index?.count ?? 0}/${h}`; };
/** Join the meshes of a model. Nodes named in `keep` stay as they are, with all that hangs on them. */
export function join(object: THREE.Object3D, keep: string[] = []): THREE.Group {
  const out = new THREE.Group(), moving = new Set(keep), plain = new Map<string, { material: THREE.Material; list: THREE.BufferGeometry[]; name: string }>(), many = new Map<string, { mesh: THREE.InstancedMesh; places: THREE.Matrix4[] }>();
  out.name = object.name; object.updateMatrixWorld(true);
  const home = object.matrixWorld.clone().invert(), kept: THREE.Object3D[] = [];
  const walk = (o: THREE.Object3D) => {
    if (moving.has(o.name) && o !== object) { kept.push(o); return; }
    const m = o as THREE.Mesh, here = home.clone().multiply(o.matrixWorld);
    if ((o as THREE.InstancedMesh).isInstancedMesh) {
      const i = o as THREE.InstancedMesh, key = `${(i.material as THREE.Material).uuid}/${print(i.geometry)}/${i.userData.guide ?? ""}`, at = many.get(key) ?? { mesh: i, places: [] };
      for (let k = 0; k < i.count; k++) { const p = new THREE.Matrix4(); i.getMatrixAt(k, p); at.places.push(p.premultiply(here)); } many.set(key, at);
    } else if (m.isMesh) {
      const g = m.geometry, key = `${(m.material as THREE.Material).uuid}/${Object.keys(g.attributes).sort()}/${!!g.index}`, at = plain.get(key) ?? { material: m.material as THREE.Material, list: [], name: m.name };
      at.list.push(g.clone().applyMatrix4(here)); plain.set(key, at);
    }
    for (const c of o.children) walk(c);
  };
  walk(object);
  for (const { material, list, name } of plain.values()) { const g = list.length > 1 ? mergeGeometries(list) : list[0], mesh = new THREE.Mesh(g, material); mesh.name = name; out.add(mesh); }
  for (const { mesh, places } of many.values()) { const i = new THREE.InstancedMesh(mesh.geometry, mesh.material, places.length); i.name = mesh.name; Object.assign(i.userData, mesh.userData); places.forEach((p, k) => i.setMatrixAt(k, p)); i.computeBoundingSphere(); out.add(i); }
  for (const k of kept) { k.updateMatrixWorld(true); const m = home.clone().multiply(k.parent!.matrixWorld), frame = new THREE.Group(); m.decompose(frame.position, frame.quaternion, frame.scale); frame.name = `${k.name}-frame`; frame.add(k); out.add(frame); }
  return out;
}
