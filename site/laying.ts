// A line that finds its own way through land from a seed.
import { random } from "@moritzbrantner/asset-kit-core";
import type { ShowScene, Stage, Values } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { engineOf } from "../src/engines.ts";
import type { Ground } from "../src/line.ts";
import { Batch } from "../src/mesh.ts";
import { fbm, smooth } from "../src/noise.ts";
import { join } from "../src/join.ts";
import { lay } from "../src/railway.ts";
import { seek } from "../src/seek.ts";
import { coach } from "../src/stock.ts";
import { drawn } from "../src/train.ts";
import { works } from "../src/works.ts";
import { finishOf, styleChoice } from "./finish.ts";
import { type Spot, spruces } from "./spruce.ts";
import { type Cover, terrain } from "./terrain.ts";

/** Hills and hollows from a seed, lower along a winding valley. */
export const hills = (seed: number): Ground => (x, z) => {
  const big = fbm(x * 0.0075, seed * 1.7, z * 0.0075, 100 + seed, 3) - 0.5, mid = fbm(x * 0.024, seed, z * 0.024, 200 + seed, 3) - 0.5, valley = Math.abs(z - 45 * Math.sin(x / 95 + seed)), back = Math.max(0, -z - 160);
  return 104 * big + 19 * mid + 22 * smooth(20, 150, valley) + 0.24 * back + smooth(0, 300, back) * 130 * (fbm(x * 0.005, 3, z * 0.005, 300 + seed, 4) - 0.2);
};
const START = 12.6, view: { position: [number, number, number]; target: [number, number, number]; fov: number } = { position: [-172, 27, 132], target: [-72, -3, 50], fov: 44 };
async function build(stage: Stage, v: Values) {
  const { style, finish } = await finishOf(stage, String(v.style)), seed = Number(v.seed), ground = hills(seed), radius = Number(v.radius), limits = { ...style.limits, grade: Number(v.grade) / 100 }, object = new THREE.Group(), end = 235;
  const found = seek({ x: -end, z: 0 }, { x: end, z: 0 }, limits, ground, { seed, tries: 26, corners: 2, radius, stray: 95, step: 20 }), l = found.line, w = works(l, ground, style), laid = lay(w, finish, { seed, stones: 0, detail: 1 });
  const cover: Cover = (x, z, steep, moved) => { const n = fbm(x * 0.05, 2, z * 0.05, 41, 3), rock = smooth(0.85, 1.3, steep + (n - 0.5) * 0.5), forest = smooth(0.38, 0.72, n) * (1 - rock); return [forest * 0.85, Math.min(1, smooth(0.25, 0.9, Math.abs(moved)) * 0.85) * (1 - rock), rock, 0]; };
  object.add(join(laid.object), await terrain(w, { cover, centre: [-20, 45], near: 140, cell: 1.2, radius: 620, tint: style.ground as [number, number, number] }));
  const r = random(`laying/${seed}`), trees: Spot[] = [], eye = view.position;
  for (let i = 0; i < 7000 && trees.length < 1500; i++) { const near = i < 5000, x = r.range(-1, 1) * (near ? 270 : 560), z = near ? r.range(-220, 150) : r.range(-560, -200), y = w.ground(x, z), on = w.nearest.find(x, z), steep = Math.hypot(w.ground(x + 1, z) - y, w.ground(x, z + 1) - y); if ((on && Math.abs(on.off) < 12) || steep > 1 || r() > smooth(0.44, 0.62, fbm(x * 0.05, 2, z * 0.05, 41, 3)) + 0.02) continue; trees.push({ x, y, z, size: r.range(6, 14) }); }
  object.add(spruces(trees, eye, { near: 80 }));
  // A red board stands wherever a limit is broken.
  const marks = new Batch(style.span, "marks", 1);
  for (const f of l.faults) for (const s of [f.from, (f.from + f.to) / 2, f.to]) { const at = l.at(Math.max(0, Math.min(l.length - 0.01, s))).p; marks.move(at.x, at.y, at.z, () => { marks.rod("paint", [0, 0, 3], [0, 9, 3], 0.12, { tint: [1, 1, 1] }); marks.box("red", [0, 8.2, 3], [2.6, 1.9, 0.12], {}); }); }
  const boards = marks.build(finish, "marks"); boards.traverse((o) => { o.userData.guide = true; }); object.add(boards);
  const engine = engineOf(style, finish, { detail: 1 }), all = [engine, ...(engine.tender ? [engine.tender] : []), ...[1, 2, 3].map((k) => coach(style, finish, { seed: k, detail: 1 }))], places = drawn(all.map((q) => q.spec), 0, 0), speed = 11, long = 20 - places.at(-1)!;
  object.add(...all.map((q) => q.object));
  const total = (k: string) => w.spans.filter((q) => q.kind === k).reduce((n, q) => n + q.to - q.from, 0);
  // Look at the train where the usual view would miss it.
  const front = (t: number) => 6 + ((t * speed) % (l.length + long)), seen = l.at(Math.min(l.length - 1, Math.max(0, front(START) + places[1]))).p, usual = Math.atan2(view.target[2] - eye[2], view.target[0] - eye[0]), off = Math.atan2(seen.z - eye[2], seen.x - eye[0]) - usual, turn = Math.sign(off) * Math.max(0, Math.abs(off) - 0.16), far = Math.hypot(view.target[0] - eye[0], view.target[2] - eye[2]);
  return {
    object, seconds: 60, camera: { ...view, target: [eye[0] + Math.cos(usual + turn) * far, view.target[1], eye[2] + Math.sin(usual + turn) * far] as [number, number, number] },
    sample(t: number) { const head = front(t); all.forEach((q, i) => { const s = head + places[i]; q.object.visible = s > 1 && s < l.length - 1; if (q.object.visible) q.put(l, s); }); },
    facts: () => ({ Length: `${l.length.toFixed(0)} m`, "Lines tried": found.tried, "Cost against the straight way": `${((found.cost / found.straight) * 100).toFixed(0)} %`, Bridges: `${total("bridge").toFixed(0)} m`, Tunnels: `${total("tunnel").toFixed(0)} m`, "Earth dug and filled": `${w.volume.cut.toFixed(0)} and ${w.volume.fill.toFixed(0)} m³`, "Limits broken": l.faults.length ? [...new Set(l.faults.map((f) => f.text))].slice(0, 2).join(". ") : "none" }),
  };
}
export const laying: ShowScene = {
  id: "laying", title: "A line that finds its way", text: "Change the land, the steepest grade or the radius. The line is sought again, and with it the cuttings, the banks, the bridges and the tunnels. A red board stands wherever a limit had to be broken.",
  mood: "day", ground: "none", haze: 0.0009, duration: 60, start: START, turnSky: -46, camera: view,
  controls: [styleChoice, { key: "seed", label: "Land", type: "seed", value: 84 }, { key: "grade", label: "Steepest grade", type: "range", min: 0.5, max: 6, step: 0.5, value: 3, unit: "%" }, { key: "radius", label: "Radius of the curves", type: "range", min: 60, max: 400, step: 10, value: 150, unit: "m" }],
  build,
};
