// A quiet place in the hills for the scenes that show one thing: a level strip along X with a meadow, woods and mountains behind.
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import type { Ground } from "../src/line.ts";
import { fbm, smooth } from "../src/noise.ts";
import type { Style } from "../src/styles.ts";
import { formationDepth } from "../src/works.ts";
import { type Spot, spruces } from "./spruce.ts";
import { type Cover, grass, terrain } from "./terrain.ts";

export async function place(style: Style, options: { eye: [number, number, number]; /** Level land from here to there, across the track. */ level?: [number, number]; /** Where grass is thick. */ look?: [number, number]; seed?: number; /** No track lies here, so grass grows everywhere. */ bare?: boolean }): Promise<THREE.Group> {
  const { eye, level = [-5, 6], look = [eye[0] * 0.6, eye[2] * 0.6], seed = 1, bare = false } = options, deep = formationDepth(style), group = new THREE.Group();
  const off = (z: number) => Math.max(0, z > 0 ? z - level[1] : level[0] - z), ground: Ground = (x, z) => {
    const away = off(z), back = z < 0 ? 1 : 0, n = fbm(x * 0.021, seed, z * 0.021, 12, 4) - 0.5, fine = fbm(x * 0.13, 5 + seed, z * 0.13, 13, 3) - 0.5;
    return -deep + (back ? 0.05 * away + 24 * smooth(22, 130, away) + 0.25 * Math.max(0, away - 110) : -0.03 * away + 30 * smooth(140, 400, away)) + (8 * n + 0.7 * fine) * smooth(3, 45, away) + back * smooth(70, 340, away) * 230 * Math.max(0, fbm(x * 0.005, 9 + seed, z * 0.005, 61, 5) - 0.27);
  };
  const cover: Cover = (x, z, steep) => { const n = fbm(x * 0.07, 2 + seed, z * 0.07, 41, 3), away = off(z), rock = smooth(0.9, 1.35, steep + (n - 0.5) * 0.4), forest = smooth(0.46, 0.62, n) * smooth(12, 40, away) * (1 - rock); return [forest * 0.9, bare ? 0 : (1 - smooth(-1.5, 2.5, (z > 0 ? z : -z) - style.formation - 0.8 + (n - 0.5) * 3)) * 0.85, rock, 0]; };
  group.add(await terrain({ ground, natural: ground, mouths: [], line: undefined as never }, { cover, centre: [0, 0], near: 48, cell: 0.7, radius: 620, tint: style.ground as [number, number, number] }));
  const r = random(`place/${seed}`), trees: Spot[] = [];
  for (let i = 0; i < 5200 && trees.length < 900; i++) { const near = i < 3200, x = r.range(-1, 1) * (near ? 150 : 480), z = near ? r.range(-190, level[0] - 8) : r.range(-470, -120), y = ground(x, z), steep = Math.hypot(ground(x + 1, z) - y, ground(x, z + 1) - y); if (steep > 1 || r() > smooth(0.4, 0.6, fbm(x * 0.028, 6 + seed, z * 0.028, 77, 3) + 0.05 * smooth(20, 60, -z)) + 0.03) continue; trees.push({ x, y, z, size: r.range(8, 18) }); }
  group.add(spruces(trees, eye, { near: 60, seed }), grass(ground, cover, look, { count: 5200, cards: 15000, reach: 13, far: 60, seed: 5 + seed, keepOff: (_, z) => !bare && Math.abs(z) < style.formation + 1 }));
  return group;
}
