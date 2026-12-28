// Rolling stock. A vehicle is a body, trucks that steer under it and wheelsets that roll in them, each a node of its own.
// `Stock` keeps them together and poses them on a way. Coaches and wagons are here, engines in `engines`.
import * as THREE from "three";
import { Batch, circle, type Finish, type P2, times, type Tint, V, type V3 } from "./mesh.ts";
import { fbm } from "./noise.ts";
import { lump } from "./track.ts";
import type { Role, Style } from "./styles.ts";
import { type Placed, place, pose, type Truck, type VehicleSpec } from "./train.ts";
import type { Way } from "./way.ts";

type Axle = { node: THREE.Group; radius: number; x: number; truck: number };
export type Vehicle = {
  object: THREE.Group; spec: VehicleSpec; middle: number;
  /** Set every node for a place of the vehicle's middle. Wheels turn by the metres that they rolled. `lean` rolls the body on its springs. */
  put(way: Way, s: number, options?: { from?: number }): Placed;
  /** The same on straight track, about the vehicle itself, for clips and for a game that moves the body itself. */
  roll(metres: number): void;
  nodes: { trucks: string[]; axles: string[] };
  /** Called with the metres rolled, for gear that hangs on the wheels. */
  moved: ((metres: number) => void)[];
  triangles: number;
};
export class Stock {
  readonly body: Batch; readonly trucks: { spec: Truck; batch: Batch; axles: { x: number; batch: Batch; phase?: number }[] }[] = [];
  extra: THREE.Object3D[] = []; moved: Vehicle["moved"] = [];
  constructor(readonly s: Style, readonly finish: Finish, readonly name: string, readonly detail = 2, readonly seed = 1) { this.body = new Batch(s.span, `${name}/${seed}`, detail); }
  batch(name: string) { return new Batch(this.s.span, `${this.name}/${this.seed}/${name}`, this.detail); }
  truck(spec: Truck) { const t = { spec, batch: this.batch(`truck${this.trucks.length}`), axles: spec.axles.map((x) => ({ x, batch: this.batch(`axle${this.trucks.length}/${x}`) })) }; this.trucks.push(t); return t; }
  /** `middle` is where the middle between the couplers lies, for a vehicle that is drawn about another point. */
  done(length: number, tonnes: number, carries: [number, number], middle = 0): Vehicle {
    const object = new THREE.Group(), spec: VehicleSpec = { length, tonnes, trucks: this.trucks.map((t) => t.spec), carries }, axles: Axle[] = [], turned: THREE.Group[] = [];
    let triangles = this.body.triangles;
    object.name = this.name;
    const body = this.body.build(this.finish, "body");
    object.add(body, ...this.extra);
    this.trucks.forEach((t, i) => {
      const node = new THREE.Group();
      node.name = `truck-${i}`;
      node.position.x = t.spec.at;
      for (const part of [...t.batch.build(this.finish, node.name).children]) node.add(part);
      triangles += t.batch.triangles;
      t.axles.forEach((a, k) => { const w = a.batch.build(this.finish, `axle-${i}-${k}`); w.position.set(a.x, t.spec.radius, 0); node.add(w); axles.push({ node: w, radius: t.spec.radius, x: a.x, truck: i }); triangles += a.batch.triangles; });
      object.add(node); turned.push(node);
    });
    const moved = this.moved, spin = (metres: number) => { for (const a of axles) a.node.rotation.z = -metres / a.radius; for (const f of moved) f(metres); }, m = new THREE.Matrix4(), home = new THREE.Matrix4();
    return {
      object, spec, moved, triangles, middle, nodes: { trucks: turned.map((n) => n.name), axles: axles.map((a) => a.node.name) },
      put(way, s, { from = 0 } = {}) {
        const placed = place(way, spec, s - middle);
        pose(object, placed.body);
        home.copy(m.makeBasis(placed.body.ahead, placed.body.up, placed.body.right).setPosition(placed.body.p)).invert();
        placed.trucks.forEach((f, i) => { m.makeBasis(f.ahead, f.up, f.right).setPosition(f.p).premultiply(home); m.decompose(turned[i].position, turned[i].quaternion, turned[i].scale); });
        spin(s - from);
        return placed;
      },
      roll: spin,
    };
  }
}
/** Rows along X for a sweep whose section reads [right, up]. */
export const rowsX = (xs: number[], y = 0) => xs.map((x) => ({ p: V(x, y, 0), right: V(0, 0, 1), up: V(0, 1, 0) }));
/** A slab seen from above: an outline in X and Z, from one height to another. */
export function slab(b: Batch, role: Role, outline: P2[], y0: number, y1: number, options: { tint?: Tint; bevel?: number; back?: boolean } = {}) { b.within(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, (y0 + y1) / 2, 0, 1, 0, 0, 0, 0, 0, 1), () => b.plate(role, outline, y1 - y0, options)); }
/** A rectangle with round corners. */
export function rounded(x0: number, y0: number, x1: number, y1: number, r: number, n = 4): P2[] { return [[x1 - r, y0 + r, -Math.PI / 2], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, Math.PI / 2], [x0 + r, y0 + r, Math.PI]].flatMap(([x, y, a]) => Array.from({ length: n + 1 }, (_, i): P2 => { const t = a + (Math.PI / 2) * (i / n); return [x + Math.cos(t) * r, y + Math.sin(t) * r]; })); }

