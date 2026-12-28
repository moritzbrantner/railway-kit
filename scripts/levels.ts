// The coarser levels of a piece. The first is built with less detail, or reduced from the model where that would lose a part
// or a colour. The second is reduced from the first. A level that saves too little is left out.
import { fuse, lost, type MadePiece } from "@moritzbrantner/asset-kit-core";
import { coarser } from "@moritzbrantner/asset-kit-core/build";
import * as THREE from "three";
import type { RailPiece } from "../src/pieces.ts";

const triangles = (o: THREE.Object3D) => { let n = 0; o.traverse((m) => { const g = (m as THREE.Mesh).geometry; if ((m as THREE.Mesh).isMesh) n += (g.index?.count ?? g.attributes.position.count) / 3; }); return n; };
export async function levelled({ far, reduce = [], ...piece }: RailPiece): Promise<MadePiece> {
  const keep = [...(piece.keep ?? []), ...(piece.clips ?? []).flatMap((c) => c.tracks.map((t) => t.name.replace(/\.\w+$/, "")))], levels: NonNullable<MadePiece["levels"]> = [];
  let last: THREE.Object3D = fuse(piece.model, keep);
  for (const [i, { share, distance }] of reduce.entries()) {
    let model: THREE.Object3D | undefined;
    if (!i && far) { const made = fuse(far(), keep); if (!lost(last, made).length) model = made; }
    model ??= await coarser(last, i ? 0.35 : share, distance);
    if (triangles(model) > triangles(last) * 0.75) continue;
    levels.push({ model, distance }); last = model;
  }
  return { ...piece, levels };
}
