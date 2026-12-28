// Rails, sleepers, fastenings and ballast along any way. Sleepers are whole and stand at their true spacing, closer at a
// rail joint. What repeats is drawn as instances. Points and crossings are laid from the same parts.
import { random } from "@moritzbrantner/asset-kit-core";
import type { PathsD } from "clipper2-ts";
import * as THREE from "three";
import { Batch, type Finish, type P2, times, type Tint, V, type V3 } from "./mesh.ts";
import { fbm, smooth } from "./noise.ts";
import { type Blade, guardOffset, type Junction, type Side } from "./points.ts";
import { type Role, seatOf, type Style } from "./styles.ts";
import type { Frame, Way } from "./way.ts";

/** Outline of a rail from the gauge line outwards, seen along the way, for a rail on the right. `wide` is the width left of its head. */
export function railSection(s: Style, detail = 2, wide = s.rail.head): P2[] {
  const { high, head, foot, shape } = s.rail, c = head / 2, t = Math.min(0.0085, wide / 2), flat = shape === "flat", w = wide, mid = Math.min(c, wide / 2 + (c - wide / 2) * 0.5), web = Math.min(t, w / 2);
  const f = foot / 2, r = Math.min(0.012, w * 0.3);
  if (detail < 1) return [[mid - f, -high], [mid - f, -high + 0.02], [mid - web, -high * 0.6], [0, -0.034], [0, 0], [w, 0], [w, -0.034], [mid + web, -high * 0.6], [mid + f, -high + 0.02], [mid + f, -high]];
  const left: P2[] = flat
    ? [[mid - f, -high], [mid - f, -high + 0.011], [mid - web - 0.012, -high + 0.027], [mid - web, -high + 0.042], [mid - web, -0.05], [Math.min(0.004, w * 0.1), -0.036], [0, -0.03], [0, -r], [r * 0.35, -r * 0.3], [r, 0]]
    : [[mid - f + 0.012, -high], [mid - f, -high + 0.012], [mid - f, -high + 0.034], [mid - web, -high + 0.05], [mid - web, -0.054], [Math.min(0.004, w * 0.1), -0.04], [0, -0.034], [0, -r], [r * 0.35, -r * 0.3], [r, 0]];
  const right = left.map(([x, y]): P2 => [x < r + 1e-9 && y > -0.045 ? w - x : 2 * mid - x, y]).reverse();
  return [...left, ...right];
}
type Rows = { p: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 }[];
/** Places along a rail: `off` is how far its gauge line stands to the right of the middle. */
export function rowsOf(way: Way, off: (s: number) => number, from: number, to: number, step = 1): Rows {
  const n = Math.max(1, Math.ceil((to - from) / step - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => { const s = from + ((to - from) * i) / n, f = way.at(s); return { p: f.p.addScaledVector(f.right, off(s)), right: f.right, up: f.up }; });
}
/** One rail: rusty sides, and a head that wheels keep bright. */
export function rail(b: Batch, s: Style, rows: Rows, side: Side, options: { wide?: (i: number) => number; caps?: boolean } = {}) {
  const face = (list: P2[]): P2[] => (side > 0 ? list : list.map(([x, y]): P2 => [-x, y]).reverse()), wide = options.wide ?? (() => s.rail.head), at = (i: number) => face(railSection(s, b.detail, Math.max(0.003, wide(i)))), k = railSection(s, b.detail).length;
  const lean = rows, tint = times([1, 1, 1], 1);
  b.sweep("rail", lean, at, { caps: options.caps ?? true, tint });
  // The bright band lies a hair above the head and follows its crown.
  const crown = (i: number): P2[] => { const w = Math.max(0.003, wide(i)), r = Math.min(0.012, w * 0.3), h = 0.0006; return face(b.detail < 1 ? [[w * 0.06, h], [w * 0.94, h]] : [[r * 0.3, -r * 0.3 + h], [r, h], [w - r, h], [w - r * 0.3, -r * 0.3 + h]]); };
  b.sweep("railtop", lean, crown, { closed: false });
  return k;
}

/** What holds a rail on a sleeper, about the middle of the rail's foot at the height of its base. X runs along the rail, +Z points away from the track. */
function fastening(b: Batch, s: Style) {
  const { foot } = s.rail, f = foot / 2;
  if (b.detail < 2) {
    // From some way off a fastening is a few plain blocks of the same size and colour.
    const both = (put: (z: number) => void) => { put(-1); put(1); };
    if (s.fastening === "chair") {
      b.box("iron", [0, -0.02, 0], [0.19, 0.045, 0.37]); both((z) => b.box("iron", [0, 0.035, z * (f + (z < 0 ? 0.03 : 0.06))], [0.085, 0.11, 0.045]));
      b.box("timber", [0, 0.062, f + 0.022], [0.165, 0.058, 0.036], { tint: [0.95, 0.75, 0.55] }); both((z) => b.box("rust", [0, 0.008, z * 0.158], [0.12, 0.024, 0.028]));
    } else if (s.fastening === "plate") { b.box("rust", [0, -0.004, 0], [0.16, 0.024, foot + 0.14]); both((z) => b.box("rust", [z * 0.045, 0.027, z * (f + 0.026)], [0.045, 0.05, 0.055])); }
    else if (s.fastening === "spike") both((z) => b.box("rust", [z * 0.05, 0.022, z * f], [0.03, 0.03, 0.05]));
    else { b.box("iron", [0, -0.004, 0], [0.18, 0.008, foot + 0.03]); both((z) => { b.box("iron", [0, 0.012, z * (f + 0.03)], [0.09, 0.034, 0.04]); b.box("rust", [0.01, 0.042, z * (f + 0.014)], [0.11, 0.02, 0.05]); }); b.box("boards", [0, 0.01, 0], [0.1, 0.03, foot + 0.036], { tint: [0.16, 0.19, 0.24] }); }
    return;
  }
  switch (s.fastening) {
    case "chair": {
      b.box("iron", [0, -0.03, 0], [0.19, 0.028, 0.37], { bevel: 0.006 });
      b.box("iron", [0, -0.011, 0], [0.12, 0.018, 0.2], { bevel: 0.004 });
      for (const [z, lean] of [[-1, 0.012], [1, 0]] as const) {
        const inner = z < 0 ? f + 0.004 : f + 0.044, out = inner + 0.03;
        b.within(new THREE.Matrix4().makeRotationY(Math.PI / 2 * 1), () => b.plate("iron", z < 0 ? [[-out - 0.034 + 0, -0.016], [-inner - lean + 0, -0.016], [-inner + 0.002, 0.1], [-inner - 0.018, 0.1]].map(([x, y]): P2 => [-x, y]).reverse() : [[-out - 0.034, -0.016], [-inner, -0.016], [-inner, 0.098], [-inner - 0.02, 0.098]], 0.085, { bevel: 0.004 }));
        for (const x of [-0.055, 0.055]) if (z > 0 || x > 0) { b.latheTo("rust", [x, -0.018, z * 0.158], [x, 1, z * 0.158], [[0.017, 0], [0.017, 0.012], [0.01, 0.022], [0, 0.024]], { sides: 7 }); }
      }
      // The oak key, driven in on the outside and never quite straight.
      b.beam("timber", [-0.085, 0.062, f + 0.023], [0.08, 0.062, f + 0.021], 0.036, 0.058, { tint: [0.95, 0.75, 0.55], bevel: 0.006 });
      break;
    }
    case "plate":
      b.box("rust", [0, -0.008, 0], [0.16, 0.016, foot + 0.14], { bevel: 0.003 });
      for (const [x, z] of [[-0.045, -1], [0.045, 1]] as const) {
        const at = z * (f + 0.034);
        b.box("rust", [x, 0.016, z * (f + 0.018)], [0.05, 0.014, 0.075], { bevel: 0.004 });
        b.latheTo("rust", [x, 0.002, at], [x, 1, at], [[0.018, 0], [0.018, 0.026], [0.011, 0.028], [0.011, 0.052], [0, 0.054]], { sides: 8 });
      }
      break;
    case "spike":
      for (const [x, z] of [[-0.05, -1], [0.05, 1]] as const) {
        const at = z * (f + 0.007);
        b.box("rust", [x, 0.006, at], [0.016, 0.04, 0.016], { bevel: 0.002 });
        b.box("rust", [x, 0.03, at - z * 0.012], [0.03, 0.013, 0.046], { bevel: 0.004 });
      }
      break;
    case "clip":
      b.box("iron", [0, -0.004, 0], [0.18, 0.008, foot + 0.03], { bevel: 0.002 });
      for (const z of [-1, 1]) {
        b.box("iron", [0, 0.012, z * (f + 0.036)], [0.075, 0.034, 0.03], { bevel: 0.006 });
        b.box("boards", [0, 0.012, z * (f + 0.004)], [0.1, 0.03, 0.028], { tint: [0.16, 0.19, 0.24], bevel: 0.004 });
        const at = (x: number, y: number, d: number): V3 => [x, y, z * (f + d)];
        b.tube("rust", [at(-0.055, 0.03, 0.045), at(0.05, 0.03, 0.045), at(0.075, 0.045, 0.02), at(0.045, 0.045, -0.015), at(0.005, 0.034, -0.018), at(-0.03, 0.05, 0.0), at(-0.05, 0.048, 0.03)], 0.0085, { sides: 5, bend: 0.025, steps: 1 });
      }
  }
}
/** One sleeper with both of its fastenings, about the middle of the track at the height of the rails' tops. */
export function sleeperUnit(b: Batch, s: Style, options: { from?: number; to?: number; bare?: boolean } = {}) {
  const { length, wide, deep, rough, role } = s.sleeper, seat = seatOf(s), r = b.random, from = options.from ?? -length / 2, to = options.to ?? length / 2, tone = 0.82 + 0.36 * r(), tint: Tint = role === "dressed" ? [0.95 + tone * 0.05, 0.95 + tone * 0.05, 0.95] : [tone, tone * (0.96 + 0.06 * r()), tone * (0.92 + 0.1 * r())];
  if (role === "dressed" && b.detail > 0) {
    // A concrete sleeper is thinner in its middle and has shoulders that shed water.
    const at = (z: number) => { const mid = Math.max(0, 1 - Math.abs(z) / 0.45), end = Math.max(0, (Math.abs(z) - (length / 2 - 0.15)) / 0.15); return { top: -seat - mid * 0.03 - end * 0.03, w: wide * (1 - mid * 0.12) }; };
    const zs = [-length / 2, -length / 2 + 0.15, -0.5, -0.4, 0.4, 0.5, length / 2 - 0.15, length / 2];
    b.sweep(role, zs.map((z) => ({ p: V(0, at(z).top, z), right: V(-1, 0, 0), up: V(0, 1, 0) })), (i) => { const w = at(zs[i]).w / 2; return [[-w, -deep], [-w * 0.8, -0.02], [-w * 0.72, 0], [w * 0.72, 0], [w * 0.8, -0.02], [w, -deep]]; }, { tint });
  } else if (rough > 0.01 && b.detail > 1) {
    // Split ties: no two are of a size, and none lies quite square.
    const w = wide * (0.85 + 0.35 * r()), a = (r() - 0.5) * 0.05, dz = (r() - 0.5) * 0.16;
    b.beam(role, [-a, -seat - deep / 2, from + dz], [a, -seat - deep / 2, to + dz], w, deep, { rough, tint, up: [0, 1, 0] });
  } else b.beam(role, [0, -seat - deep / 2, from], [0, -seat - deep / 2, to], wide, deep, { rough: rough || undefined, tint, up: [0, 1, 0], bevel: 0.01 });
  if (!options.bare && b.detail > 0) b.both(() => b.move(0, -s.rail.high, s.limits.gauge / 2 + s.rail.head / 2, () => fastening(b, s)));
}

export const matrixOf = ({ p, ahead, up, right }: Frame) => new THREE.Matrix4().makeBasis(ahead, up, right).setPosition(p);
const take = (into: THREE.Group, from: THREE.Object3D) => { for (const child of [...from.children]) into.add(child); };
/** Draw what a batch holds at many places, one instanced mesh for each role. */
export function scatter(b: Batch, finish: Finish, places: THREE.Matrix4[], name: string): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  if (places.length) for (const mesh of b.build(finish, name).children as THREE.Mesh[]) {
    const many = new THREE.InstancedMesh(mesh.geometry, mesh.material, places.length);
    many.name = mesh.name;
    places.forEach((m, i) => many.setMatrixAt(i, m));
    many.computeBoundingSphere();
    group.add(many);
  }
  return group;
}