export type WheelOptions = { radius: number; spokes?: number; tint?: Tint; crank?: { throw: number; angle: number; weight?: number }; tyre?: Tint; axle?: boolean };
/** Two wheels on an axle about their own middle. The profile has the flange and the clearances that `points` tests with. */
export function wheelset(b: Batch, s: Style, o: WheelOptions) {
  const { radius: R, spokes = 0, tint = s.colours.frame } = o, back = (s.limits.gauge - 0.075) / 2, small = b.detail > 1, sides = small ? Math.max(28, Math.round(R * 60)) : 16;
  if (o.axle !== false) b.rod("rod", [0, 0, -back], [0, 0, back], R > 0.6 ? 0.09 : 0.07, { sides: 10, tint: [0.6, 0.58, 0.55] });
  b.both((side) => b.within(new THREE.Matrix4().makeTranslation(0, 0, back), () => {
    const rim = R - Math.min(0.1, R * 0.17), phase = side > 0 ? 0 : Math.PI / 2;
    // From the inner edge of the tyre round the flange and over the tread.
    b.latheTo("iron", [0, 0, 0], [0, 0, 1], [[rim, 0], [R + 0.004, 0], [R + 0.022, 0.004], [R + 0.029, 0.012], [R + 0.026, 0.02], [R + 0.012, 0.03], [R + 0.002, 0.036]], { sides });
    b.latheTo("railtop", [0, 0, 0], [0, 0, 1], [[R + 0.002, 0.036], [R, 0.045], [R - 0.004, 0.125]], { sides });
    b.latheTo("iron", [0, 0, 0], [0, 0, 1], [[R - 0.004, 0.125], [R - 0.01, 0.131], [R - 0.045, 0.131], [R - 0.05, 0.126], [rim, 0.122], [rim, 0]], { sides, tint: o.tyre ?? [1.5, 1.45, 1.4] });
    b.latheTo("paint", [0, 0, 0], [0, 0, 1], [[rim + 0.004, 0.02], [rim + 0.004, 0.112], [rim - 0.03, 0.105], [rim - 0.03, 0.027], [rim + 0.004, 0.02]], { sides, tint });
    if (spokes) {
      const hub = Math.min(0.17, R * 0.22);
      for (let i = 0; i < spokes; i++) { const a = (i / spokes) * Math.PI * 2 + 0.07, p = (r: number, z: number): V3 => [Math.cos(a) * r, Math.sin(a) * r, z]; b.beam("paint", p(hub * 0.8, 0.066), p(rim - 0.02, 0.066), 0.055, 0.036 + R * 0.01, { up: [-Math.sin(a), Math.cos(a), 0], tint, bevel: 0.009 }); }
      b.latheTo("paint", [0, 0, 0], [0, 0, 1], [[0, -0.01], [hub, -0.01], [hub, 0.12], [hub * 0.85, 0.135], [0.09, 0.14], [0.09, 0.155], [0, 0.155]], { sides: 20, tint });
    } else b.latheTo("paint", [0, 0, 0], [0, 0, 1], [[0, 0.0], [0.1, 0.0], [0.13, 0.035], [rim - 0.05, 0.055], [rim, 0.045], [rim, 0.08], [rim - 0.06, 0.09], [0.15, 0.08], [0.11, 0.15], [0.07, 0.155], [0, 0.155]], { sides: 20, tint });
    if (o.crank) {
      const { throw: r, weight = 0 } = o.crank, a = o.crank.angle + phase, c = Math.cos(a), n = Math.sin(a), at = new THREE.Matrix4().makeRotationZ(a).setPosition(0, 0, 0.1);
      // The boss that carries the pin, and a weight cast between the spokes across from it.
      b.within(at, () => { b.plate("paint", [...circle(0.15, 8, [0, 0], Math.PI / 2, (Math.PI * 3) / 2), ...circle(0.105, 8, [r, 0], -Math.PI / 2, Math.PI / 2)], 0.1, { tint, bevel: 0.012 }); if (weight) { const e = weight, w0 = rim - 0.015, chord: P2[] = [...Array.from({ length: 13 }, (_, i): P2 => { const t = Math.PI - e + (2 * e * i) / 12; return [Math.cos(t) * w0, Math.sin(t) * w0]; })]; b.within(new THREE.Matrix4().makeTranslation(0, 0, -0.03), () => b.plate("paint", chord, 0.11, { tint, bevel: 0.01 })); } });
      b.rod("rod", [c * r, n * r, 0.12], [c * r, n * r, 0.2], 0.055, { sides: 14 });
    }
  }));
}

