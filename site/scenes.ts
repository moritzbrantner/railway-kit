import type { ShowScene } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { engineOf } from "../src/engines.ts";
import { diamond, flatWay, turnout } from "../src/points.ts";
import { coach, wagon, type WagonKind } from "../src/stock.ts";
import { layJunction, track } from "../src/track.ts";
import { drawn } from "../src/train.ts";
import { finishOf, styleChoice } from "./finish.ts";
import { place } from "./place.ts";
import { laying } from "./laying.ts";
import { passing } from "./station.ts";
import { stunts } from "./stunts.ts";
import { valley } from "./valley.ts";

const points: ShowScene = {
  id: "points", title: "Points and crossings", text: "Pick a radius and an angle. The blades, the frog and the check rails follow from the two routes alone, and a wheelset is rolled through both before it is drawn.",
  mood: "day", ground: "none", turnSky: -62, duration: 12, start: 2, camera: { position: [-2.4, 2.0, 3.9], target: [4.2, -0.1, 0.2], fov: 42 },
  controls: [
    styleChoice,
    { key: "kind", label: "Kind", type: "choice", options: [{ value: "right", label: "Points, right" }, { value: "left", label: "Points, left" }, { value: "diamond", label: "Crossing" }], value: "right" },
    { key: "radius", label: "Radius", type: "range", min: 60, max: 400, step: 10, value: 120, unit: "m" },
    { key: "one", label: "Angle, 1 in", type: "range", min: 1, max: 14, step: 0.5, value: 7 },
  ],
  async build(stage, v) {
    const { style, finish } = await finishOf(stage, String(v.style)), gauge = style.limits.gauge, head = style.rail.head, angle = Math.atan(1 / Number(v.one));
    const j = v.kind === "diamond" ? diamond({ gauge, head, angle }) : turnout({ gauge, head, radius: Number(v.radius), angle: Math.min(angle, Math.atan(1 / 4)), hand: v.kind as "left" | "right" });
    const laid = layJunction(j, style, finish), object = new THREE.Group();
    // Plain track goes on from every end.
    const ends = new Map<string, THREE.Matrix4>();
    for (const r of j.routes) for (const end of [false, true]) { const f = r.at(end ? r.length : 0), out = end ? f.ahead : f.ahead.clone().negate(), m = new THREE.Matrix4().makeBasis(out, f.up, new THREE.Vector3().crossVectors(out, f.up)).setPosition(f.p); ends.set(f.p.toArray().map((x) => x.toFixed(2)).join(), m); }
    for (const m of ends.values()) { const more = track(flatWay([{ length: 36, k: 0 }]), style, finish, { stones: 10, detail: 1 }); more.applyMatrix4(m); object.add(more); }
    object.add(laid.object, await place(style, { eye: [-2.4, 2, 3.9], level: [-7, 7], look: [2, 7], seed: 2 }));
    return { object, sample(t) { laid.set(THREE.MathUtils.smoothstep(Math.abs(((t / 6) % 2) - 1), 0.4, 0.6)); }, facts: () => ({ Length: `${j.routes[0].length.toFixed(1)} m`, Frogs: j.frogs.length, "Frog angle": `${((j.frogs[0].angle * 180) / Math.PI).toFixed(1)}°` }) };
  },
};
const engine: ShowScene = {
  id: "engine", title: "Engine and valve gear", text: "Notch up and watch the block slide in the link. The valve's travel grows shorter and its lead stays the same. Every rod keeps its length, and the wheels roll without slip.",
  mood: "day", ground: "none", turnSky: -62, duration: 24, start: 1, camera: { position: [8.5, 2.1, 10.5], target: [-0.6, 1.75, 0], fov: 38 },
  controls: [
    styleChoice,
    { key: "notch", label: "Reverser", type: "range", min: -1, max: 1, step: 0.05, value: 0.8, live: true },
    { key: "behind", label: "Behind it", type: "choice", options: [{ value: "none", label: "Nothing" }, { value: "coach", label: "Coach" }, { value: "coal", label: "Coal" }, { value: "van", label: "Van" }, { value: "flat", label: "Logs" }], value: "none" },
  ],
  async build(stage, v) {
    const { style, finish } = await finishOf(stage, String(v.style)), way = flatWay([{ length: 80, k: 0 }]), object = new THREE.Group(), made = engineOf(style, finish), more = v.behind === "none" ? [] : [v.behind === "coach" ? coach(style, finish) : wagon(style, finish, v.behind as WagonKind)], all = [made, ...(made.tender ? [made.tender] : []), ...more], places = drawn(all.map((q) => q.spec), 0, 0);
    const land = await place(style, { eye: [8.5, 2.1, 10.5], look: [3, 6] }); land.position.x = 40;
    object.add(track(way, style, finish, { stones: 45 }), land, ...all.map((q) => q.object));
    object.position.x = -40;
    made.notch(Number(v.notch));
    const long = all.reduce((n, q) => n + q.spec.length, 0), back = (places.at(-1)! - all.at(-1)!.spec.length / 2 + made.spec.length / 2) / 2;
    return {
      object, camera: { position: [back + long * 0.42 + 1.8, 2.1, long * 0.66 + 4.6] as [number, number, number], target: [back + 0.7, 1.75, 0] as [number, number, number], fov: 38 },
      sample(t) { const at = 40 + 3.2 * Math.sin((t / 24) * Math.PI * 2); all.forEach((q, i) => q.put(way, at + places[i], { from: 40 + places[i] })); },
      set(n) { made.notch(Number(n.notch)); },
      facts: () => ({ Triangles: all.reduce((n, q) => n + q.triangles, 0), Length: `${all.reduce((n, q) => n + q.spec.length, 0).toFixed(1)} m` }),
    };
  },
};
export const scenes: ShowScene[] = [valley, passing, engine, points, laying, stunts];