/** Where sleepers lie: whole ones, evenly spread between rail joints, with less room beside a joint. */
export function sleeperPlaces(length: number, s: Style, from = 0): number[] {
  const { spacing } = s.sleeper, { piece } = s.rail, out: number[] = [];
  const panel = (a: number, l: number, joints: boolean) => {
    const n = Math.max(1, Math.round(l / spacing)), close = joints && n > 4 ? 0.78 : 1, gap = l / (n - 2 + 2 * close + (n === 1 ? 1 : 0));
    for (let i = 0, x = a + (n === 1 ? l / 2 : (gap * close) / 2); i < n; i++) { out.push(x); x += i === 0 || i === n - 2 ? (gap * (1 + close)) / 2 : gap; }
  };
  if (!piece) panel(from, length, false);
  else { const n = Math.max(1, Math.round(length / piece)), l = length / n; for (let i = 0; i < n; i++) panel(from + i * l, l, true); }
  return out;
}
/** Where rails are joined: opposite each other, or half a rail apart as American track is laid. */
export function jointPlaces(length: number, s: Style, from = 0): { s: number; side: Side }[] {
  if (!s.rail.piece) return [];
  const n = Math.max(1, Math.round(length / s.rail.piece)), l = length / n, out: { s: number; side: Side }[] = [];
  for (let i = 0; i <= n; i++) { if (i && i < n) out.push({ s: from + i * l, side: 1 }); const other = s.fastening === "spike" ? (i + 0.5) * l : i * l; if (other > 0.1 && other < length - 0.1) out.push({ s: from + other, side: -1 }); }
  return out;
}
/** Two bars and their bolts across a rail joint, about the gauge line at the height of the rail's top. */
function fishplate(b: Batch, s: Style) {
  const mid = s.rail.head / 2, y = -s.rail.high * 0.52, h = s.rail.high * 0.42;
  for (const z of [-1, 1]) {
    b.box("rust", [0, y, mid + z * 0.021], [0.46, h, 0.02], { bevel: 0.004 });
    for (const x of [-0.17, -0.06, 0.06, 0.17]) b.latheTo("rust", [x, y, mid + z * 0.031], [x, y, mid + z * 2], [[0.015, 0], [0.015, 0.014], [0.009, 0.015], [0.009, z > 0 ? 0.03 : 0.018], [0, z > 0 ? 0.031 : 0.019]], { sides: 6 });
  }
  b.box("iron", [0, -0.012, mid], [0.006, 0.026, s.rail.head * 1.02], { bevel: 0 });
}

