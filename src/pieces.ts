// The pieces that go into the kit's files, for one style: models with their coarser levels, the shapes to collide with, the
// clips, and the numbers a game needs to join track, turn wheels and move signals.
import type { Collision, MadePiece } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { bridge } from "./bridge.ts";
import { type Engine, engineOf } from "./engines.ts";
import { type Finish, V } from "./mesh.ts";
import { smooth } from "./noise.ts";
import { diamond, flatWay, type Junction, turnout } from "./points.ts";
import { lining, portal } from "./portal.ts";
import { levelCrossing, signal } from "./signals.ts";
import { platform, platformEdge, signalBox } from "./station.ts";
import { coach, type Vehicle, wagon } from "./stock.ts";
import { course, leastSpeed, type Piece, pieces as stunts, stuntCar, stuntTrack } from "./stunt.ts";
import type { Style } from "./styles.ts";
import { layJunction, track } from "./track.ts";
import type { Way } from "./way.ts";
import { formationDepth, portalTop } from "./works.ts";
import { WIRE, wires } from "./wires.ts";

const round = (x: number, n = 4) => Math.round(x * 10 ** n) / 10 ** n + 0, list = (v: THREE.Vector3) => v.toArray().map((x) => round(x));
/** Where a way starts and ends, so that the next piece can be joined to it, and points along it for a train to follow. */
const joins = (way: Way, points = 0) => ({ lengthMetres: round(way.length), start: { at: list(way.at(0).p), ahead: list(way.at(0).ahead), up: list(way.at(0).up) }, end: { at: list(way.at(way.length - 1e-6).p), ahead: list(way.at(way.length - 1e-6).ahead), up: list(way.at(way.length - 1e-6).up) }, ...(points ? { path: Array.from({ length: points + 1 }, (_, i) => { const f = way.at(Math.min(way.length - 1e-6, (way.length * i) / points)); return { at: list(f.p), ahead: list(f.ahead), up: list(f.up) }; }) } : {}) });
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id?: string) => ({ min: [x0, y0, z0], max: [x1, y1, z1], ...(id ? { id } : {}) });
/** A flat band along a way, to drive on. */
function band(way: Way, half: number, step: number): Collision {
  const n = Math.ceil(way.length / step), vertices: number[][] = [], triangles: number[][] = [];
  for (let i = 0; i <= n; i++) { const f = way.at(Math.min(way.length - 1e-6, (way.length * i) / n)); for (const e of [-1, 1]) vertices.push(list(f.p.addScaledVector(f.right, e * half))); if (i) { const a = i * 2 - 2; triangles.push([a, a + 1, a + 2], [a + 1, a + 3, a + 2]); } }
  return { mesh: { vertices, triangles } };
}
/** Record what moves in one turn of something as a clip. Nodes that do not come back to where they began are left out, because the clip would jump. */
export function clipOf(object: THREE.Object3D, name: string, seconds: number, set: (share: number) => void, options: { steps?: number; loop?: boolean } = {}): THREE.AnimationClip {
  const { steps = 48, loop = true } = options, nodes: THREE.Object3D[] = [], seen: { p: number[]; q: number[] }[][] = [], times = Array.from({ length: steps + 1 }, (_, i) => (seconds * i) / steps), last = new THREE.Quaternion();
  object.traverse((o) => { if (o !== object && o.name) nodes.push(o); });
  for (let i = 0; i <= steps; i++) { set(i / steps); seen.push(nodes.map((o) => ({ p: o.position.toArray(), q: o.quaternion.toArray() }))); }
  set(0);
  const tracks: THREE.KeyframeTrack[] = [];
  nodes.forEach((o, k) => {
    const ps = seen.map((r) => r[k].p), qs = seen.map((r) => r[k].q), far = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i])), turn = (a: number[], b: number[]) => 1 - Math.abs(a.reduce((n, x, i) => n + x * b[i], 0));
    if (loop && (far(ps[0], ps[steps]) > 1e-3 || turn(qs[0], qs[steps]) > 1e-5)) return;
    if (ps.some((p) => far(p, ps[0]) > 1e-5)) tracks.push(new THREE.VectorKeyframeTrack(`${o.name}.position`, times, ps.flat()));
    if (qs.some((q) => turn(q, qs[0]) > 1e-9)) { last.fromArray(qs[0]); tracks.push(new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, qs.flatMap((q) => { const n = new THREE.Quaternion().fromArray(q); if (n.dot(last) < 0) n.set(-n.x, -n.y, -n.z, -n.w); last.copy(n); return n.toArray(); }))); }
  });
  return new THREE.AnimationClip(name, seconds, tracks);
}
const names = (o: THREE.Object3D) => { const out: string[] = []; o.traverse((n) => { if (n !== o && n.name && !n.name.includes(":")) out.push(n.name); }); return out; };
/** A piece, and how to build it with less detail for use from a distance. */
export type RailPiece = MadePiece & { far?: () => THREE.Object3D };
export function* piecesOf(s: Style, finish: Finish): Generator<RailPiece> {
  const piece = (key: string, title: string, family: string, rest: Omit<RailPiece, "key" | "title" | "family">): RailPiece => ({ key: `${s.id}-${key}`, title: `${s.title}: ${title}`, family, tags: [s.id], ...rest });
  const { gauge } = s.limits, narrow = gauge < 1.2, deep = formationDepth(s), half = s.formation, bed = (length: number) => ({ boxes: [box(0, -deep, -half, length, 0, half)] }), coarse = [{ share: 0.3, distance: 25 }, { share: 0.08, distance: 70 }], straight = (length: number) => flatWay([{ length, k: 0 }]);
  // Track.
  yield piece("track-12m", "track, 12 m", "Track", { model: track(straight(12), s, finish, { stones: 8 }), far: () => track(straight(12), s, finish, { stones: 0, detail: 1 }), collision: bed(12), reduce: coarse, data: { gaugeMetres: gauge, ...joins(straight(12)) } });
  const radius = Math.ceil(s.limits.radius / 50) * 50, bow = flatWay([{ length: 12, k: 1 / radius }]);
  yield piece("track-curve", `track, 12 m, curve of ${radius} m`, "Track", { model: track(bow, s, finish, { stones: 8 }), far: () => track(bow, s, finish, { stones: 0, detail: 1 }), collision: band(bow, half, 2), reduce: coarse, data: { gaugeMetres: gauge, radiusMetres: radius, ...joins(bow, 4) } });
  const r = narrow ? 100 : 190, angle = Math.atan(narrow ? 1 / 6 : 1 / 8), junctions: [string, string, Junction][] = [["points-right", "points, right", turnout({ gauge, head: s.rail.head, radius: r, angle })], ["points-left", "points, left", turnout({ gauge, head: s.rail.head, radius: r, angle, hand: "left" })], ["crossing", "crossing, 1 in 4", diamond({ gauge, head: s.rail.head, angle: Math.atan(1 / 4) })]];
  for (const [key, title, j] of junctions) { const laid = layJunction(j, s, finish, { stones: 14 }), size = new THREE.Box3().setFromObject(laid.object); yield piece(key, title, "Track", { model: laid.object, far: () => layJunction(j, s, finish, { detail: 1 }).object, keep: [...laid.blades, "stretcher"], ...(laid.blades.length ? { clips: [clipOf(laid.object, "throw", 2, laid.set, { loop: false, steps: 12 })] } : {}), collision: { boxes: [box(size.min.x, -deep, size.min.z, size.max.x, 0, size.max.z)] }, reduce: coarse, data: laid.data }); }
  // Works.
  const span = 48, high = 15, way = straight(span), ground = (x: number) => -deep - 0.02 - (high - deep) * smooth(0, 10, Math.min(x, span - x)), made = bridge(way, 0, span, ground, s, finish, { seed: 2 }), over = (detail: number) => { const all = new THREE.Group(); all.add((detail > 1 ? made : bridge(way, 0, span, ground, s, finish, { seed: 2, detail })).object, track(way, s, finish, { stones: 0, detail: 1, caps: false, ...(made.open ? { ballast: false, sleepers: false } : { walls: true, half: made.room }) })); return all; };
  yield piece("bridge", `${s.crossing === "masonry" ? "viaduct" : s.crossing === "trestle" ? "trestle" : "girder bridge"}, 48 m`, "Works", { model: over(2), far: () => over(1), collision: { boxes: [box(0, -deep - 0.9, -half, span, 0, half, "deck"), ...made.piers.map((p, i) => box(p.s - 1, -high, -half * 0.8, p.s + 1, -deep - 0.9, half * 0.8, `pier-${i}`))] }, reduce: [{ share: 0.3, distance: 60 }, { share: 0.08, distance: 160 }], data: { ...joins(way), clearSpanMetres: round(made.clear, 2), piers: made.piers.map((p) => ({ at: round(p.s, 2), highMetres: round(p.high, 2) })) } });
  const mouth = new THREE.Group(), hole = straight(9), inside = new THREE.Group(); inside.add(portal(hole, 0, 1, s, finish, { seed: 3 }), lining(hole, 0, 9, s, finish, { ends: [true, false], seed: 3 })); inside.rotation.y = Math.PI; mouth.add(inside); // The front faces +X like a vehicle, and the tunnel runs back along -X.
  const size = new THREE.Box3().setFromObject(mouth), w = s.tunnel.half;
  yield piece("portal", "tunnel portal", "Works", { model: mouth, collision: { boxes: [box(-1, -deep, size.min.z, 0.5, portalTop(s), -w), box(-1, -deep, w, 0.5, portalTop(s), size.max.z), box(-1, s.tunnel.high, -w, 0.5, portalTop(s), w), box(-9, -deep, -w - 0.6, -1, s.tunnel.high, -w), box(-9, -deep, w, -1, s.tunnel.high, w + 0.6)] }, reduce: [{ share: 0.3, distance: 45 }, { share: 0.1, distance: 120 }], data: { clearMetres: { wide: s.tunnel.half * 2, high: s.tunnel.high } } });
  // Trains.
  const vehicle = (key: string, title: string, make: (detail: number) => Vehicle & Partial<Engine>, extra: (q: Vehicle & Partial<Engine>) => Record<string, unknown> = () => ({})) => {
    const q = make(2);
    const size = new THREE.Box3().setFromObject(q.object), wheels = q.spec.trucks.flatMap((t, i) => t.axles.map((x, k) => ({ node: `axle-${i}-${k}`, atMetres: round(t.at + x), radiusMetres: t.radius }))), large = Math.max(...wheels.map((x) => x.radiusMetres)), turn = 2 * Math.PI * large;
    q.notch?.(0.75); q.roll(0);
    const clip = clipOf(q.object, "run", 2, (k) => q.roll(k * turn), { steps: q.gear ? 48 : 24 }); q.roll(0);
    return piece(key, title, "Trains", {
      model: q.object, far: () => { const less = make(1); less.notch?.(0.75); less.roll(0); return less.object; }, clips: [clip], keep: names(q.object).filter((n) => !/^body$/.test(n)), collision: { boxes: [box(size.min.x, size.min.y + 0.25, size.min.z, size.max.x, size.max.y, size.max.z)] }, reduce: [{ share: 0.35, distance: 30 }, { share: 0.1, distance: 90 }],
      data: { gaugeMetres: gauge, lengthMetres: round(q.spec.length), middleMetres: round(q.middle), tonnes: q.spec.tonnes, trucks: q.spec.trucks.map((t, i) => ({ node: `truck-${i}`, atMetres: round(t.at) })), carries: q.spec.carries, wheels, clipRunMetres: round(turn), ...extra(q) },
    });
  };
  const small = (detail: number) => ({ detail });
  yield vehicle("engine", s.id === "electric" ? "electric engine" : "steam engine", (d) => engineOf(s, finish, small(d)), (q) => ({ ...(q.chimney ? { chimney: q.chimney.map((x) => round(x)), beatMetres: round(q.beat!) } : {}), ...(q.gear ? { reverser: 0.75 } : {}) }));
  if (s.id === "victorian" || s.id === "frontier") yield vehicle("tender", "tender", (d) => engineOf(s, finish, small(d)).tender!);
  yield vehicle("coach", "coach", (d) => coach(s, finish, small(d)));
  for (const k of ["coal", "van", "flat"] as const) yield vehicle(`wagon-${k}`, k === "coal" ? "coal wagon" : k === "van" ? "van" : "wagon with logs", (d) => wagon(s, finish, k, small(d)));
  // Signals and the station.
  const sign = signal(s, finish), tall = new THREE.Box3().setFromObject(sign.object).max.y;
  yield piece("signal", "signal", "Signals", { model: sign.object, far: () => signal(s, finish, small(1)).object, keep: names(sign.object).filter((n) => n !== "post"), clips: [clipOf(sign.object, "clear", 1, sign.set, { loop: false, steps: 12 })].filter((c) => c.tracks.length), collision: { boxes: [box(-0.2, 0, -0.2, 0.2, tall, 0.2)] }, reduce: [{ share: 0.3, distance: 25 }], data: { facesTrainsAlong: "+X", moves: sign.data, lamps: names(sign.object).filter((n) => n.startsWith("lamp")) } });
  const gate = levelCrossing(s, finish, { wide: 5 });
  yield piece("level-crossing", "level crossing", "Signals", { model: gate.object, far: () => levelCrossing(s, finish, { wide: 5, detail: 1 }).object, keep: names(gate.object).filter((n) => n !== "crossing"), clips: [clipOf(gate.object, "close", 7, (k) => gate.set(k, 0), { loop: false, steps: 24 })], collision: { boxes: [box(-2.5, -0.2, -half, 2.5, 0, half, "deck")] }, reduce: [{ share: 0.3, distance: 30 }], data: { roadWideMetres: 5, moves: gate.data } });
  const cabin = signalBox(s, finish), room = new THREE.Box3().setFromObject(cabin);
  yield piece("signal-box", "signal box", "Station", { model: cabin, far: () => signalBox(s, finish, small(1)), collision: { boxes: [box(room.min.x + 0.5, 0, room.min.z + 0.6, room.max.x - 1, room.max.y - 0.6, room.max.z - 0.6)] }, reduce: [{ share: 0.3, distance: 35 }, { share: 0.1, distance: 90 }], data: { facesTrackAlong: "-Z" } });
  const edge = platformEdge(s);
  yield piece("platform", "platform with a shelter, 18 m", "Station", { model: platform(s, finish, 18, { wide: 3.4 }), far: () => platform(s, finish, 18, { wide: 3.4, detail: 1 }), collision: { boxes: [box(-9, -deep, edge.near, 9, edge.high, edge.near + 3.4)] }, reduce: [{ share: 0.3, distance: 35 }, { share: 0.1, distance: 90 }], data: { trackMiddleAtZ: 0, edgeAtZ: edge.near, highMetres: edge.high } });
  if (s.wires) { const line = straight(42), hung = wires(line, s, finish, 0.01, 41.99, { pitch: 42 }); yield piece("wires-42m", "masts and wire, 42 m", "Track", { model: hung.object, collision: { boxes: [-0.01, 41.99].map((x) => box(x - 0.15, -1, half - 0.25, x + 0.15, 7.6, half + 0.05)) }, reduce: [{ share: 0.35, distance: 50 }], data: { wireHeightMetres: WIRE.height } }); }
  // Stunt track.
  const start = { p: V(0, 1.3, 0), ahead: V(1, 0, 0) }, parts: [string, string, (Piece | Piece[])[]][] = [["stunt-straight", "stunt track, straight, 10 m", [stunts.straight(10)]], ["stunt-loop", "stunt track, loop of 11 m", [stunts.straight(4), stunts.loop(11, 2.2, 2.6), stunts.straight(4)]], ["stunt-corkscrew", "stunt track, full roll", [stunts.straight(2), stunts.corkscrew(30), stunts.straight(2)]], ["stunt-turn", "stunt track, banked half turn", [stunts.straight(2), stunts.turn(Math.PI, 15, 0.95), stunts.straight(2)]]];
  for (const [key, title, make] of parts) { const c = course(make, start), least = key === "stunt-loop" ? { leastSpeedMetresPerSecond: round(leastSpeed(c, 0, c.length - 0.1), 2) } : {}; yield piece(key, title, "Stunts", { model: stuntTrack(c, s, finish, { seed: 2 }).object, far: () => stuntTrack(c, s, finish, { seed: 2, detail: 1 }).object, collision: band(c, 0.62, 0.8), reduce: [{ share: 0.35, distance: 35 }, { share: 0.12, distance: 100 }], data: { ...joins(c, Math.ceil(c.length / 1.5)), ...least } }); }
  // It is small, so it needs no third level.
  yield { ...vehicle("stunt-car", "stunt car", (d) => stuntCar(s, finish, small(d))), reduce: [{ share: 0.35, distance: 30 }] };
}
