// The coarser levels of a piece. The first is built with less detail, or reduced from the model where that would lose a part
// or a colour. The second is reduced from the first. A level that saves too little is left out.
import { fuse, lost, type MadePiece } from "@moritzbrantner/asset-kit-core";
import { coarser } from "@moritzbrantner/asset-kit-core/build";
import * as THREE from "three";
import type { RailPiece } from "../src/pieces.ts";
import { look, shift } from "./look.ts";

const triangles = (o: THREE.Object3D) => { let n = 0; o.traverse((m) => { const g = (m as THREE.Mesh).geometry; if ((m as THREE.Mesh).isMesh) n += (g.index?.count ?? g.attributes.position.count) / 3; }); return n; };
export async function levelled({ far, reduce = [], ...piece }: RailPiece): Promise<MadePiece> {
  const keep = [...(piece.keep ?? []), ...(piece.clips ?? []).flatMap((c) => c.tracks.map((t) => t.name.replace(/\.\w+$/, "")))], levels: NonNullable<MadePiece["levels"]> = [];
  let last: THREE.Object3D = fuse(piece.model, keep);
  const whole = look(last), all = [...whole.values()].reduce((n, v) => n + v.area, 0);
  for (const [i, { share, distance }] of reduce.entries()) {
    let model: THREE.Object3D | undefined;
    if (!i && far) { const made = fuse(far(), keep); if (!lost(last, made).length) model = made; }
    // A reduction that eats the parts of one material is done again with more triangles.
    for (const s of i ? [0.35, 0.5, 0.65] : [share, 0.5, 0.65]) { if (model) break; const less = await coarser(last, s, distance), seen = look(less); if ([...whole].every(([name, a]) => a.area < all * 0.03 || (seen.has(name) && seen.get(name)!.area > a.area * 0.75 && shift(a, seen.get(name)!) < 0.06))) model = less; }
    if (!model) continue;
    if (triangles(model) > triangles(last) * 0.75) continue;
    levels.push({ model, distance }); last = model;
  }
  return { ...piece, levels };
}
