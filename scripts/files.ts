// Read the finished files back and compare them with what they promise: bun scripts/files.ts [folder of the kit]
// Each coarser level has to keep the colour of its materials and most of their surface. Every node that `data` names has to be
// in every level, and a clip has to move it.
import { type KitManifest, readGlb } from "@moritzbrantner/asset-kit-core";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import * as THREE from "three";

const root = process.argv[2] ?? "dist/kit", io = new NodeIO().registerExtensions(ALL_EXTENSIONS), kit = (await Bun.file(`${root}/kit.json`).json()) as KitManifest, faults: string[] = [];
type Look = Map<string, { area: number; tint: THREE.Vector3 }>;
function look(scene: THREE.Object3D): Look {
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
const eye = (x: number) => Math.max(0, x) ** (1 / 2.2), names = (x: unknown): string[] => (Array.isArray(x) ? x.flatMap(names) : x && typeof x === "object" ? Object.entries(x).flatMap(([k, v]) => (k === "node" ? [String(v)] : names(v))) : []);
let files = 0, worst = 0, least = 1;
for (const piece of kit.pieces.filter((p) => p.family !== "Finishes")) {
  let near: Look | undefined, whole = 0, before = Infinity;
  for (const f of piece.files) {
    const { scene, clips } = await readGlb(await io.writeBinary(await io.read(`${root}/${f.path}`))), seen = look(scene), say = (text: string) => faults.push(`${piece.key} ${f.level}: ${text}`);
    files++;
    if (f.triangles >= before) say(`${f.triangles} triangles are no fewer than ${before}`); before = f.triangles;
    for (const n of names(piece.data)) if (!scene.getObjectByName(n)) say(`node ${n} is missing`);
    if (clips.length < piece.clips.length) say("a clip is missing");
    for (const c of clips) for (const t of c.tracks) if (!scene.getObjectByName(t.name.replace(/\.\w+$/, ""))) say(`clip ${c.name} moves ${t.name}, which is not there`);
    if (!near) { near = seen; whole = [...seen.values()].reduce((n, v) => n + v.area, 0); continue; }
    for (const [name, a] of near) {
      if (a.area < whole * 0.03) continue;
      const b = seen.get(name), share = (b?.area ?? 0) / a.area, apart = b ? Math.max(...(["x", "y", "z"] as const).map((k) => Math.abs(eye(a.tint[k]) - eye(b.tint[k])))) : 1;
      worst = Math.max(worst, apart); least = Math.min(least, share);
      if (share < 0.6) say(`${name} keeps ${(share * 100).toFixed(0)} % of its surface`); if (apart > 0.07) say(`${name} is ${(apart * 100).toFixed(0)} % off in colour`);
    }
  }
}
console.log(`${files} files of ${kit.pieces.length} pieces. Least surface kept ${(least * 100).toFixed(0)} %, greatest shift of a colour ${(worst * 100).toFixed(1)} %.`);
if (faults.length) { console.log(faults.join("\n")); process.exit(1); }