/** A leaf spring with its buckle, along X about its middle. */
export function spring(b: Batch, at: V3, length: number, leaves = 6, tint: Tint = [0.9, 0.9, 0.95]) {
  b.move(...at, () => { const n = b.detail > 1 ? leaves : 2; for (let i = 0; i < n; i++) { const l = (length / 2) * (1 - (i / n) * 0.82), y = -i * 0.016 * (leaves / n), sag = (x: number) => -0.05 * (1 - (x / (length / 2)) ** 2); for (const e of [-1, 1]) { b.beam("iron", [0, y + sag(0), 0], [(e * l) / 2, y + sag(l / 2), 0], 0.08, 0.013, { tint, bevel: 0.002 }); b.beam("iron", [(e * l) / 2, y + sag(l / 2), 0], [e * l, y + sag(l), 0], 0.08, 0.013, { tint, bevel: 0.002 }); } } b.box("iron", [0, -0.05 - leaves * 0.008, 0], [0.09, leaves * 0.016 + 0.05, 0.1], { bevel: 0.008, tint }); });
}
/** A box for a journal, with its lid and its guides. */
function axlebox(b: Batch, x: number, y: number, z: number, tint: Tint) { b.box("iron", [x, y, z], [0.2, 0.23, 0.16], { bevel: 0.015, tint }); b.box("iron", [x, y - 0.01, z + 0.09], [0.14, 0.15, 0.03], { bevel: 0.01, tint: times(tint, 1.15) }); b.nut("rust", [x, y - 0.06, z + 0.105], [0, 0, 1], 0.014); }
/** A bogie about its pivot at the height of the rails. */
export function bogie(stock: Stock, at: number, base: number, radius: number, kind: "plate" | "bar" | "cast" = "plate", tint: Tint = stock.s.colours.frame) {
  const { s } = stock, t = stock.truck({ at, axles: [base / 2, -base / 2], radius }), b = t.batch, z = s.limits.gauge / 2 + 0.17, iron: Tint = [0.95, 0.95, 0.95], h = base / 2 + radius + 0.12;
  for (const a of t.axles) wheelset(a.batch, s, { radius, spokes: 0, tint: [0.42, 0.4, 0.38] });
  b.both(() => {
    if (kind === "bar") {
      // Arch bars, as American freight cars had them.
      b.tube("iron", [[-h + 0.1, radius + 0.1, z], [-base / 2 + 0.05, radius + 0.13, z], [-0.28, radius + 0.27, z], [0.28, radius + 0.27, z], [base / 2 - 0.05, radius + 0.13, z], [h - 0.1, radius + 0.1, z]], 0.03, { sides: 6 });
      b.tube("iron", [[-h + 0.1, radius + 0.07, z], [-base / 2 + 0.05, radius + 0.1, z], [-0.28, radius - 0.17, z], [0.28, radius - 0.17, z], [base / 2 - 0.05, radius + 0.1, z], [h - 0.1, radius + 0.07, z]], 0.03, { sides: 6 });
      for (const x of [-0.27, 0.27]) b.rod("iron", [x, radius - 0.2, z], [x, radius + 0.31, z], 0.018);
      for (const x of [-0.12, 0, 0.12]) b.latheTo("iron", [x, radius - 0.13, z], [x, 9, z], Array.from({ length: 9 }, (_, i): P2 => [0.04 + (i % 2) * 0.014, i * 0.032]), { sides: 10 });
    } else {
      const plate: P2[] = kind === "cast" ? [[-h, radius + 0.02], [-h, radius + 0.2], [-base / 2 + 0.25, radius + 0.24], [-0.35, radius + 0.06], [0.35, radius + 0.06], [base / 2 - 0.25, radius + 0.24], [h, radius + 0.2], [h, radius + 0.02], [base / 2 - 0.3, radius - 0.02], [0.4, radius - 0.18], [-0.4, radius - 0.18], [-base / 2 + 0.3, radius - 0.02]] : [[-h, radius + 0.06], [-h, radius + 0.24], [h, radius + 0.24], [h, radius + 0.06], [base / 2 + 0.16, radius - 0.1], [base / 2 - 0.16, radius - 0.1], [base / 2 - 0.34, radius + 0.04], [0.42, radius + 0.04], [0.3, radius - 0.16], [-0.3, radius - 0.16], [-0.42, radius + 0.04], [-base / 2 + 0.34, radius + 0.04], [-base / 2 + 0.16, radius - 0.1], [-base / 2 - 0.16, radius - 0.1]];
      b.move(0, 0, z, () => b.plate("paint", plate, kind === "cast" ? 0.12 : 0.035, { tint: times(tint, 0.9), bevel: kind === "cast" ? 0.025 : 0.005 }));
      if (kind === "plate") spring(b, [0, radius - 0.02, z + 0.07], base * 0.62, 7); else for (const x of [-0.17, 0.17]) b.latheTo("iron", [x, radius - 0.06, z + 0.02], [x, 9, z + 0.02], Array.from({ length: 11 }, (_, i): P2 => [0.062 + (i % 2) * 0.02, i * 0.036]), { sides: 12, tint: [1.4, 1.4, 1.45] });
      if (kind === "plate" && b.detail > 1) b.rivets("iron", Array.from({ length: 9 }, (_, i) => [-h + 0.1 + ((2 * h - 0.2) * i) / 8, radius + 0.2, z + 0.018] as V3), 0.013);
    }
    for (const x of t.spec.axles) axlebox(b, x, radius, z + 0.05, iron);
    // Brake blocks hang close to the treads.
    for (const x of t.spec.axles) { const e = -Math.sign(x), r = radius + 0.03; b.box("rust", [x + e * (r + 0.02), radius - 0.02, s.limits.gauge / 2 + 0.05], [0.05, 0.26, 0.08], { bevel: 0.01 }); b.rod("iron", [x + e * (r + 0.05), radius, s.limits.gauge / 2 + 0.05], [x + e * (r + 0.09), radius + 0.34, s.limits.gauge / 2 + 0.05], 0.014, { sides: 6 }); }
  });
  for (const x of [0, h - 0.04, -h + 0.04]) b.box("paint", [x, radius + (x ? 0.15 : 0.1), 0], [x ? 0.06 : 0.42, x ? 0.14 : 0.2, z * 2], { bevel: 0.012, tint: times(tint, 0.7) });
  b.rod("iron", [0, radius + 0.15, 0], [0, radius + 0.36, 0], 0.16, { sides: 14 });
  return t;
}

/** What two vehicles meet with, at one end. X = 0 is the face of the headstock and +X points away from the vehicle. */
export function coupler(b: Batch, s: Style, y: number, reach: number, tint: Tint = s.colours.frame) {
  const chain = (from: number, to: number, z = 0) => { const n = Math.max(1, Math.round((to - from) / 0.1)); for (let i = 0; i < n; i++) { const a = from + ((to - from) * i) / n, c = from + ((to - from) * (i + 1)) / n, dy = i % 2; const p = (u: number, w: number): V3 => (dy ? [u, y + w, z] : [u, y, z + w]); b.tube("iron", [p(a - 0.02, 0.028), p(c + 0.02, 0.028), p(c + 0.02, -0.028), p(a - 0.02, -0.028), p(a - 0.02, 0.028)], 0.012, { sides: 5, bend: 0.02, steps: 2 }); } };
  if (s.id === "frontier") {
    // Link and pin.
    b.box("iron", [reach * 0.42, y, 0], [reach * 0.84, 0.17, 0.2], { bevel: 0.03 }); b.box("iron", [reach * 0.84, y, 0], [0.1, 0.24, 0.3], { bevel: 0.04 }); b.box("soot", [reach * 0.9, y, 0], [0.02, 0.07, 0.16], { bevel: 0 });
    b.rod("rod", [reach * 0.72, y - 0.14, 0], [reach * 0.72, y + 0.2, 0], 0.018); return;
  }
  if (s.id === "alpine") {
    // One buffer in the middle, and a screwed link on each side of it.
    b.latheTo("iron", [0, y, 0], [1, y, 0], [[0.14, 0], [0.14, 0.05], [0.1, 0.07], [0.085, reach * 0.55], [0.055, reach * 0.55]], { sides: 18, tint: [1.2, 1.2, 1.2] });
    b.latheTo("rod", [0, y, 0], [1, y, 0], [[0.055, reach * 0.5], [0.055, reach - 0.06], [0.2, reach - 0.045], [0.23, reach - 0.03], [0.2, reach - 0.008], [0, reach]], { sides: 22, tint: [0.7, 0.68, 0.66] });
    for (const z of [-0.33, 0.33]) { b.box("iron", [0.05, y - 0.04, z], [0.1, 0.1, 0.05], { bevel: 0.012 }); chain(0.08, reach - 0.02, z); }
    return;
  }
  for (const z of [-0.87, 0.87]) {
    b.box("iron", [0.015, y, z], [0.03, 0.36, 0.36], { bevel: 0.008 });
    b.latheTo("iron", [0, y, z], [1, y, z], [[0.13, 0.03], [0.125, reach * 0.62], [0.1, reach * 0.64], [0.075, reach * 0.64]], { sides: 18, tint });
    b.latheTo("rod", [0, y, z], [1, y, z], [[0.075, reach * 0.55], [0.075, reach - 0.05], [0.18, reach - 0.04], [0.215, reach - 0.028], [0.2, reach - 0.008], [0.1, reach], [0, reach + 0.002]], { sides: 24, tint: [0.72, 0.7, 0.68] });
    if (b.detail > 1) for (const [a, c] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) b.nut("iron", [0.03, y + a * 0.14, z + c * 0.14], [1, 0, 0], 0.022);
  }
  b.box("iron", [0.04, y, 0], [0.1, 0.16, 0.12], { bevel: 0.02 });
  b.tube("iron", [[0.05, y, 0], [reach * 0.45, y, 0], [reach * 0.55, y + 0.09, 0], [reach * 0.4, y + 0.13, 0]], 0.03, { bend: 0.06 });
  chain(reach * 0.36, reach + 0.02);
  b.tube("soot", [[0.02, y - 0.1, 0.32], [0.16, y - 0.12, 0.32], [0.24, y - 0.45, 0.2], [0.3, y - 0.42, 0.06]], 0.028, { bend: 0.15 });
}