export type BallastOptions = { half?: number; /** Let the bed end at walls instead of slopes. */ walls?: boolean; seed?: number; /** Loose stones for each metre. */ stones?: number; step?: number };
/** The bed of broken stone, a little uneven. It is even at its ends, so that two beds meet without a gap. */
export function ballast(way: Way, s: Style, b: Batch, from: number, to: number, options: BallastOptions = {}): void {
  const { walls = false, seed = 1, step = b.detail > 1 ? 0.5 : 2 } = options, seat = seatOf(s), top = -seat - s.ballast.low, crown = options.half ?? s.sleeper.length / 2 + s.ballast.shoulder, depth = seat + s.sleeper.deep + s.ballast.deep * 0.6 + 0.12, rows = rowsOf(way, () => 0, from, to, step), run = (to - from) / (rows.length - 1);
  const zs = walls ? [-crown, -crown * 0.66, -crown * 0.33, 0, crown * 0.33, crown * 0.66, crown] : [], slope = (depth + top) * s.ballast.slope;
  const shape: P2[] = walls ? zs.map((z): P2 => [z, top]) : [[-crown - slope, -depth], [-crown - slope * 0.5, (top - depth) / 2], [-crown, top], [-crown * 0.7, top + 0.012], [-s.limits.gauge / 2, top], [0, top - 0.012], [s.limits.gauge / 2, top], [crown * 0.7, top + 0.012], [crown, top], [crown + slope * 0.5, (top - depth) / 2], [crown + slope, -depth]];
  b.sweep("ballast", rows, (i) => shape.map(([x, y], k): P2 => { const u = (from + i * run) * 0.9, end = !walls && (k === 0 || k === shape.length - 1), n = (fbm(u, x * 0.9, seed * 3.7, 31, 3) - 0.5) * smooth(0, 1.4, Math.min(i, rows.length - 1 - i) * run); return [x + (end ? n * 0.5 : n * 0.08), y + (end ? 0 : n * 0.075)]; }), { closed: false, smooth: true, turned: true, from, tint: (i, k) => { const n = 0.82 + 0.34 * fbm((from + i * run) * 0.5, k, seed, 57, 3), oily = Math.abs(shape[k][0]) < s.limits.gauge / 2 ? 0.86 : 1; return [n * oily, n * oily, n * oily]; } });
}
/** Single stones on the bed, instanced. */
export function stones(way: Way, s: Style, finish: Finish, from: number, to: number, options: BallastOptions = {}): THREE.Group {
  const { walls = false, seed = 1, stones: per = 18 } = options, r = random(`stones/${seed}/${from}`), crown = options.half ?? s.sleeper.length / 2 + s.ballast.shoulder, top = -seatOf(s) - s.ballast.low, fall = (s.sleeper.deep + s.ballast.deep * 0.6 - s.ballast.low + 0.05), group = new THREE.Group(), kinds = 6, places: THREE.Matrix4[][] = Array.from({ length: kinds }, () => []);
  const count = Math.round((to - from) * per), q = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const at = way.at(from + r() * (to - from)), z = (r() * 2 - 1) * (crown + (walls ? -0.05 : fall * s.ballast.slope * 1.1)), a = Math.abs(z), y = a < crown ? top : top - (a - crown) / s.ballast.slope, size = r.range(0.014, 0.032) * (s.fastening === "spike" ? 0.75 : 1);
    q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.7, r() * 7, (r() - 0.5) * 0.7));
    places[r.int(0, kinds - 1)].push(new THREE.Matrix4().compose(at.p.addScaledVector(at.right, z).addScaledVector(at.up, y + size * 0.35), q, new THREE.Vector3(size * r.range(0.9, 1.5), size * r.range(0.6, 1), size)));
  }
  places.forEach((list, k) => { if (!list.length) return; const b = new Batch(s.span, `stone/${k}`); lump(b, k); const many = scatter(b, finish, list, "stones");
    // Stones this small are lit like the bed that they lie on. Their undersides are never seen.
    for (const m of many.children as THREE.InstancedMesh[]) { const n = m.geometry.attributes.normal; for (let i = 0; i < n.count; i++) { const v = V(n.getX(i), Math.abs(n.getY(i)) + 0.75, n.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
    take(group, many); });
  group.name = "stones";
  return group;
}
/** A broken stone of about one metre, to be made smaller. */
export function lump(b: Batch, seed: number, role: Role = "ballast", detail = 0) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, tone = 0.72 + 0.28 * b.random();
  for (let i = 0; i + 2 < p.count; i += 3) {
    const c = [0, 1, 2].map((k): V3 => { const v = [p.getX(i + k), p.getY(i + k), p.getZ(i + k)], n = 0.68 + 0.5 * fbm(v[0] * 1.7 + seed * 9.1, v[1] * 1.7, v[2] * 1.7, seed, 2); return [v[0] * n, v[1] * n, v[2] * n]; });
    b.face(role, c, c.map(([x, y, z]): P2 => [x * 0.12 + seed * 0.37 + z * 0.05, y * 0.12 + seed * 0.21]), [tone, tone, tone]);
  }
}

export type TrackOptions = BallastOptions & { from?: number; to?: number; ballast?: boolean; /** Leave the sleepers out where another part brings its own. */ sleepers?: boolean; detail?: number; caps?: boolean };
/** Plain track along a part of a way. */
export function track(way: Way, s: Style, finish: Finish, options: TrackOptions = {}): THREE.Group {
  const { from = 0, to = way.length, seed = 1, detail = 2 } = options, group = new THREE.Group(), b = new Batch(s.span, `track/${seed}`, detail), half = s.limits.gauge / 2;
  group.name = "track";
  for (const side of [-1, 1] as const) rail(b, s, rowsOf(way, () => side * half, from, to, detail > 1 ? 1 : 2.5), side, { caps: options.caps ?? !way.closed });
  if (options.ballast !== false) ballast(way, s, b, from, to, options);
  group.add(b.build(finish, "bed"));
  if (options.sleepers !== false) {
    const places = sleeperPlaces(to - from, s, from), kinds = detail > 1 ? 5 : 2, r = random(`sleepers/${seed}`), lists: THREE.Matrix4[][] = Array.from({ length: kinds }, () => []);
    for (const at of places) lists[r.int(0, kinds - 1)].push(matrixOf(way.at(at)));
    lists.forEach((list, k) => { const u = new Batch(s.span, `sleeper/${seed}/${k}`, detail); sleeperUnit(u, s); take(group, scatter(u, finish, list, "sleepers")); });
  }
  if (detail > 1) {
    const u = new Batch(s.span, "fishplate");
    fishplate(u, s);
    const flip = new THREE.Matrix4().makeRotationY(Math.PI);
    take(group, scatter(u, finish, jointPlaces(to - from, s, from).map(({ s: at, side }) => { const m = matrixOf(way.at(at)); return m.multiply(side > 0 ? new THREE.Matrix4() : flip).multiply(new THREE.Matrix4().makeTranslation(0, 0, half)); }), "joints"));
    if (options.ballast !== false && options.stones !== 0) take(group, stones(way, s, finish, from, to, options));
  }
  return group;
}

const place = (way: Way, s: number, off: number) => { const f = way.at(s); return { ...f, p: f.p.clone().addScaledVector(f.right, off) }; };
export type LaidJunction = { object: THREE.Group; /** Set the points: 0 lies for the main route, 1 for the branch. */ set(share: number): void; blades: string[]; /** What a game needs to move the blades: each turns about its heel. */ data: Record<string, unknown> };
/** A junction as an object. Its blades are nodes that turn about their heels. */
export function layJunction(j: Junction, s: Style, finish: Finish, options: { ballast?: boolean; seed?: number; detail?: number; machine?: boolean; /** Loose stones for each metre. */ stones?: number } = {}): LaidJunction {
  const { seed = 1, detail = 2 } = options, object = new THREE.Group(), b = new Batch(s.span, `junction/${seed}`, detail), half = j.gauge / 2, seat = seatOf(s), high = s.rail.high;
  object.name = "junction";
  for (const r of j.runs) rail(b, s, rowsOf(j.routes[r.route], () => r.side * half, r.from, r.to, 0.75), r.side);
  // A check rail is a rail laid with its head towards the running rail.
  for (const g of j.guards) rail(b, s, rowsOf(j.routes[g.route], (u) => guardOffset(j, g, u), g.from, g.to, 0.1), -g.side as Side);
  const flat = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  const outlines = (paths: PathsD) => { const outer = paths.filter((p) => area(p) > 0), holes = paths.filter((p) => area(p) < 0); return outer.map((o) => ({ outline: o.map((q): P2 => [q.x, q.y]), holes: holes.filter((h) => inside(h[0].x, h[0].y, o)).map((h) => h.map((q): P2 => [q.x, q.y])) })); };
  for (const f of j.frogs) for (const { outline, holes } of outlines(f.heads)) {
    b.within(flat.clone().setPosition(0, -high * 0.45 - 0.001, 0), () => b.plate("rail", outline, high * 0.9, { holes, bevel: 0.003, back: false }));
    b.within(flat.clone().setPosition(0, -0.0005, 0), () => b.plate("railtop", shrink(outline, 0.004), 0.002, { holes: holes.map((h) => shrink(h, -0.004)), bevel: 0, back: false }));
  }
  // Timbers reach under every rail they cross, and grow as the routes part.
  const main = j.routes[0], cross = j.toe === undefined && Math.abs(j.frogs[0]?.angle ?? 0) > 0.7, bed = new Batch(s.span, `bed/${seed}`, detail), over = (s.sleeper.length - j.gauge) / 2;
  const middle: Way = j.toe === undefined && !cross ? { length: main.length, closed: false, at(u) { const a = j.routes[0].at(u), c = j.routes[1].at(u), ahead = a.ahead.clone().add(c.ahead).normalize(); return { p: a.p.add(c.p).multiplyScalar(0.5), ahead, up: a.up, right: V(-ahead.z, 0, ahead.x) }; } } : main;
  const reach = (f: Frame, route: Way): number | undefined => { let lo = 0, hi = route.length; const d = (u: number) => route.at(u).p.sub(f.p).dot(f.ahead); if (d(lo) > 0.01 || d(hi) < -0.01) return; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (d(m) < 0) lo = m; else hi = m; } return route.at(lo).p.sub(f.p).dot(f.right); };
  const timber = (f: Frame, a: number, c: number) => bed.within(matrixOf(f), () => sleeperUnit(bed, s, { from: a, to: c, bare: true }));
  const n = Math.round(main.length / (s.sleeper.spacing * 0.92)), seats: { at: THREE.Vector3; f: Frame }[] = [];
  for (let i = 0; i < n; i++) {
    const f = middle.at(((i + 0.5) * main.length) / n), offs = (cross ? [0] : j.routes.map((r) => reach(f, r))).filter((o): o is number => o !== undefined);
    if (!offs.length) offs.push(0);
    timber(f, Math.min(...offs) - half - over, Math.max(...offs) + half + over);
    seats.push({ at: f.p, f });
  }
  if (cross) for (let i = 0; i < n; i++) { const f = j.routes[1].at(((i + 0.5) * main.length) / n), o = Math.abs(f.p.clone().sub(main.at(main.length / 2).p).dot(main.at(0).right)); if (o > half + over + 0.25) { timber(f, -half - over, half + over); seats.push({ at: f.p, f }); } }
  // A chair or plate wherever a rail lies on a timber.
  const units: THREE.Matrix4[] = [], u = new Batch(s.span, "seat", detail);
  fastening(u, s);
  for (const r of j.runs) for (const { f } of seats) {
    const way = j.routes[r.route], d = (x: number) => way.at(x).p.sub(f.p).dot(f.ahead);
    if (cross && Math.abs(way.at(0).ahead.dot(f.ahead)) < 0.7) continue;
    if (d(r.from) > 0 || d(r.to) < 0) continue;
    let lo = r.from, hi = r.to;
    for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (d(m) < 0) lo = m; else hi = m; }
    if (j.toe !== undefined && lo > j.toe && lo < j.blades[0].to) continue;
    units.push(matrixOf(place(way, lo, r.side * (half + s.rail.head / 2))).multiply(new THREE.Matrix4().makeTranslation(0, -high, 0)).multiply(new THREE.Matrix4().makeScale(1, 1, r.side)));
  }
  // Under the blades the seats are flat plates that they slide on.
  if (j.toe !== undefined) for (const { f } of seats) { const along = f.p.clone().sub(main.at(0).p).length(); if (along > j.toe - 0.2 && along < j.blades[0].to) bed.within(matrixOf(f), () => { for (const z of [-1, 1]) { bed.box("rust", [0, -seat + 0.012, z * (half + 0.02)], [0.16, 0.024, 0.46], { bevel: 0.003 }); bed.box("rod", [0, -high + 0.004, z * (half - 0.09)], [0.12, 0.012, 0.22], { bevel: 0.002 }); bed.box("rust", [0, -seat + 0.05, z * (half + s.rail.head + 0.05)], [0.09, 0.07, 0.05], { bevel: 0.006 }); } }); }
  // Each frog stands on plates of its own.
  for (const f of j.frogs) for (const { f: g } of seats) { const c = V(f.x, 0, f.z).sub(g.p); if (Math.abs(c.dot(g.ahead)) < 0.8 / Math.max(0.25, Math.sin(f.angle)) ** 0.6 * 0.55 && Math.abs(c.dot(g.right)) < 4) bed.within(matrixOf(g), () => bed.box("rust", [0, -high * 0.9 - (seat - high * 0.9) / 2, c.dot(g.right)], [0.17, seat - high * 0.9, 0.62], { bevel: 0.004 })); }
  object.add(b.build(finish, "rails"), bed.build(finish, "timbers"), scatter(u, finish, units.filter((m) => m.determinant() > 0), "seats"), scatter(mirrorOf(u, s), finish, units.filter((m) => m.determinant() < 0).map((m) => m.clone().multiply(new THREE.Matrix4().makeScale(1, 1, -1))), "seats-left"));
  if (options.ballast !== false) {
    const g = new Batch(s.span, `junction-bed/${seed}`, detail), wide = Math.max(...j.routes.map((r) => Math.abs(r.at(r.length).p.z)));
    ballast(main, s, g, 0, main.length, { seed });
    if (cross || wide > 0.5) ballast({ ...j.routes[1], at: (x) => { const f = j.routes[1].at(x); f.p.y -= 0.004; return f; } }, s, g, cross ? 0 : j.routes[1].length * 0.15, j.routes[1].length, { seed: seed + 1 });
    object.add(g.build(finish, "ballast"));
    if (detail > 1) object.add(stones(main, s, finish, 0, main.length, { seed, stones: options.stones ?? 24 }));
  }
  // Blades: planed to nothing at the tip, joined by stretcher bars, moved from the side.
  const nodes: { node: THREE.Group; blade: Blade; angle: number }[] = [];
  j.blades.forEach((blade, i) => {
    const way = j.routes[blade.route], home = matrixOf(place(way, blade.to, blade.side * half)).setPosition(place(way, blade.to, blade.side * half).p), back = home.clone().invert(), c = new Batch(s.span, `blade/${i}`, detail), length = blade.to - blade.from, steps = Math.max(10, Math.ceil(length / 0.3)), at = (k: number) => blade.from + 0.02 + ((length - 0.03) * k) / steps;
    c.within(back, () => {
      rail(c, s, Array.from({ length: steps + 1 }, (_, k) => place(way, at(k), blade.side * half)), blade.side, { wide: (k) => blade.wide(at(k)) });
      // Lugs for the stretcher bars.
      for (const share of [0.05, 0.42]) { const f = place(way, blade.from + length * share, blade.side * (half - 0.03)); c.within(matrixOf(f), () => c.box("rust", [0, -high * 0.62, 0], [0.09, 0.075, 0.05], { bevel: 0.004 })); }
    });
    const node = new THREE.Group();
    node.name = `blade-${i}`;
    node.matrixAutoUpdate = true;
    home.decompose(node.position, node.quaternion, node.scale);
    node.userData.home = node.quaternion.clone();
    node.add(...c.build(finish, node.name).children);
    object.add(node);
    // Open means towards the middle of the track, so each blade turns the other way.
    nodes.push({ node, blade, angle: Math.atan(blade.throw / length) * blade.side });
  });
  let bars: THREE.Group | undefined;
  if (j.blades.length) {
    const c = new Batch(s.span, "bars", detail), f = main.at(j.toe! + 0.35), away = j.blades[0].side * -1;
    c.box("rod", [0, -high * 0.62, 0], [0.05, 0.022, j.gauge + 0.02], { bevel: 0.004 });
    c.box("rod", [0.07, -high * 0.62, away * (half + 0.45)], [0.04, 0.02, 0.95], { bevel: 0.004 });
    c.box("rust", [0.035, -high * 0.62, away * (half - 0.05)], [0.13, 0.03, 0.07], { bevel: 0.004 });
    bars = new THREE.Group();
    bars.name = "stretcher";
    bars.add(...c.build(finish, "stretcher").children);
    matrixOf(f).decompose(bars.position, bars.quaternion, bars.scale);
    bars.userData.home = bars.position.clone();
    object.add(bars);
    if (options.machine !== false) {
      const m = new Batch(s.span, "machine", detail);
      m.within(matrixOf(f), () => pointMachine(m, s, away * (half + 1.02)));
      object.add(m.build(finish, "machine"));
    }
  }
  const Y = V(0, 1, 0), spin = new THREE.Quaternion();
  const set = (share: number) => {
    for (const { node, blade, angle } of nodes) { const open = blade.route === 0 ? share : 1 - share; node.quaternion.copy(node.userData.home as THREE.Quaternion).multiply(spin.setFromAxisAngle(Y, angle * open)); }
    if (bars) { const f = main.at(j.toe!); bars.position.copy(bars.userData.home as THREE.Vector3).addScaledVector(f.right, -j.blades[0].side * j.blades[0].throw * (share - 0.5) * 0.96); }
  };
  set(0);
  return { object, set, blades: nodes.map((q) => q.node.name), data: {
    gauge: j.gauge, toe: j.toe, routes: j.routes.map((r) => ({ length: r.length, points: Array.from({ length: 17 }, (_, i) => r.at((r.length * i) / 16).p.toArray().map((x) => Math.round(x * 1e4) / 1e4)) })),
    frogs: j.frogs.map((f) => ({ at: [f.x, 0, f.z], degrees: Math.round((f.angle * 180) / Math.PI * 100) / 100 })),
    blades: nodes.map(({ node, blade, angle }) => ({ node: node.name, closedFor: blade.route, openRadiansAboutY: Math.round(angle * 1e5) / 1e5, length: Math.round((blade.to - blade.from) * 1e3) / 1e3 })),
  } };
}
/** The seat of a left rail: the same part mirrored, with its faces turned the right way out. */
function mirrorOf(of: Batch, s: Style) { const m = new Batch(s.span, "seat-left", of.detail); m.within(new THREE.Matrix4().makeScale(1, 1, -1), () => fastening(m, s)); return m; }
/** What throws the blades: a lever with a weight, or a motor in a case. */
function pointMachine(b: Batch, s: Style, z: number) {
  const y = -seatOf(s), side = Math.sign(z);
  b.move(0.07, y, z, () => {
    if (s.signal === "light") {
      b.box("dressed", [0, 0.01, 0], [1, 0.06, 0.55]);
      b.box("paint", [0, 0.13, 0], [0.78, 0.2, 0.4], { tint: s.colours.wagon, bevel: 0.02 });
      b.box("paint", [0, 0.245, 0], [0.82, 0.03, 0.44], { tint: s.colours.wagon, bevel: 0.01 });
      b.tube("iron", [[0.38, 0.1, 0.05], [0.6, 0.1, 0.05], [0.65, -0.1, 0.1]], 0.025, { bend: 0.1 });
      return;
    }
    b.box("timber", [0, 0.03, side * 0.1], [0.24, 0.1, 0.9]);
    b.box("iron", [0, 0.1, 0], [0.16, 0.05, 0.4], { bevel: 0.006 });
    for (const x of [-0.05, 0.05]) b.plate("iron", [[-0.14, 0], [0.14, 0], [0.05, 0.2], [-0.05, 0.2]], 0.02);
    b.rod("rod", [-0.07, 0.24, 0], [0.07, 0.24, 0], 0.018);
    b.beam("rod", [0, 0.24, 0], [0, 0.5, side * 0.72], 0.035, 0.022);
    b.rod("rod", [0, 0.5, side * 0.7], [0, 0.55, side * 0.92], 0.017);
    b.latheTo("paint", [0, 0.40, side * 0.44], [0, 0.44, side * 0.56], [[0, 0], [0.12, 0], [0.13, 0.02], [0.13, 0.1], [0.12, 0.12], [0, 0.12]], { sides: 18, tint: s.colours.post });
  });
}

const area = (p: { x: number; y: number }[]) => p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]; return n + a.x * b.y - b.x * a.y; }, 0) / 2;
const inside = (x: number, y: number, p: { x: number; y: number }[]) => { let hit = false; for (let i = 0, k = p.length - 1; i < p.length; k = i++) if (p[i].y > y !== p[k].y > y && x < ((p[k].x - p[i].x) * (y - p[i].y)) / (p[k].y - p[i].y) + p[i].x) hit = !hit; return hit; };
/** An outline drawn in by a small distance. Narrow tips stay where they are. */
function shrink(p: P2[], by: number): P2[] {
  const n = p.length, turn = p.reduce((m, a, i) => { const b = p[(i + 1) % n]; return m + a[0] * b[1] - b[0] * a[1]; }, 0) > 0 ? 1 : -1;
  return p.map((c, i) => { const a = p[(i + n - 1) % n], d = p[(i + 1) % n], l1 = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, l2 = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1, x = (c[1] - a[1]) / l1 + (d[1] - c[1]) / l2, y = -(c[0] - a[0]) / l1 - (d[0] - c[0]) / l2, k = (by * turn) / Math.max(1, (x * x + y * y) / 2); return [c[0] - x * k, c[1] - y * k]; });
}
