// The first scene: a train comes out of the mountain and crosses a valley high over its river. The land stays the same for
// every style. The line, the bridge, the portal and the train are laid anew on it.
import { random } from "@moritzbrantner/asset-kit-core";
import type { ShowScene, Stage, Values } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { engineOf } from "../src/engines.ts";
import { type Ground, line } from "../src/line.ts";
import { fbm, smooth } from "../src/noise.ts";
import { join } from "../src/join.ts";
import { lay } from "../src/railway.ts";
import { beats, Smoke } from "../src/smoke.ts";
import { coach, wagon } from "../src/stock.ts";
import { drawn } from "../src/train.ts";
import { works } from "../src/works.ts";
import { finishOf, styleChoice } from "./finish.ts";
import { type Spot, spruces } from "./spruce.ts";
import { type Cover, grass, terrain } from "./terrain.ts";
import { water } from "./water.ts";

const river: [number, number][] = Array.from({ length: 80 }, (_, i) => { const z = 190 - i * 6; return [riverAt(z), z]; });
function riverAt(z: number) { return 6 + 13 * Math.sin(z / 58 + 0.5) + 4 * Math.sin(z / 23); }
/** The natural land: a river's bed, a meadow beside it, a long slope to the left and a rock face to the right. */
export const mountain: Ground = (x, z) => {
  const u = x - riverAt(z), a = Math.abs(u), rough = fbm(x * 0.03, 0, z * 0.03, 5, 4) - 0.5, fine = fbm(x * 0.16, 3, z * 0.16, 9, 3) - 0.5;
  let y = -1.1 + 1.9 * smooth(5, 9.5, a) + 1.6 * smooth(9, 30, a);
  // Left: meadows, then forest that grows steeper.
  y += 27 * smooth(24, 105, -u) + 0.42 * Math.max(0, -u - 95) + 6 * rough * smooth(20, 60, -u);
  // Right: a wall of rock, broken into steps, with a slope of scree at its foot.
  const wall = 55 + 13 * (fbm(z * 0.035, 1, 7, 21, 3) - 0.5) + 5 * (fbm(z * 0.13, x * 0.05, 7, 23, 3) - 0.5), t = smooth(wall, wall + 24, u + 3.5 * fine), ledge = t + 0.05 * Math.sin(t * 19 + fbm(z * 0.05, 0, 2, 3, 2) * 6) * smooth(0, 0.2, t) * smooth(1, 0.8, t);
  y += 9 * smooth(26, wall + 4, u) + 48 * ledge + 0.5 * Math.max(0, u - wall - 20) + 9 * rough * smooth(20, 90, u);
  // Mountains behind.
  const far = Math.max(0, -z - 130), ridge = 1 - Math.abs(fbm(x * 0.0042, 8, z * 0.0042, 31, 5) * 2 - 1);
  y += smooth(0, 330, far) * (50 + 330 * ridge ** 2.2) * (0.35 + 0.65 * smooth(20, 170, a)) + smooth(0, 260, Math.max(0, a - 170)) * 230 * ridge ** 2;
  return y + fine * (0.35 + 2.6 * smooth(40, 80, u)) * smooth(7, 14, a);
};
const spots: Record<string, { bend: number; radius: number; coaches: number; /** Metres that the train is behind the others. */ late?: number }> = { alpine: { bend: 88, radius: 128, coaches: 4 }, victorian: { bend: 40, radius: 640, coaches: 4, late: 12 }, frontier: { bend: 84, radius: 170, coaches: 3 }, electric: { bend: 16, radius: 1420, coaches: 3, late: 34 } };
const cover: Cover = (x, z, steep, moved) => {
  const u = x - riverAt(z), a = Math.abs(u), n = fbm(x * 0.07, 2, z * 0.07, 41, 3), high = smooth(100, 190, mountain(x, z) + n * 60);
  const rock = Math.max(smooth(0.8, 1.35, steep + (n - 0.5) * 0.5), high * 0.9, smooth(-0.6, -2.2, moved) * 0.75), bed = 1 - smooth(6.5, 11.5, a + (n - 0.5) * 4), forest = smooth(0.42, 0.62, n) * smooth(30, 60, a) * (1 - rock), earth = Math.max(smooth(0.35, 1, Math.abs(moved)) * 0.55 * (1 - rock), 0.3 * smooth(0.6, 0.75, fbm(x * 0.2, 5, z * 0.2, 44, 2)));
  return [forest * 0.9, earth, rock, bed * (1 - rock)];
};
async function build(stage: Stage, v: Values) {
  const id = String(v.style), { style, finish } = await finishOf(stage, id), spot = spots[id], height = Number(v.height), object = new THREE.Group();
  const l = line([{ x: 215, z: spot.bend - 52 }, { x: 0, z: -52, radius: spot.radius }, { x: -330, z: spot.bend * 1.5 - 52 }], style.limits, { profile: [{ s: 0, y: height + 2.5 }, { s: 560, y: height - 1.5 }] });
  const w = works(l, mountain, style), laid = lay(w, finish, { seed: 3, stones: 5 });
  object.add(join(laid.object));
  const river2 = water(river, 9.5, 0, { resolution: 1024 });
  object.add(await terrain(w, { cover, centre: [0, -20], near: 105, cell: 1.0, radius: 720, tint: style.ground as [number, number, number] }), river2.object);
  // Woods on the slopes, thin on the meadow, and none on the line or in the way of the view.
  const eye: [number, number, number] = [-34, 14.4, -4], r = random("valley/woods"), trees: Spot[] = [];
  for (let i = 0; i < 9000 && trees.length < 1500; i++) {
    const near = i < 5200, x = near ? r.range(-230, 190) : r.range(-600, 600), z = near ? r.range(-240, 70) : r.range(-620, -120), y = w.ground(x, z), u = x - riverAt(z), a = Math.abs(u), steep = Math.hypot(w.ground(x + 1, z) - y, w.ground(x, z + 1) - y), thick = fbm(x * 0.018, 6, z * 0.018, 77, 3), on = w.nearest.find(x, z);
    if (steep > 1.05 || a < 15 || y > 175 || (on && Math.abs(on.off) < 11)) continue;
    // A clear cone from the eye to the bridge.
    const dx = x - eye[0], dz = z - eye[2], d = Math.hypot(dx, dz);
    if (z > -50 && x > -70 && x < 90 && r() > 0.03) continue;
    if (d < 22) continue;
    if (r() > smooth(0.38, 0.62, thick + (a > 60 ? 0.12 : -0.05)) + 0.03) continue;
    trees.push({ x, y, z, size: r.range(9, 20) * (0.7 + 0.5 * thick) * (1 - 0.45 * smooth(90, 170, y)) });
  }
  object.add(spruces(trees, eye, { near: 95 }));
  object.add(grass(w.ground, cover, [eye[0] + 7, eye[2] - 9], { count: 7000, cards: 26000, reach: 17, far: 85, seed: 4, keepOff: (x, z) => Math.abs(x - riverAt(z)) < 8.5 }));
  // The train.
  const engine = engineOf(style, finish), kinds = v.train === "goods", rest = Array.from({ length: spot.coaches + (kinds ? 3 : 0) }, (_, i) => (kinds ? wagon(style, finish, (["coal", "van", "flat"] as const)[i % 3], { seed: i + 1, detail: 1 }) : coach(style, finish, { seed: i + 1, detail: i < 2 ? 2 : 1 }))), all = [engine, ...(engine.tender ? [engine.tender] : []), ...rest], places = drawn(all.map((q) => q.spec), style.couplingSlack, 0), long = -places.at(-1)! + 20;
  object.add(...all.map((q) => q.object));
  engine.notch(0.45);
  const speed = Math.min(style.limits.speed, 13) * 0.72, span = l.length - 10 + long, seconds = 60, gone = (t: number) => (t * speed + span - (spot.late ?? 0)) % span, head = (t: number) => 8 + gone(t), smoke = new Smoke({ life: 9, clouds: 4, most: 170, color: style.smoke, bright: 1.5, shade: "#7d8494", sun: [0.75, 0.35], haze: { color: "#8f98a6", thick: 0.0011 } }), wind = new THREE.Vector3(-0.5, 0.1, -0.7);
  if (engine.chimney) object.add(smoke.object);
  return {
    object, seconds,
    camera: { position: [eye[0], eye[1], eye[2]] as [number, number, number], target: [2, 13.6, -52] as [number, number, number], fov: 48 },
    sample(t: number) {
      const at = head(t);
      all.forEach((q, i) => { const s = at + places[i]; q.object.visible = s > 0 && s < l.length; if (q.object.visible) q.put(l, s); });
      river2.sample(t);
      if (engine.chimney) {
        const [cx, cy] = engine.chimney, start = t - gone(t) / speed;
        smoke.show(beats((q) => (q - start) * speed + 8, engine.beat, t, Math.min(smoke.life, t - start + 0.001)).flatMap(({ time, count }) => {
          const s = (time - start) * speed + 8 - engine.middle + cx; if (s < 0 || s > l.length || w.kindAt(s).kind === "tunnel") return [];
          const f = l.at(s); return [{ p: f.p.clone().addScaledVector(f.up, cy), v: f.ahead.clone().multiplyScalar(speed * 0.5).add(new THREE.Vector3(0, 5.2, 0)), age: t - time, seed: count, size: 0.26, strength: 0.62 }];
        }), wind);
      }
    },
    facts: () => { const b = laid.bridges.sort((x, y) => y.to - y.from - x.to + x.from)[0], high = Math.max(...(b?.piers.map((q) => q.high) ?? [0])); return { ...(b ? { Bridge: `${(b.to - b.from).toFixed(0)} m, ${b.piers.length - 1} spans`, "Greatest height": `${high.toFixed(1)} m`, "Clear span": `${b.clear.toFixed(1)} m` } : {}), Tunnels: laid.tunnels, "Steepest grade": `${(Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(l.grade((l.length * i) / 60)))) * 100).toFixed(1)} %`, Faults: l.faults.length }; },
  };
}
export const valley: ShowScene = {
  id: "valley", title: "Over the valley", text: "One line, one valley, four ways to build. Change the height of the line and the bridge, the banks and the tunnel are worked out again. Each puff hangs where the chimney was when the piston let it go.",
  mood: "dusk", ground: "none", haze: 0.0011, duration: 60, start: 25, turnSky: -25, camera: { position: [-34, 14.4, -4], target: [2, 13.6, -52], fov: 48 },
  controls: [styleChoice, { key: "height", label: "Height of the line", type: "range", min: 12, max: 30, step: 1, value: 23, unit: "m" }, { key: "train", label: "Train", type: "choice", options: [{ value: "coaches", label: "Coaches" }, { value: "goods", label: "Goods" }], value: "coaches" }],
  build,
};