export type CoachOptions = { detail?: number; seed?: number; /** Lamps behind the windows. */ light?: boolean; colour?: Tint };
/** A passenger coach on two bogies, in the manner of the style. */
export function coach(s: Style, finish: Finish, o: CoachOptions = {}): Vehicle {
  const { detail = 2, seed = 1, light = false } = o, stock = new Stock(s, finish, "coach", detail, seed), b = stock.body, small = detail > 1, narrow = s.limits.gauge < 1.2, modern = s.id === "electric", west = s.id === "frontier";
  const body = narrow ? 9.6 : modern ? 22 : west ? 13.6 : 14.6, open = narrow || west ? (narrow ? 0.95 : 0.85) : 0, reach = narrow ? 0.42 : modern ? 0.55 : 0.48, floor = narrow ? 0.98 : modern ? 1.22 : 1.18, half = narrow ? 1.28 : modern ? 1.42 : 1.36, eave = floor + (narrow ? 2.1 : modern ? 2.3 : 2.18), crown = eave + (modern ? 0.42 : west ? 0.72 : 0.42), hb = body / 2, hc = hb - open, length = body + reach * 2, main = o.colour ?? s.colours.coach, second = s.colours.coach2, lining = s.colours.lining, wood: Role = modern ? "enamel" : "boards";
  bogie(stock, hb - (modern ? 3.1 : narrow ? 1.9 : 2.3), narrow ? 1.5 : modern ? 2.5 : 2.1, narrow ? 0.35 : 0.46, modern ? "cast" : west ? "bar" : "plate", modern ? [0.45, 0.47, 0.5] : [0.32, 0.31, 0.3]);
  bogie(stock, -hb + (modern ? 3.1 : narrow ? 1.9 : 2.3), narrow ? 1.5 : modern ? 2.5 : 2.1, narrow ? 0.35 : 0.46, modern ? "cast" : west ? "bar" : "plate", modern ? [0.45, 0.47, 0.5] : [0.32, 0.31, 0.3]);
  // Underframe: sole bars, headstocks, truss rods or boxes for the works.
  for (const z of [-1, 1]) b.box("iron", [0, floor - 0.14, z * (half - 0.12)], [body, 0.2, 0.08], { bevel: 0.008 });
  for (const e of [-1, 1]) { b.box("iron", [e * (hb - 0.04), floor - 0.15, 0], [0.09, 0.26, half * 2 - 0.12], { bevel: 0.012 }); b.turn("y", e > 0 ? 0 : Math.PI, [e * hb, 0, 0], () => coupler(b, s, narrow ? 0.72 : 1.04, reach, [0.3, 0.3, 0.3])); }
  slab(b, "plank", rounded(-hb, -half + 0.04, hb, half - 0.04, 0.04, 1), floor - 0.05, floor, { tint: [0.8, 0.75, 0.7] });
  if (!modern) for (const z of [-0.55, 0.55]) { const low = narrow ? 0.45 : 0.5; b.tube("iron", [[-hb + 1, floor - 0.12, z], [-1.4, low, z], [1.4, low, z], [hb - 1, floor - 0.12, z]], 0.018, { sides: 6 }); for (const x of [-1.4, 1.4]) { b.beam("iron", [x, low, z], [x, floor - 0.12, z], 0.05, 0.05); } }
  b.latheTo("iron", [-0.7, floor - 0.42, 0.62], [1, floor - 0.42, 0.62], [[0, 0], [0.15, 0.02], [0.19, 0.08], [0.19, 1.1], [0.15, 1.16], [0, 1.18]], { sides: 16 });
  b.box("iron", [-0.2, floor - 0.42, -0.75], [1.5, 0.38, 0.4], { bevel: 0.02 });
  if (modern) for (const x of [-4.2, -2, 2.4, 4.6]) for (const z of [-1, 1]) b.box("paint", [x, floor - 0.42, z * (half - 0.2)], [1.9, 0.55, 0.34], { bevel: 0.03, tint: [0.36, 0.38, 0.4] });
  // Sides with a real window in every bay, made as plates with holes.
  const bays = Math.round((hc * 2 - 0.5) / (modern ? 1.95 : narrow ? 1.12 : 1.02)), pitch = (hc * 2 - (modern ? 3 : 0.4)) / bays, y0 = floor - (modern ? 0.32 : 0.06), sill = floor + (modern ? 0.86 : 0.92), head = eave - (modern ? 0.42 : 0.26), pane = pitch * (modern ? 0.8 : 0.74), wx = (i: number) => -((bays - 1) / 2) * pitch + i * pitch;
  b.both(() => {
    const windows = Array.from({ length: bays }, (_, i) => rounded(wx(i) - pane / 2, sill, wx(i) + pane / 2, head, modern ? 0.09 : 0.05, small ? 3 : 1));
    b.move(0, 0, half - 0.03, () => {
      if (modern) b.plate(wood, rounded(-hc, y0, hc, eave, 0.02, 1), 0.06, { holes: windows, tint: main, bevel: 0.012 });
      else { b.plate(wood, rounded(-hc, y0, hc, sill - 0.06, 0.01, 1), 0.06, { tint: main, bevel: 0.006 }); b.plate(wood, rounded(-hc, sill - 0.06, hc, eave, 0.01, 1), 0.056, { holes: windows, tint: s.id === "victorian" || narrow ? (narrow ? main : second) : main, bevel: 0.006 }); }
    });
    for (const i of windows.keys()) { const x = wx(i); b.box(light ? "lamp" : "glass", [x, (sill + head) / 2, half - 0.05], [pane + 0.03, head - sill + 0.03, 0.012], { bevel: 0, tint: light ? [0.75 + 0.2 * b.random(), 0.7, 0.62] : undefined }); if (!modern && small) { const f = narrow || west ? times(main, 0.6) : ([0.75, 0.42, 0.2] as Tint); for (const [cx, cy, w2, h2] of [[x, head - 0.02, pane, 0.045], [x, sill + 0.02, pane, 0.045], [x - pane / 2 + 0.02, (sill + head) / 2, 0.045, head - sill], [x + pane / 2 - 0.02, (sill + head) / 2, 0.045, head - sill], ...(narrow ? [[x, sill + (head - sill) * 0.68, pane, 0.035]] : [])]) b.box("plank", [cx, cy, half - 0.035], [w2, h2, 0.035], { bevel: 0.006, tint: f }); } }
    if (modern) {
      // A band of colour, doors flush with the side, and a grab rail beside each.
      b.box("enamel", [0, floor + 0.18, half + 0.001], [hc * 2 - 0.02, 0.24, 0.006], { bevel: 0, tint: second });
      for (const e of [-1, 1]) { const x = e * (hc - 0.85); b.box("enamel", [x, floor + 1.02, half + 0.004], [0.92, 2.02, 0.02], { bevel: 0.01, tint: second }); b.box("glass", [x, floor + 1.4, half + 0.012], [0.42, 0.82, 0.014], { bevel: 0 }); b.rod("rod", [x - e * 0.55, floor + 0.7, half + 0.05], [x - e * 0.55, floor + 1.5, half + 0.05], 0.016); }
      if (small) for (let i = 0; i <= bays; i++) b.box("soot", [wx(0) - pitch / 2 + i * pitch, (sill + head) / 2, half + 0.0015], [pitch - pane + 0.004, head - sill + 0.1, 0.003], { bevel: 0, tint: [1.6, 1.6, 1.7] });
    } else {
      // Mouldings over the joints of the boards, and doors with handles.
      const line = (y: number, h: number, t: Tint) => b.box("boards", [0, y, half + 0.008], [hc * 2, h, 0.022], { bevel: 0.006, tint: t });
      line(sill - 0.06, 0.05, times(main, 0.85)); line(floor + 0.03, 0.06, times(main, 0.7)); line(eave - 0.05, 0.08, times(main, 0.8));
      if (small) for (let i = 0; i <= bays; i++) { const x = wx(0) - pitch / 2 + i * pitch; b.box("boards", [x, (floor + sill) / 2 - 0.02, half + 0.006], [0.045, sill - floor - 0.1, 0.018], { bevel: 0.005, tint: times(main, 0.85) }); if (i < bays && (s.id === "victorian" ? i % 2 === 0 : false)) { b.rod("brass", [x + pitch * 0.86, floor + 0.72, half + 0.03], [x + pitch * 0.86 + 0.1, floor + 0.72, half + 0.03], 0.012); for (const y of [floor + 0.2, floor + 0.7]) b.box("iron", [x + pitch * 0.08, y, half + 0.02], [0.05, 0.07, 0.02], { bevel: 0.004 }); } if (i < bays) { const fx0 = x + 0.07, fx1 = x + pitch - 0.07, fy0 = floor + 0.13, fy1 = sill - 0.15; for (const [cx, cy, w2, h2] of [[(fx0 + fx1) / 2, fy0, fx1 - fx0, 0.012], [(fx0 + fx1) / 2, fy1, fx1 - fx0, 0.012], [fx0, (fy0 + fy1) / 2, 0.012, fy1 - fy0], [fx1, (fy0 + fy1) / 2, 0.012, fy1 - fy0]]) b.box("paint", [cx, cy, half + 0.001], [w2, h2, 0.004], { bevel: 0, tint: lining }); } }
      b.box("plank", [0, floor - 0.42, half + 0.12], [body - 1.4, 0.035, 0.24], { bevel: 0.006, tint: [0.6, 0.5, 0.42] });
      if (small) for (let i = 0; i < 5; i++) b.tube("iron", [[-body / 2 + 1.2 + (i * (body - 2.4)) / 4, floor - 0.12, half - 0.1], [-body / 2 + 1.2 + (i * (body - 2.4)) / 4, floor - 0.44, half - 0.02], [-body / 2 + 1.2 + (i * (body - 2.4)) / 4, floor - 0.44, half + 0.2]], 0.014, { sides: 5 });
    }
  });
  // Ends: a door in the middle, and open platforms with a railing where the style has them.
  for (const e of [-1, 1]) b.turn("y", e > 0 ? Math.PI / 2 : -Math.PI / 2, [e * (hc - 0.03), 0, 0], () => {
    const door = 0.36;
    b.plate(wood, [[-half + 0.03, y0], [half - 0.03, y0], [half - 0.03, eave], ...Array.from({ length: 7 }, (_, i): P2 => { const u = 1 - (i * 2) / 6; return [u * (half - 0.03) * 0.94, eave + (crown - eave) * (west ? 0.42 : 0.9) * (1 - u * u)]; }), [-half + 0.03, eave]], 0.06, { tint: modern ? second : main, bevel: 0.01 });
    b.box(wood, [0, floor + 0.98, 0.035], [door * 2, 1.94, 0.03], { bevel: 0.012, tint: times(modern ? main : main, 0.85) });
    b.box(light ? "lamp" : "glass", [0, floor + 1.42, 0.052], [0.4, 0.72, 0.01], { bevel: 0 });
    if (!modern) for (const x of [-0.86, 0.86]) { b.box(light ? "lamp" : "glass", [x * (narrow ? 0.92 : 1), floor + 1.45, 0.03], [0.44, 0.78, 0.012], { bevel: 0 }); b.box("plank", [x * (narrow ? 0.92 : 1), floor + 1.04, 0.036], [0.52, 0.045, 0.03], { bevel: 0.006, tint: times(main, 0.7) }); }
    if (!open) { for (const x of [-0.52, 0.52]) b.box("soot", [x, floor + 1.02, 0.14], [0.09, 2.1, 0.26], { bevel: 0.03, tint: [2, 2, 2] }); b.box("soot", [0, floor + 2.08, 0.14], [1.12, 0.09, 0.26], { bevel: 0.03, tint: [2, 2, 2] }); }
    b.rod("brass", [door - 0.06, floor + 0.95, 0.075], [door - 0.16, floor + 0.95, 0.075], 0.012);
    if (open) {
      const z = open - 0.05, bars = small ? 13 : 5;
      for (const x of [-half + 0.07, half - 0.07]) { b.rod("iron", [x, floor, z], [x, eave + 0.06, z], 0.022); }
      for (const x of [-door - 0.05, door + 0.05]) b.rod("iron", [x, floor, z], [x, floor + 0.98, z], 0.02);
      for (const k of [-1, 1]) { b.rod("iron", [k * (door + 0.05), floor + 0.96, z], [k * (half - 0.07), floor + 0.96, z], 0.02); b.rod("iron", [k * (door + 0.05), floor + 0.12, z], [k * (half - 0.07), floor + 0.12, z], 0.012); for (let i = 1; i < bars / 2; i++) { const x = k * (door + 0.05 + ((half - door - 0.12) * i) / (bars / 2)); b.rod("iron", [x, floor + 0.12, z], [x, floor + 0.96, z], 0.008, { sides: 5 }); } }
      b.tube("iron", [[-door - 0.05, floor + 0.92, z], [0, floor + 0.72, z], [door + 0.05, floor + 0.92, z]], 0.008, { sides: 5, bend: 0.3 });
      // Steps down on both sides, and the wheel of the hand brake.
      for (const k of [-1, 1]) for (const [y, out] of [[floor - 0.32, 0.03], [floor - 0.6, 0.12]]) b.box("plank", [k * (half - 0.06 + out), y, z - 0.42], [0.26, 0.035, 0.62], { bevel: 0.006, tint: [0.6, 0.52, 0.45] });
      for (const k of [-1, 1]) b.tube("iron", [[k * (half - 0.05), floor - 0.05, z - 0.72], [k * (half + 0.1), floor - 0.62, z - 0.72], [k * (half + 0.1), floor - 0.62, z - 0.12], [k * (half - 0.05), floor - 0.05, z - 0.12]], 0.014, { sides: 5 });
      b.rod("iron", [half - 0.4, floor, z - 0.1], [half - 0.4, floor + 1.18, z - 0.1], 0.016); b.tube("iron", circle(0.17, 14).concat([[0.17, 0]]).map(([x, y]): V3 => [half - 0.4 + x, floor + 1.18, z - 0.1 + y]), 0.014, { sides: 6 });
    }
  });
  // Roof: one arch, or a raised clerestory with windows of its own.
  const ends = small ? [-hb - 0.03, -hb, -hb / 2, 0, hb / 2, hb, hb + 0.03] : [-hb, hb], arc = (w: number, h: number, base: number, n = small ? 14 : 6): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const u = -1 + (2 * i) / n; return [u * w, base + h * (1 - Math.abs(u) ** (modern ? 3.4 : 2.2))]; }), grey: Tint = modern ? [0.72, 0.74, 0.76] : west ? [0.42, 0.34, 0.3] : [0.62, 0.62, 0.6];
  const cover = (w: number, h: number, base: number, thick: number, xs = ends) => { const top = arc(w, h, base); b.sweep("paint", rowsX(xs), [[-w, base - thick], ...top, [w, base - thick]], { tint: (i, k) => { const q = 0.85 + 0.3 * fbm(xs[i] * 0.5, k * 0.4, seed, 3, 3); return times(grey, q); } }); };
  cover(half + 0.07, west ? 0.3 : crown - eave, eave, 0.05);
  if (west) {
    const w = 0.62, y = eave + 0.24, h = 0.32, l = hc - 0.5;
    for (const z of [-1, 1]) { b.box("boards", [0, y + h / 2, z * w], [l * 2, h, 0.04], { tint: main }); const n = Math.round(l * 2 / 0.75); for (let i = 0; i < n; i++) b.box(light ? "lamp" : "glass", [-l + ((i + 0.5) * l * 2) / n, y + h / 2 + 0.02, z * (w + 0.022)], [0.5, 0.15, 0.01], { bevel: 0, tint: [1.4, 1, 0.8] }); }
    for (const e of [-1, 1]) b.box("boards", [e * l, y + h / 2, 0], [0.04, h, w * 2], { tint: main });
    cover(w + 0.1, 0.12, y + h, 0.035, small ? [-l - 0.2, -l, 0, l, l + 0.2] : [-l, l]);
  }
  const vents = modern ? 0 : Math.round(hc * 2 / 2.3), topY = west ? eave + 0.24 + 0.32 + 0.12 : crown;
  for (let i = 0; i < vents; i++) { const x = -hc + ((i + 0.5) * hc * 2) / vents; b.move(x, topY - 0.03, 0, () => b.lathe("paint", [[0.05, 0], [0.05, 0.08], [0.1, 0.09], [0.12, 0.13], [0.1, 0.18], [0, 0.21]], { sides: 12, tint: grey })); }
  if (modern) for (const x of [-5.5, 5.5]) b.box("paint", [x, crown + 0.06, 0], [4.2, 0.22, 1.5], { bevel: 0.06, tint: [0.6, 0.62, 0.64] });
  if (narrow || west) { b.latheTo("iron", [hc - 0.8, topY - 0.1, 0.5], [hc - 0.8, 9, 0.5], [[0.05, 0], [0.05, 0.42], [0.09, 0.43], [0.1, 0.47], [0, 0.55]], { sides: 12 }); }
  // Seats, so that there is something behind the glass.
  if (small) for (let i = 0; i < bays; i++) for (const z of [-1, 1]) { const x = wx(i) + pitch * 0.5; if (i === bays - 1) continue; b.box("plank", [x, floor + 0.6, z * (half - 0.62)], [0.09, 1.05, 0.9], { bevel: 0.02, tint: modern ? [0.25, 0.4, 0.7] : [0.7, 0.5, 0.32] }); b.box("plank", [x, floor + 0.42, z * (half - 0.62)], [0.86, 0.07, 0.9], { bevel: 0.015, tint: modern ? [0.25, 0.4, 0.7] : [0.7, 0.5, 0.32] }); }
  return stock.done(length, narrow ? 12 : modern ? 42 : 24, [0, 1]);
}

