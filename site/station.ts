// A passing station on a single line. Two trains meet in it, and every signal, blade and barrier follows from the interlocking.
import { random } from "@moritzbrantner/asset-kit-core";
import type { ShowScene, Stage, Values } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { engineOf } from "../src/engines.ts";
import { type Call, Interlocking, playStation } from "../src/interlock.ts";
import { type Ground, line } from "../src/line.ts";
import { fbm, smooth } from "../src/noise.ts";
import { lay } from "../src/railway.ts";
import { join } from "../src/join.ts";
import { levelCrossing, signal } from "../src/signals.ts";
import { beats, Smoke } from "../src/smoke.ts";
import { layStation, platform, signalBox, station, wayOf } from "../src/station.ts";
import { coach, type Vehicle, wagon } from "../src/stock.ts";
import type { Style } from "../src/styles.ts";
import { drawn } from "../src/train.ts";
import { formationDepth, works } from "../src/works.ts";
import { wires } from "../src/wires.ts";
import { finishOf, styleChoice } from "./finish.ts";
import { type Spot, spruces } from "./spruce.ts";
import { type Cover, grass, terrain } from "./terrain.ts";

/** A shelf of flat land between two hills, with a road over it at `road`. */
const shelf = (s: Style, end: number, line: number, apart: number, road: number): Ground => {
  const deep = formationDepth(s), mid = (end - line) / 2, half = (end + line) / 2;
  return (x, z) => {
    const across = Math.max(0, z > 0 ? z - apart - 5.5 : -z - 9), along = Math.max(0, Math.abs(x - mid) - half + 62), n = fbm(x * 0.02, 1, z * 0.02, 12, 4) - 0.5, fine = fbm(x * 0.12, 5, z * 0.12, 13, 3) - 0.5, back = z < 0 ? 1 : 0;
    let y = -deep + (back ? 0.3 * across + 28 * smooth(26, 120, across) + 0.3 * Math.max(0, across - 110) : -0.07 * across - 5 * smooth(25, 110, across) + 60 * smooth(150, 420, across));
    y += smooth(0, 58, along) * 26 * (1 + n) + (9 * n + 0.8 * fine) * smooth(4, 45, across + along * 0.8) + back * smooth(60, 330, across) * 210 * Math.max(0, fbm(x * 0.0055, 9, z * 0.0055, 61, 5) - 0.28);
    // The road is made up to the rails' height.
    const off = Math.abs(x - road), level = z < 0 ? -0.1 + 0.05 * Math.max(0, -z - 4) + 0.0012 * Math.max(0, -z - 4) ** 2 : -0.1 - 0.05 * Math.max(0, z - 4);
    return y + (level - y) * (1 - smooth(2.7, 6.5 + Math.min(18, across * 0.4), off)) * (1 - smooth(70, 120, across));
  };
};
async function build(stage: Stage, v: Values) {
  const id = String(v.style), { style, finish } = await finishOf(stage, id), narrow = style.limits.gauge < 1.2, st = station(style, { line: 150, platform: narrow ? 56 : 66, road: 6 }), lock = new Interlocking(st.plan), object = new THREE.Group(), end = st.end, road = 3, mid = (st.platform[0] + st.platform[1]) / 2;
  const l = line([{ x: -150, z: 0 }, { x: end, z: 0 }], { ...style.limits }, { profile: [{ s: 0, y: 0 }, { s: end + 150, y: 0 }] }), w = works(l, shelf(style, end, 150, st.apart, road), style);
  // The part between the hills is laid by the plan of the station, and the ends by the line.
  const tunnels = w.spans.filter((q) => q.kind === "tunnel" || q.kind === "cutting"), laid = layStation(st, style, finish, { stones: 6 });
  const still = new THREE.Group(); still.add(laid.object, lay({ ...w, spans: tunnels }, finish, { stones: 0, detail: 1, gaps: [[0, l.length]], wires: false }).object);
  const cover: Cover = (x, z, steep, moved) => { const n = fbm(x * 0.07, 2, z * 0.07, 41, 3), across = z > 0 ? z - st.apart : -z, on = 1 - smooth(2.1, 3, Math.abs(x - road) + (n - 0.5)), yard = (1 - smooth(3.4, 7, across + (n - 0.5) * 5)) * smooth(-14, -4, x) * smooth(end - 130, end - 150, x), rock = Math.max(smooth(0.9, 1.35, steep + (n - 0.5) * 0.4), smooth(-0.8, -2, moved) * 0.7), forest = smooth(0.44, 0.6, n) * smooth(14, 40, across) * (1 - rock); return [forest * 0.9 * (1 - on), Math.max(on, yard * 0.8, smooth(0.4, 1, Math.abs(moved)) * 0.5), rock * (1 - on), 0]; };
  object.add(await terrain(w, { cover, centre: [mid - 30, 8], near: 95, cell: 0.9, radius: 620, tint: style.ground as [number, number, number] }));
  const eye: [number, number, number] = [23, 3.1, 11.5], r = random("station/woods"), trees: Spot[] = [], box: [number, number] = [-3.6, narrow ? -5.4 : -6.2];
  for (let i = 0; i < 7000 && trees.length < 1100; i++) { const near = i < 4200, x = near ? r.range(-190, end + 30) : r.range(-450, 650), z = near ? (r() < 0.75 ? r.range(-190, -13) : r.range(20, 120)) : r.range(-480, -130), y = w.ground(x, z), steep = Math.hypot(w.ground(x + 1, z) - y, w.ground(x, z + 1) - y); if (Math.abs(x - road) < 7 || steep > 1 || Math.hypot(x - box[0], z - box[1]) < 11 || (z > 0 && x < 130) || (Math.abs(z) < 14 && x < 60) || r() > smooth(0.4, 0.6, fbm(x * 0.03, 6, z * 0.03, 77, 3)) + 0.06) continue; trees.push({ x, y, z, size: r.range(8, 19) }); }
  object.add(spruces(trees, eye, { near: 75 }), grass(w.ground, cover, [eye[0] - 4, eye[2] - 3], { count: 6000, cards: 20000, reach: 14, far: 70, seed: 5, keepOff: (x, z) => Math.abs(x - road) < 2.7 || (z > -4.4 && z < 4.4) || (x > 10 && x < end - 130 && z > -4.4 && z < st.apart + 4.4) || Math.hypot(x - box[0], z - box[1]) < 4 }));
  // What stands beside the track.
  const wide = st.apart - (narrow ? 3.12 : 3.44), island = platform(style, finish, st.platform[1] - st.platform[0] - 6, { wide }), cabin = signalBox(style, finish), gate = levelCrossing(style, finish, { wide: 5 });
  island.position.x = mid; cabin.position.set(box[0], w.ground(box[0], box[1] + 1.6) + 0.12, box[1]); cabin.rotation.y = Math.PI; gate.object.position.x = road;
  still.add(island, cabin); object.add(gate.object);
  const arms = Object.entries(st.plan.signals).map(([name, e]) => {
    const [section, x] = e.split("."), way = st.ways[section].main, f = way.at(x === "a" ? 0.5 : way.length - 0.5), g = signal(style, finish), east = x === "b", side = section === "one" ? -1 : 1, away = narrow ? 2.3 : 2.7;
    g.object.position.copy(f.p).add(new THREE.Vector3(name === "home-west" ? -6 : name === "home-east" ? 5 : 0, -formationDepth(style), side * away * (name === "home-west" ? 1 : 1)));
    g.object.rotation.y = east ? 0 : Math.PI;
    object.add(g.object);
    return { name, g };
  });
  if (style.wires) { const whole = st.ways, two = wires(whole.two.main, style, finish, 2, whole.two.main.length - 2, { seed: 4 }); still.add(two.object, wires(l, style, finish, 4, l.length - 4, { side: -1, seed: 3, hung: (s) => w.kindAt(s).kind === "tunnel" || Math.abs(s - 150 - box[0]) < 7 }).object); }
  object.add(join(still, [...Object.values(laid.points).flatMap((q) => q.blades), "stretcher"]));
  // Two trains and their timetable.
  const steam = engineOf(style, finish), other = engineOf(style, finish, { seed: 2, detail: 1 }), set = (e: typeof steam, rest: Vehicle[]) => [e, ...(e.tender ? [e.tender] : []), ...rest], up = set(steam, [1, 2].map((k) => coach(style, finish, { seed: k }))), down = set(other, id === "electric" ? [3, 4].map((k) => coach(style, finish, { seed: k, detail: 1 })) : (["coal", "van", "flat", "coal"] as const).map((k, i) => wagon(style, finish, k, { seed: i + 3 })));
  const long = (q: Vehicle[]) => q.reduce((n, x) => n + x.spec.length, 0), first = v.first === "goods", calls: Call[] = [{ train: "up", start: { section: "west", toward: "b" }, routes: ["home-west>one-east", "one-east>east.b"], length: long(up), speed: 9.5, waits: [0, 12], from: first ? 22 : 0 }, { train: "down", start: { section: "east", toward: "a" }, routes: ["home-east>two-west", "two-west>west.a"], length: long(down), speed: 9.5, waits: [0, 7], from: first ? 0 : 16 }], seconds = 110, play = playStation(lock, calls, seconds), last = play.moments.at(-1)!;
  const trains = { up, down }, run = Object.fromEntries(Object.entries(trains).map(([k, all]) => { const specs = all.map((q) => q.spec), places = drawn(specs, 0, 0).map((p) => p - specs[0].length / 2); all.forEach((q) => object.add(q.object)); return [k, { all, places, way: wayOf(st, last.trains[k].path) }]; }));
  const heads = Object.fromEntries(Object.keys(trains).map((k) => [k, (t: number) => play.at(t).trains[k].head]));
  const smoke = (["up", "down"] as const).map((k) => ({ k, engine: k === "up" ? steam : other, cloud: new Smoke({ life: 7, clouds: 4, most: 90, color: style.smoke, bright: 1.35, shade: "#7d8494", sun: [0.6, 0.5] }) })).filter((q) => q.engine.chimney); for (const q of smoke) object.add(q.cloud.object);
  const wind = new THREE.Vector3(-0.9, 0.1, -0.8);
  let now = play.at(0);
  return {
    object, seconds,
    sample(time: number) {
      const t = time % seconds; now = play.at(t);
      for (const [k, { all, places, way }] of Object.entries(run)) { const q = now.trains[k]; all.forEach((c, i) => { const s = q.head + places[i]; c.object.visible = !q.out && s - c.spec.length / 2 > 0 && s + c.spec.length / 2 < way.length; if (c.object.visible) c.put(way, s, { from: 0 }); }); }
      for (const [p, share] of Object.entries(now.blades)) laid.points[p].set(THREE.MathUtils.smoothstep(share, 0, 1));
      for (const a of arms) a.g.set(THREE.MathUtils.smootherstep(now.arms[a.name], 0, 1));
      gate.set(now.roads.road, t);
      for (const { k, engine, cloud } of smoke) {
        const { way } = run[k], [cx, cy] = engine.chimney!, half = engine.spec.length / 2;
        cloud.show(now.trains[k].out ? [] : beats(heads[k], engine.beat, t, Math.min(cloud.life, t)).flatMap(({ time: born, count }) => { const s = heads[k](born) - half - engine.middle + cx; if (s < 1 || s > way.length - 1) return []; const f = way.at(s), sp = play.at(born).trains[k].speed; if (w.kindAt(f.p.x + 150).kind === "tunnel") return []; return [{ p: f.p.clone().addScaledVector(f.up, cy), v: f.ahead.clone().multiplyScalar(sp * 0.5).add(new THREE.Vector3(0, 4.6, 0)), age: t - born, seed: count, size: 0.24, strength: 0.6 }]; }), wind);
      }
    },
    facts: () => ({ "Routes that can be set": lock.routes.size, "Locked now": now.state.set.join(", ") || "none", "Track taken": Object.keys(now.state.busy).join(", ") || "none", "Signals that show clear": Object.keys(now.state.clear).join(", ") || "none", Barriers: now.roads.road > 0.99 ? "down" : now.roads.road < 0.01 ? "up" : "moving" }),
  };
}
export const passing: ShowScene = {
  id: "station", title: "Two trains, one line", text: "A signal clears only when its route is locked, its blades have been felt to lie right, the track ahead is empty and the barriers are down. Each piece of track comes free as the last wheel leaves it.",
  mood: "day", ground: "none", haze: 0.0009, duration: 110, start: 16.3, camera: { position: [23, 3.1, 11.5], target: [3, 1.9, -1.2], fov: 44 },
  controls: [styleChoice, { key: "first", label: "First to come", type: "choice", options: [{ value: "coaches", label: "Coaches" }, { value: "goods", label: "Goods" }], value: "coaches" }],
  build,
};