export type WagonKind = "coal" | "van" | "flat";
/** A goods wagon: an open one with coal, a closed van, or a flat one with logs. */
export function wagon(s: Style, finish: Finish, kind: WagonKind = "coal", o: { detail?: number; seed?: number } = {}): Vehicle {
  const { detail = 2, seed = 1 } = o, stock = new Stock(s, finish, `wagon-${kind}`, detail, seed), b = stock.body, small = detail > 1, narrow = s.limits.gauge < 1.2, west = s.id === "frontier", modern = s.id === "electric", long = west || modern, body = long ? (modern ? 13 : 9.8) : narrow ? 5.6 : 5.5, reach = narrow ? 0.42 : modern ? 0.55 : 0.45, floor = narrow ? 1 : 1.16, half = narrow ? 1.1 : 1.24, hb = body / 2, R = narrow ? 0.35 : 0.46, r = b.random, tint = times(s.colours.wagon, 0.85 + 0.3 * r());
  if (long) { const base = modern ? 1.9 : 1.6; for (const e of [1, -1]) bogie(stock, e * (hb - 1.7), base, west ? 0.42 : R, west ? "bar" : "cast", [0.4, 0.38, 0.36]); }
  else for (const e of [1, -1]) {
    const t = stock.truck({ at: e * (narrow ? 1.35 : 1.4), axles: [0], radius: R }), w = t.batch;
    wheelset(t.axles[0].batch, s, { radius: R, spokes: narrow ? 0 : 8, tint: [0.4, 0.38, 0.36] });
    w.both(() => { const z = s.limits.gauge / 2 + 0.2; axlebox(w, 0, R, z, [0.9, 0.9, 0.9]); spring(w, [0, R + 0.24, z + 0.02], 1, 6); w.move(0, 0, z - 0.07, () => w.plate("iron", [[-0.32, floor - 0.24], [-0.13, R - 0.12], [-0.12, R + 0.12], [0.12, R + 0.12], [0.13, R - 0.12], [0.32, floor - 0.24]], 0.02)); w.box("rust", [-e * (R + 0.05), R - 0.02, s.limits.gauge / 2 + 0.05], [0.05, 0.26, 0.08], { bevel: 0.01 }); w.beam("iron", [-e * (R + 0.08), R, s.limits.gauge / 2 + 0.05], [-e * (R + 0.08), floor - 0.2, s.limits.gauge / 2 + 0.05], 0.03, 0.03); });
  }
  for (const z of [-1, 1]) b.box(west ? "timber" : "iron", [0, floor - 0.14, z * (half - 0.16)], [body, 0.22, west ? 0.14 : 0.07], { bevel: 0.01 });
  for (const e of [-1, 1]) { b.box(west ? "timber" : "iron", [e * (hb - 0.05), floor - 0.15, 0], [0.12, 0.28, half * 2], { bevel: 0.015 }); b.turn("y", e > 0 ? 0 : Math.PI, [e * hb, 0, 0], () => coupler(b, s, narrow ? 0.72 : 1.04, reach, [0.3, 0.3, 0.3])); }
  if (long) for (const z of [-0.6, 0.6]) b.tube("iron", [[-hb + 0.9, floor - 0.1, z], [-1.1, 0.55, z], [1.1, 0.55, z], [hb - 0.9, floor - 0.1, z]], 0.018, { sides: 6 });
  // A lever along the side for the brake.
  b.both(() => { b.beam("iron", [0.2, floor - 0.42, half + 0.02], [hb - 0.5, floor - 0.62, half + 0.02], 0.025, 0.06); b.beam("iron", [hb - 0.62, floor - 0.2, half + 0.03], [hb - 0.62, floor - 0.78, half + 0.03], 0.02, 0.05); });
  const planks = (n: number, y0: number, h: number, colour: Tint) => {
    for (let i = 0; i < n; i++) { const y = y0 + (h * (i + 0.5)) / n, tone = () => times(colour, 0.82 + 0.34 * r()); for (const z of [-1, 1]) b.box("boards", [0, y, z * (half - 0.03)], [body - 0.02, h / n - 0.008, 0.06], { bevel: 0.007, tint: tone() }); for (const e of [-1, 1]) b.box("boards", [e * (hb - 0.03), y, 0], [0.06, h / n - 0.008, half * 2 - 0.13], { bevel: 0.007, tint: tone() }); }
  };
  const straps = (y0: number, h: number, count: number) => { for (let i = 0; i < count; i++) for (const z of [-1, 1]) { const x = -hb + 0.12 + ((body - 0.24) * i) / (count - 1); b.box("iron", [x, y0 + h / 2 - 0.04, z * (half + 0.012)], [0.075, h + 0.1, 0.022], { bevel: 0.004 }); if (small) b.rivets("iron", Array.from({ length: 5 }, (_, k) => [x, y0 + 0.08 + (k * (h - 0.16)) / 4, z * (half + 0.023)] as V3), 0.014, [0, 0, z]); } for (const e of [-1, 1]) for (const z of [-0.45, 0.45]) b.box("iron", [e * (hb + 0.012), y0 + h / 2, z], [0.022, h, 0.075], { bevel: 0.004 }); };
  slab(b, "plank", [[-hb, -half + 0.02], [hb, -half + 0.02], [hb, half - 0.02], [-hb, half - 0.02]], floor - 0.03, floor + 0.03, { tint: [0.6, 0.55, 0.5] });
  if (kind === "coal") {
    const h = narrow ? 0.95 : 1.12;
    planks(narrow ? 5 : 6, floor + 0.03, h, tint); straps(floor, h, long ? 9 : 5);
    for (const z of [-1, 1]) b.box("iron", [0, floor + h + 0.04, z * (half - 0.03)], [body, 0.02, 0.09], { bevel: 0.003 });
    // Heaped coal.
    const nx = small ? 30 : 8, nz = small ? 12 : 5, y = (x: number, z: number) => floor + h - 0.16 + 0.42 * (1 - Math.abs(z / half) ** 2.4) * (1 - Math.abs(x / hb) ** 6) + 0.16 * (fbm(x * 2.6, z * 2.6, seed, 5, 3) - 0.5), S = b.span.coal, X = (i: number) => (i / nx - 0.5) * (body - 0.14), Z = (j: number) => (j / nz - 0.5) * (half * 2 - 0.14);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const at = (a: number, c: number): V3 => [X(a), y(X(a), Z(c)), Z(c)], q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]; b.face("coal", q.slice(0, 3), q.slice(0, 3).map((p): P2 => [p[0] / S, p[2] / S])); b.face("coal", [q[0], q[2], q[3]], [q[0], q[2], q[3]].map((p): P2 => [p[0] / S, p[2] / S])); }
    if (small) for (let i = 0; i < 110 * (body / 5.5); i++) { const x = (r() - 0.5) * (body - 0.35), z = (r() - 0.5) * (half * 2 - 0.35), k = r.range(0.035, 0.085); b.within(new THREE.Matrix4().compose(V(x, y(x, z) + k * 0.3, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), V(k * 1.3, k * 0.8, k)), () => lump(b, i % 9, "coal")); }
  } else if (kind === "van") {
    const h = narrow ? 1.95 : 2.1, top = floor + h, n = small ? Math.round(body / 0.16) : 6;
    for (const z of [-1, 1]) for (let i = 0; i < n; i++) { const x = -hb + (body * (i + 0.5)) / n; if (Math.abs(x) < 0.8 && z) continue; b.box("boards", [x, floor + h / 2, z * (half - 0.03)], [body / n - 0.006, h, 0.05], { bevel: 0.006, tint: times(tint, 0.84 + 0.3 * r()) }); }
    for (const e of [-1, 1]) for (let i = 0; i < 10; i++) b.box("boards", [e * (hb - 0.03), floor + h / 2 + 0.05, -half + (half * 2 * (i + 0.5)) / 10], [0.05, h + 0.1, (half * 2) / 10 - 0.006], { bevel: 0.006, tint: times(tint, 0.84 + 0.3 * r()) });
    for (const z of [-1, 1]) {
      for (let i = 0; i < 9; i++) b.box("boards", [-0.8 + 0.09 + i * 0.1775, floor + h / 2, z * (half + 0.03)], [0.17, h - 0.06, 0.045], { bevel: 0.006, tint: times(tint, 0.9 + 0.26 * r()) });
      for (const y of [floor + 0.25, floor + h - 0.3]) b.box("iron", [0, y, z * (half + 0.06)], [1.58, 0.07, 0.02], { bevel: 0.004 });
      b.beam("boards", [-0.7, floor + 0.32, z * (half + 0.062)], [0.7, floor + h - 0.38, z * (half + 0.062)], 0.025, 0.13, { tint: times(tint, 0.8) });
      b.rod("iron", [-1, top - 0.05, z * (half + 0.075)], [2.2, top - 0.05, z * (half + 0.075)], 0.018); b.box("iron", [0.68, floor + h * 0.45, z * (half + 0.075)], [0.05, 0.3, 0.05], { bevel: 0.01 });
      for (const x of [-hb + 0.05, -0.9, 0.9, hb - 0.05]) b.box("iron", [x, floor + h / 2, z * (half + 0.005)], [0.08, h, 0.03], { bevel: 0.005 });
    }
    const arc: P2[] = Array.from({ length: 11 }, (_, i): P2 => { const u = -1 + i / 5; return [u * (half + 0.08), top + 0.32 * (1 - u * u)]; });
    b.sweep("paint", rowsX(small ? [-hb - 0.06, -hb / 2, 0, hb / 2, hb + 0.06] : [-hb, hb]), [[-half - 0.08, top - 0.05], ...arc, [half + 0.08, top - 0.05]], { tint: [0.6, 0.6, 0.58] });
  } else {
    b.both(() => { for (let i = 0; i < 5; i++) { const x = -hb + 0.5 + ((body - 1) * i) / 4; b.box("iron", [x, floor + 0.5, half - 0.02], [0.07, 1.05, 0.07], { bevel: 0.008, tint: [1.1, 1, 0.9] }); } });
    const rows = [[5, 0.2], [4, 0.52], [3, 0.84]];
    for (const [n, y] of rows) for (let i = 0; i < n; i++) { const z = (i - (n - 1) / 2) * 0.41, rad = 0.17 + 0.03 * r(), dx = (r() - 0.5) * 0.3, l = hb - 0.35; b.rod("timber", [-l + dx, floor + 0.03 + y, z + 0.02 * r()], [l + dx, floor + 0.03 + y + 0.02 * r(), z], rad, { sides: 11, end: rad * 0.88, tint: [0.75 + 0.2 * r(), 0.62, 0.5] }); for (const e of [-1, 1]) b.latheTo("plank", [e * l + dx, floor + 0.03 + y, z], [e * 99, floor + 0.03 + y, z], [[rad * 0.86, 0.004], [0, 0.006]], { sides: 11, tint: [1.2, 1.05, 0.85] }); }
    for (const x of [-hb * 0.5, hb * 0.5]) b.tube("iron", [[x, floor, -half + 0.05], [x, floor + 0.75, -0.75], [x, floor + 1.1, 0], [x, floor + 0.75, 0.75], [x, floor, half - 0.05]], 0.014, { sides: 5, bend: 0.3 });
  }
  return stock.done(body + reach * 2, kind === "coal" ? (long ? 38 : 14) : long ? 26 : 10, [0, 1]);
}
