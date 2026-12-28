// Engines: three steam engines with their outside gear, and an electric one. The gear is posed by `gear`, so rods, crosshead,
// link and valve stay joined at every place of the wheels, and the steam that leaves the chimney is timed by the same crank.
import * as THREE from "three";
import { Gear, gearFor } from "./gear.ts";
import { Batch, circle, type Finish, type P2, times, type Tint, V, type V3 } from "./mesh.ts";
import { fbm } from "./noise.ts";
import { lump } from "./track.ts";
import { bogie, coupler, rounded, rowsX, slab, Stock, type Vehicle, wheelset } from "./stock.ts";
import type { Role, Style } from "./styles.ts";

export type Engine = Vehicle & {
  /** Set the gear by hand: 1 is full ahead, -1 full back. */
  notch(value: number): void;
  gear?: Gear;
  /** Mouth of the chimney and the cylinder cocks, about the vehicle. */
  chimney?: V3; cocks?: V3[];
  /** Metres between two beats of the exhaust. */
  beat: number;
  /** An engine may bring a tender, which is a vehicle of its own. */
  tender?: Vehicle;
};
type Plan = {
  wheel: number; axles: number[]; driven: number; crank: number; reach: number; slope: number;
  lead: { at: number; axles: number[]; radius: number }; trail?: { at: number; axles: number[]; radius: number };
  /** Boiler: height of its middle, radius, and from the firebox to the smokebox door. */
  boiler: { y: number; r: number; back: number; box: number; front: number };
  cab: { from: number; to: number; high: number }; deck: number; half: number; rear: number; front: number; tanks?: { from: number; to: number; high: number };
  tonnes: number; spokes: number; gear: boolean; cylinder: number; tender: boolean;
};
const plans: Record<string, Plan> = {
  alpine: { wheel: 0.5, axles: [1.28, 0, -1.28], driven: 0, crank: 0.25, reach: 1.55, slope: 0, lead: { at: 2.98, axles: [0], radius: 0.34 }, trail: { at: -2.9, axles: [0], radius: 0.34 }, boiler: { y: 1.98, r: 0.56, back: -1.5, box: 2.05, front: 3.12 }, cab: { from: -2.95, to: -1.5, high: 3.25 }, deck: 1.2, half: 1.2, rear: -4, front: 3.85, tanks: { from: -1.5, to: 1.35, high: 2.22 }, tonnes: 42, spokes: 11, gear: true, cylinder: 0.2, tender: false },
  victorian: { wheel: 0.98, axles: [1.05, -1.05, -3.2], driven: 1, crank: 0.33, reach: 3.05, slope: 0, lead: { at: 3.95, axles: [0.98, -0.98], radius: 0.48 }, boiler: { y: 2.62, r: 0.78, back: -4.1, box: 3.05, front: 4.55 }, cab: { from: -5.3, to: -4.1, high: 3.86 }, deck: 1.52, half: 1.28, rear: -5.75, front: 5.6, tonnes: 72, spokes: 20, gear: true, cylinder: 0.24, tender: true },
  frontier: { wheel: 0.8, axles: [-0.35, -2.75], driven: 0, crank: 0.3, reach: 2.45, slope: 0, lead: { at: 2.85, axles: [0.82, -0.82], radius: 0.36 }, boiler: { y: 2.12, r: 0.6, back: -3.3, box: 2.3, front: 3.35 }, cab: { from: -4.5, to: -2.55, high: 3.72 }, deck: 1.62, half: 1.3, rear: -4.7, front: 4.05, tonnes: 34, spokes: 16, gear: false, cylinder: 0.21, tender: true },
};
/** A bar with round eyes at both ends, from the origin along +X. */
function rodPlate(b: Batch, length: number, eye0: number, eye1: number, high: number, thick: number, options: { role?: Role; tint?: Tint; fluted?: boolean; brass?: boolean } = {}) {
  const { role = "rod", tint = [0.92, 0.92, 0.94] } = options, a0 = Math.asin(Math.min(1, high / 2 / eye0)), a1 = Math.asin(Math.min(1, (high * 0.42) / eye1));
  b.plate(role, [...circle(eye0, 14, [0, 0], a0, Math.PI * 2 - a0), ...circle(eye1, 14, [length, 0], Math.PI + a1, Math.PI * 3 - a1)], thick, { tint, bevel: 0.008 });
  if (options.fluted && b.detail > 1) for (const e of [-1, 1]) b.plate(role, [[eye0 * 1.5, -high * 0.24], [length - eye1 * 1.6, -high * 0.2], [length - eye1 * 1.6, high * 0.2], [eye0 * 1.5, high * 0.24]].map(([x, y]): P2 => [x, y]), 0.002, { tint: times(tint, 0.62), bevel: 0 });
  for (const [x, r] of [[0, eye0], [length, eye1]]) { b.latheTo(options.brass === false ? role : "brass", [x, 0, -thick * 0.62], [x, 0, 9], [[0, 0], [r * 0.62, 0], [r * 0.62, thick * 1.24], [r * 0.5, thick * 1.36], [0, thick * 1.4]], { sides: 14 }); b.nut("rod", [x, 0, thick * 0.78], [0, 0, 1], r * 0.34, 0.018, [0.7, 0.7, 0.72]); }
  if (b.detail > 1 && high > 0.06) for (const [x, r] of [[0, eye0], [length, eye1]]) b.latheTo("brass", [x + (x ? -r * 0.2 : r * 0.2), r * 0.85, 0], [x + (x ? -r * 0.2 : r * 0.2), 9, 0], [[0.02, 0], [0.02, 0.04], [0.012, 0.05], [0, 0.056]], { sides: 8 });
}
const node = (b: Batch, finish: Finish, name: string) => { const g = b.build(finish, name); return g; };
/** Coal in a heap within a rectangle. */
function heap(b: Batch, x0: number, x1: number, half: number, y: number, high: number, seed: number) {
  const nx = b.detail > 1 ? 16 : 5, nz = b.detail > 1 ? 12 : 5, S = b.span.coal, r = b.random, Y = (x: number, z: number) => y + high * (1 - Math.abs(z / half) ** 2.6) * (1 - Math.abs((x - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 4) + 0.15 * (fbm(x * 2.6, z * 2.6, seed, 5, 3) - 0.5), X = (i: number) => x0 + ((x1 - x0) * i) / nx, Z = (j: number) => -half + (2 * half * j) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const at = (a: number, c: number): V3 => [X(a), Y(X(a), Z(c)), Z(c)], q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]; for (const f of [[0, 1, 2], [0, 2, 3]]) b.face("coal", f.map((k) => q[k]), f.map((k): P2 => [q[k][0] / S, q[k][2] / S])); }
  if (b.detail > 1) for (let i = 0; i < 46 * (x1 - x0) * half; i++) { const x = r.range(x0 + 0.1, x1 - 0.1), z = r.range(-half + 0.1, half - 0.1), k = r.range(0.035, 0.085); b.within(new THREE.Matrix4().compose(V(x, Y(x, z) + k * 0.3, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), V(k * 1.3, k * 0.8, k)), () => lump(b, i % 9, "coal")); }
}
/** A lamp with its handle, whose glass faces +X. */
function lamp(b: Batch, [x, y, z]: V3, size: number, body: Role, tint: Tint, light: Role = "lamp") {
  b.move(x, y, z, () => { b.lathe(body, [[0, 0], [size * 0.55, 0], [size * 0.55, size * 0.1], [size * 0.5, size * 0.14], [size * 0.5, size * 1.15], [size * 0.36, size * 1.4], [size * 0.2, size * 1.45], [size * 0.2, size * 1.6], [size * 0.28, size * 1.62], [0, size * 1.72]], { sides: 16, tint }); b.latheTo("brass", [size * 0.4, size * 0.65, 0], [9, size * 0.65, 0], [[size * 0.42, 0], [size * 0.46, size * 0.2], [size * 0.4, size * 0.22], [size * 0.36, size * 0.17]], { sides: 18 }); b.latheTo(light, [size * 0.4, size * 0.65, 0], [9, size * 0.65, 0], [[size * 0.36, size * 0.17], [size * 0.2, size * 0.22], [0, size * 0.24]], { sides: 14 }); });
}

/** The steam engine of a style, with its tender if it has one. */
export function steamEngine(s: Style, finish: Finish, options: { detail?: number; seed?: number; light?: boolean } = {}): Engine {
  const p = plans[s.id] ?? plans.alpine, { detail = 2, seed = 1 } = options, stock = new Stock(s, finish, "engine", detail, seed), b = stock.body, small = detail > 1, R = p.wheel, g2 = s.limits.gauge / 2, green = s.colours.engine, red = s.colours.frame, gold = s.colours.lining, trim: Tint = [1, 1, 1], west = s.id === "frontier", tank = !p.tender, B = p.boiler;
  // Planes of the gear, from the wheels outwards.
  const zc = g2 + 0.175, zm = g2 + 0.255, zg = g2 + 0.34, cylX = p.axles[p.driven] + p.reach + p.crank + 0.46, spec = gearFor(R, p.crank, p.reach), gear = new Gear(spec), X0 = p.axles[p.driven];
  const coupled = stock.truck({ at: 0, axles: p.axles, radius: R });
  for (const [i, a] of coupled.axles.entries()) {
    wheelset(a.batch, s, { radius: R, spokes: p.spokes, tint: west ? red : s.id === "victorian" ? green : red, crank: { throw: p.crank, angle: 0, weight: i === p.driven ? 0.85 : 0.6 } });
    if (i === p.driven) a.batch.both((side) => {
      // The long pin of the driven wheel, and on its end the return crank.
      const phase = side > 0 ? 0 : Math.PI / 2, c: V3 = [Math.cos(phase) * p.crank, Math.sin(phase) * p.crank, 0]; const e0 = gear.pose(0).eccentric, turn = phase, e: V3 = [e0.x * Math.cos(turn) - e0.y * Math.sin(turn), e0.x * Math.sin(turn) + e0.y * Math.cos(turn), 0];
      a.batch.rod("rod", [c[0], c[1], zc - g2 + g2 - 0.08], [c[0], c[1], zm + 0.05], 0.05, { sides: 14 });
      if (p.gear) a.batch.move(c[0], c[1], zg - 0.035, () => a.batch.turn("z", Math.atan2(e[1] - c[1], e[0] - c[0]), [0, 0, 0], () => { const l = Math.hypot(e[1] - c[1], e[0] - c[0]); a.batch.plate("rod", [...circle(0.07, 8, [0, 0], Math.PI / 2, Math.PI * 1.5), ...circle(0.05, 8, [l, 0], -Math.PI / 2, Math.PI / 2)], 0.045, { bevel: 0.008 }); a.batch.rod("rod", [l, 0, 0], [l, 0, 0.075], 0.026); }));
    });
  }
  // Leading and trailing wheels steer by themselves.
  if (p.lead.axles.length > 1) { bogie(stock, p.lead.at, p.lead.axles[0] * 2, p.lead.radius, west ? "bar" : "plate", red); }
  else for (const q of [p.lead, p.trail]) if (q) { const t = stock.truck(q); wheelset(t.axles[0].batch, s, { radius: q.radius, spokes: 9, tint: red }); const e = -Math.sign(q.at); t.batch.both(() => { t.batch.box("iron", [0, q.radius, g2 + 0.15], [0.2, 0.22, 0.12], { bevel: 0.015 }); t.batch.box("paint", [0, q.radius + 0.16, g2 + 0.13], [0.62, 0.07, 0.06], { tint: red }); t.batch.beam("paint", [0, q.radius + 0.1, g2 - 0.12], [e * 1.05, q.radius + 0.12, 0.05], 0.06, 0.1, { tint: red }); }); t.batch.rod("iron", [e * 1.05, q.radius, 0], [e * 1.05, q.radius + 0.25, 0], 0.07); }

  // Frames, with cut-outs over the axles, and what ties them.
  const fy0 = R - 0.14, fy1 = p.deck - 0.06, zf = g2 - 0.135;
  b.both(() => {
    b.move(0, 0, zf, () => b.plate("paint", [[p.rear + 0.05, fy1], [p.rear + 0.05, Math.max(fy0 + 0.25, p.trail ? 0.78 : 0.6)], ...[...p.axles].reverse().flatMap((x): P2[] => [[x - 0.42, fy0 + 0.22], [x - 0.24, fy0 - 0.02], [x + 0.24, fy0 - 0.02], [x + 0.42, fy0 + 0.22]]), [p.lead.at - 0.7, Math.max(fy0 + 0.3, 0.86)], [p.front - 0.05, Math.max(fy0 + 0.3, 0.86)], [p.front - 0.05, fy1]], 0.035, { tint: red }));
    if (small) for (const x of p.axles) spring(b, x, fy1 - 0.02, zf - 0.07);
    // Brake hangers and blocks ahead of each coupled wheel.
    for (const x of p.axles) { b.box("rust", [x - R - 0.045, R - 0.03, g2 + 0.03], [0.06, 0.34, 0.09], { bevel: 0.012 }); b.beam("iron", [x - R - 0.075, R - 0.18, g2 + 0.03], [x - R - 0.02, fy1 - 0.05, g2 + 0.03], 0.03, 0.05); }
    b.rod("iron", [p.axles.at(-1)! - R - 0.1, R - 0.2, g2 - 0.1], [p.axles[0] - R - 0.05, R - 0.2, g2 - 0.1], 0.02);
  });
  for (const x of [...p.axles.map((q) => q + R + 0.12), p.rear + 0.4]) b.box("paint", [x, fy1 - 0.24, 0], [0.05, 0.36, zf * 2], { tint: times(red, 0.7) });
  // Buffer beams and couplers.
  const beamY = s.limits.gauge < 1.2 ? 0.72 : 1.04;
  b.box("paint", [p.front, beamY + 0.02, 0], [0.09, 0.4, p.half * 2 - 0.06], { tint: red, bevel: 0.015 }); if (tank) b.box("paint", [p.rear, beamY + 0.02, 0], [0.09, 0.4, p.half * 2 - 0.06], { tint: red, bevel: 0.015 });
  const reach = s.limits.gauge < 1.2 ? 0.42 : 0.48;
  if (!west) b.turn("y", 0, [p.front + 0.04, 0, 0], () => coupler(b, s, beamY, reach, [0.35, 0.35, 0.35]));
  if (tank) b.turn("y", Math.PI, [p.rear - 0.04, 0, 0], () => coupler(b, s, beamY, reach, [0.35, 0.35, 0.35]));

  // Running boards. They step up over the cylinders where the wheels are large.
  if (!west) {
    slab(b, "iron", [[p.rear, -p.half], [p.front - 0.02, -p.half], [p.front - 0.02, p.half], [p.rear, p.half]], p.deck - 0.03, p.deck, { tint: [0.75, 0.75, 0.75] });
    b.both(() => { b.box("paint", [(p.rear + p.front) / 2, p.deck - 0.07, p.half - 0.012], [p.front - p.rear, 0.13, 0.024], { tint: red, bevel: 0.006 }); b.box("paint", [(p.rear + p.front) / 2, p.deck - 0.07, p.half + 0.001], [p.front - p.rear, 0.012, 0.004], { tint: gold, bevel: 0 }); });
    // Splashers over wheels that reach through the board.
    for (const x of p.axles) if (R * 2 + 0.06 > p.deck) b.both(() => { const rr = R + 0.09, a = Math.acos(Math.min(1, (p.deck - R) / rr)), arc = Array.from({ length: 17 }, (_, i): P2 => { const t = Math.PI / 2 + a - (2 * a * i) / 16; return [x + Math.cos(t) * rr, R + Math.sin(t) * rr]; }); b.move(0, 0, g2 + 0.17, () => b.plate("enamel", arc, 0.02, { tint: green })); for (let i = 0; i < 16; i++) { const [q, w] = [arc[i], arc[i + 1]]; b.face("enamel", [[q[0], q[1], g2 + 0.18], [w[0], w[1], g2 + 0.18], [w[0], w[1], g2 - 0.16], [q[0], q[1], g2 - 0.16]], undefined, green); } b.tube("brass", arc.map(([u, v]): V3 => [u, v, g2 + 0.181]), 0.013, { sides: 6 }); });
  } else b.both(() => { slab(b, "plank", [[-2.5, p.half - 0.42], [3.1, p.half - 0.42], [3.1, p.half - 0.02], [-2.5, p.half - 0.02]], p.deck - 0.03, p.deck + 0.012, { tint: [0.9, 0.62, 0.42] }); b.box("brass", [0.3, p.deck - 0.01, p.half - 0.008], [5.6, 0.05, 0.02], { bevel: 0.006 }); });

  // Boiler, firebox, smokebox.
  const sides = small ? 40 : 16, along = (role: Role, x: number, profile: P2[], tint: Tint, y = B.y) => b.latheTo(role, [x, y, 0], [99, y, 0], profile, { sides, tint });
  const jacket: Role = "enamel", boilerTint: Tint = west ? [0.3, 0.37, 0.46] : green, bx = west ? -1.75 : s.id === "victorian" ? -1.9 : B.back;
  along(jacket, bx, [[B.r, 0], [B.r, B.box - bx]], boilerTint);
  along("soot", B.box, [[B.r, -0.01], [B.r + 0.035, 0], [B.r + 0.035, B.front - B.box - 0.02], [B.r + 0.015, B.front - B.box], [0, B.front - B.box]], [1.7, 1.7, 1.75]);
  if (small) { for (const x of [B.box + 0.05, B.front - 0.07]) b.rivets("soot", circle(B.r + 0.035, 44).map(([u, v]): V3 => [x, B.y + v, u]), 0.012, [0, 1, 0], [1.8, 1.8, 1.8]); }
  // The door bulges, hangs on two straps and is closed by a dart.
  const dr = B.r * 0.86; along("soot", B.front, [[dr, 0], [dr, 0.03], [dr * 0.94, 0.05], [dr * 0.7, 0.1], [dr * 0.35, 0.135], [0, 0.145]], [1.9, 1.9, 1.95]); along("rod", B.front, [[dr + 0.012, 0], [dr + 0.012, 0.018], [dr - 0.01, 0.034]], [0.85, 0.85, 0.85]);
  for (const y of [-0.2, 0.2]) b.beam("iron", [B.front + 0.075, B.y + y * B.r * 1.4, dr], [B.front + 0.13, B.y + y * B.r * 1.4, -dr * 0.25], 0.055, 0.018, { up: [1, 0, 0], tint: [1.4, 1.4, 1.4] }); b.rod("iron", [B.front + 0.06, B.y - 0.36, dr + 0.02], [B.front + 0.06, B.y + 0.36, dr + 0.02], 0.02);
  b.rod("rod", [B.front + 0.13, B.y, 0], [B.front + 0.23, B.y, 0], 0.03); for (const [d, a] of [[0.17, 0.6], [0.21, 2.2]]) b.rod("rod", [B.front + d, B.y, 0], [B.front + d, B.y + Math.sin(a) * 0.19, Math.cos(a) * 0.19], 0.013);
  // Bands round the jacket.
  const bands = Math.round((B.box - bx) / 0.72); for (let i = 0; i <= bands; i++) { const x = bx + 0.05 + ((B.box - bx - 0.1) * i) / bands; along(west || s.id === "alpine" ? "brass" : jacket, x - 0.024, [[B.r, 0], [B.r + 0.006, 0.002], [B.r + 0.006, 0.046], [B.r, 0.048]], west || s.id === "alpine" ? trim : [0.05, 0.05, 0.05]); if (s.id === "victorian") for (const e of [-0.037, 0.027]) along("paint", x + e, [[B.r + 0.001, 0], [B.r + 0.003, 0.001], [B.r + 0.003, 0.009], [B.r + 0.001, 0.01]], gold); }
  if (bx > B.back) {
    // A firebox of its own: round over the boiler, and flat sides that go down between the frames.
    const w = B.r + (west ? 0.1 : 0.06), top = B.y + B.r + (west ? 0.16 : 0.08), arc = Array.from({ length: small ? 19 : 9 }, (_, i, a = small ? 18 : 8): P2 => { const t = Math.PI * (1 - i / a), k = west ? 1 : 0.78, c = Math.cos(t), n = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** k * w, top - w + n ** k * w]; }), low = p.deck - (west ? 0.25 : 0.3);
    b.sweep(jacket, rowsX([B.back, (B.back + bx) / 2, bx]), [[-w, low], ...arc, [w, low]], { tint: boilerTint });
    for (const x of [B.back + 0.04, bx - 0.03]) b.sweep(west ? "brass" : "paint", rowsX([x - 0.02, x + 0.02]), [[-w - 0.008, low], ...arc.map(([u, v]): P2 => [u * (1 + 0.008 / w), v + 0.008 * Math.max(0, (v - top + w) / w)]), [w + 0.008, low]], { tint: west ? trim : gold });
  }
  // Saddle or skirt under the smokebox, down to the cylinders.
  const sx = (B.box + B.front) / 2; b.box("soot", [sx, (p.deck + B.y - B.r * 0.6) / 2 - 0.15, 0], [(B.front - B.box) * 0.86, B.y - B.r * 0.6 - p.deck + 0.55, B.r * 1.25], { bevel: 0.03, tint: [1.7, 1.7, 1.75] });
  if (tank || s.id === "victorian") for (const x of [B.back + 0.9, 0.7]) b.box("iron", [x, (p.deck + B.y - B.r * 0.8) / 2, 0], [0.06, B.y - B.r * 0.8 - p.deck + 0.2, B.r * 1.5], {});

  // Chimney, dome, sand box, valves, whistle and bell.
  const chimneyX = west ? B.box + 0.5 : B.box + (B.front - B.box) * 0.48, top = B.y + B.r + 0.03; let mouth = 0;
  b.move(chimneyX, top, 0, () => {
    if (west) { mouth = 1.52; b.lathe("soot", [[0.36, -0.12], [0.27, -0.02], [0.2, 0.05], [0.19, 0.52], [0.24, 0.6], [0.5, 1.02], [0.555, 1.12], [0.555, 1.18], [0.5, 1.24], [0.33, 1.42], [0.35, 1.46], [0.35, mouth], [0.3, mouth], [0.28, 1.4], [0, 1.4]], { sides: 32, tint: [1.8, 1.8, 1.8] }); for (const [r, y] of [[0.562, 1.15], [0.25, 0.58]]) b.lathe("brass", [[r, y - 0.025], [r + 0.012, y - 0.01], [r + 0.012, y + 0.015], [r, y + 0.025]], { sides: 32 }); }
    else { const h = s.id === "alpine" ? 0.98 : 0.62, r = s.id === "alpine" ? 0.17 : 0.235; mouth = h; b.lathe("soot", [[r * 2.05, -0.16], [r * 1.55, -0.05], [r * 1.15, 0.05], [r, 0.16], [r * 0.95, h * 0.55], [r * 1.02, h - 0.12], [r * 1.12, h - 0.11], [r * 1.16, h - 0.03], [r * 1.08, h], [r * 0.82, h], [r * 0.8, h - 0.25], [0, h - 0.25]], { sides: 30, tint: [1.9, 1.9, 1.95] }); if (s.id === "victorian") b.lathe("copper", [[r * 1.03, h - 0.12], [r * 1.13, h - 0.11], [r * 1.18, h - 0.03], [r * 1.09, h + 0.004], [r * 0.84, h + 0.004]], { sides: 30 }); }
  });
  const dome = (x: number, r: number, h: number, role: Role, tint: Tint) => b.move(x, top - 0.02, 0, () => { b.lathe(role, [[r * 1.42, -0.2], [r * 1.2, -0.06], [r * 1.03, 0.02], [r, 0.1], [r, h - r * 0.72], [r * 0.9, h - r * 0.36], [r * 0.64, h - r * 0.12], [r * 0.3, h - 0.01], [0, h]], { sides: 32, tint }); });
  if (west) {
    dome(0.75, 0.27, 0.72, "paint", s.colours.coach2); dome(-1.05, 0.33, 0.84, "brass", trim); for (const [x, h, r] of [[0.75, 0.52, 0.275], [0.75, 0.1, 0.3]]) b.move(x, top, 0, () => b.lathe("brass", [[r, h - 0.03], [r + 0.02, h], [r, h + 0.03]], { sides: 28 }));
    // The bell hangs in a yoke between sand box and steam dome.
    b.move(-0.12, top, 0, () => { for (const z of [-0.2, 0.2]) b.tube("iron", [[0, -0.03, z], [0, 0.42, z], [0, 0.5, z * 0.5]], 0.02, { bend: 0.1, sides: 6 }); b.rod("iron", [0, 0.44, -0.21], [0, 0.44, 0.21], 0.018); b.lathe("brass", [[0.17, 0.08], [0.165, 0.11], [0.12, 0.2], [0.1, 0.32], [0.05, 0.38], [0, 0.39]], { sides: 22 }); b.lathe("brass", [[0.155, 0.11], [0.1, 0.22], [0, 0.3]].reverse() as P2[], { sides: 16 }); b.rod("iron", [0, 0.06, 0], [0, 0.25, 0], 0.02); });
    // A lamp as large as a box, on brackets before the stack.
    b.move(B.front - 0.12, B.y + B.r + 0.06, 0, () => { b.box("iron", [0.06, -0.02, 0], [0.62, 0.035, 0.6], {}); b.box("paint", [0.05, 0.3, 0], [0.5, 0.56, 0.52], { tint: s.colours.coach2, bevel: 0.02 }); b.box("brass", [0.05, 0.6, 0], [0.56, 0.05, 0.58], { bevel: 0.015 }); b.lathe("paint", [[0.1, 0.62], [0.08, 0.72], [0.13, 0.74], [0, 0.8]], { sides: 12, tint: s.colours.coach2 }); b.latheTo("brass", [0.3, 0.3, 0], [9, 0.3, 0], [[0.23, 0], [0.24, 0.035], [0.205, 0.045]], { sides: 26 }); b.latheTo("lamp", [0.3, 0.3, 0], [9, 0.3, 0], [[0.205, 0.03], [0, 0.036]], { sides: 22, tint: options.light ? [1, 1, 1] : [0.35, 0.33, 0.3] }); });
  } else {
    const dx = s.id === "alpine" ? 0.55 : -0.35; dome(dx, s.id === "alpine" ? 0.27 : 0.34, s.id === "alpine" ? 0.6 : 0.56, s.id === "victorian" ? "brass" : jacket, s.id === "victorian" ? trim : green);
    if (s.id === "alpine") b.move(1.38, top - 0.04, 0, () => { b.lathe(jacket, [[0.26, -0.1], [0.24, 0], [0.24, 0.26], [0.2, 0.36], [0, 0.42]], { sides: 24, tint: green }); b.lathe("brass", [[0.06, 0.4], [0.06, 0.45], [0, 0.47]], { sides: 10 }); });
  }
  const vx = west ? -1.05 : s.id === "victorian" ? -3 : -0.75, vy = west ? top + 0.8 : top + (s.id === "victorian" ? 0.04 : -0.03); for (const z of [-0.085, 0.085]) b.move(vx, vy, z, () => b.lathe("brass", [[0.05, -0.04], [0.05, 0.05], [0.035, 0.06], [0.035, 0.2], [0.05, 0.21], [0.045, 0.25], [0.015, 0.26], [0.012, 0.3], [0, 0.3]], { sides: 12 }));
  b.move(p.cab.to + 0.28, west ? B.y + B.r + 0.14 : top - 0.02, west ? -0.2 : 0.17, () => b.lathe("brass", [[0.022, -0.05], [0.022, 0.1], [0.05, 0.11], [0.05, 0.13], [0.038, 0.14], [0.042, 0.29], [0.02, 0.32], [0, 0.33]], { sides: 12 }));
  // Handrails along the boiler, on turned stanchions.
  const hy = B.y + B.r * 0.42, hz = Math.sqrt(B.r ** 2 - (B.r * 0.42) ** 2) + 0.075, h0 = tank ? (p.tanks!.to + 0.1) : west ? -1.6 : bx, n = Math.max(2, Math.round((B.front - h0) / 0.95));
  b.both(() => { b.rod(west ? "brass" : "rod", [h0, hy, hz], [B.front - 0.1, hy, hz], 0.0145, { sides: 8 }); for (let i = 0; i <= n; i++) { const x = h0 + 0.05 + ((B.front - 0.2 - h0) * i) / n; b.latheTo("brass", [x, hy - 0.035, hz - 0.085], [x, hy, hz], [[0.018, 0], [0.011, 0.03], [0.011, 0.07], [0.024, 0.08], [0.028, 0.095], [0.02, 0.115], [0, 0.12]], { sides: 8 }); } });
  // Pipes: steam to the cylinders, water from the injectors, sand to the wheels.
  b.both(() => {
    if (!west) b.tube("copper", [[p.cab.to + 0.05, p.deck + 0.32, tank ? 1.0 : 0.86], [tank ? p.tanks!.to + 0.2 : bx + 0.4, p.deck + 0.32, tank ? 1.0 : 0.86], [tank ? p.tanks!.to + 0.35 : bx + 0.9, B.y - 0.1, B.r + 0.02], [tank ? p.tanks!.to + 0.35 : bx + 0.9, B.y + 0.05, B.r - 0.05]], 0.026, { bend: 0.18 });
    const sand = west ? 0.75 : s.id === "alpine" ? 1.38 : 2.2; b.tube("iron", [[sand, B.y + B.r * 0.75, B.r * 0.66], [sand, B.y, B.r + 0.02], [sand - 0.05, p.deck, B.r + 0.05], [p.axles[0] + R * 0.82, 0.16, g2 + 0.03]], 0.017, { bend: 0.15, sides: 6 });
    b.latheTo("soot", [cylX - 0.02, R + 0.3, zm - 0.12], [chimneyX, B.y - 0.1, B.r * 0.72], [[0.085, 0], [0.085, 1.4]], { sides: 14, tint: [1.8, 1.8, 1.8] });
  });
  b.latheTo("iron", [chimneyX - 0.35, B.y, -B.r - 0.02], [chimneyX - 0.35, B.y, -9], [[0.11, 0], [0.11, 0.05], [0.06, 0.07], [0, 0.07]], { sides: 16 });
  if (!west) { b.move(chimneyX - 0.62, p.deck, -(B.r + 0.16), () => { b.lathe("paint", [[0.14, 0.02], [0.14, 0.42], [0.1, 0.46], [0.1, 0.5], [0.13, 0.52], [0.13, 0.88], [0.08, 0.93], [0, 0.95]], { sides: 18, tint: [0.12, 0.12, 0.13] }); for (const y of [0.1, 0.34, 0.6, 0.8]) b.lathe("brass", [[0.143, y], [0.147, y + 0.01], [0.143, y + 0.02]], { sides: 18 }); }); }

  // Side tanks with a filler on each, flush rivets and a line of paint.
  if (p.tanks) {
    const { from, to, high } = p.tanks, z0 = 0.66, z1 = p.half - 0.05;
    b.both(() => {
      slab(b, jacket, rounded(from, z0, to, z1, 0.07, 3), p.deck, high, { tint: green, bevel: 0.02 });
      const m = 0.11, box = (x0: number, y0: number, x1: number, y1: number, w: number, t: Tint) => { for (const [cx, cy, a, c] of [[(x0 + x1) / 2, y0, x1 - x0, w], [(x0 + x1) / 2, y1, x1 - x0, w], [x0, (y0 + y1) / 2, w, y1 - y0], [x1, (y0 + y1) / 2, w, y1 - y0]]) b.box("paint", [cx, cy, z1 + 0.002], [a, c, 0.004], { bevel: 0, tint: t }); };
      box(from + m, p.deck + m, to - m, high - m, 0.022, gold);
      if (small) for (const y of [p.deck + 0.045, high - 0.045]) b.rivets(jacket, Array.from({ length: 34 }, (_, i) => [from + 0.06 + ((to - from - 0.12) * i) / 33, y, z1] as V3), 0.009, [0, 0, 1], green);
      b.move(to - 0.55, high, (z0 + z1) / 2, () => b.lathe(jacket, [[0.17, 0], [0.17, 0.09], [0.19, 0.1], [0.19, 0.125], [0.05, 0.15], [0, 0.15]], { sides: 20, tint: green }));
      b.box("brass", [(from + to) / 2, (p.deck + high) / 2, z1 + 0.012], [0.62, 0.2, 0.022], { bevel: 0.006 }); b.box("paint", [(from + to) / 2, (p.deck + high) / 2, z1 + 0.024], [0.57, 0.15, 0.004], { bevel: 0, tint: red });
      if (small) for (let i = 0; i < 4; i++) b.box("brass", [(from + to) / 2 - 0.18 + i * 0.12, (p.deck + high) / 2, z1 + 0.028], [i % 2 ? 0.05 : 0.026, 0.1, 0.008], { bevel: 0.002 });
      b.rod("rod", [to + 0.03, p.deck + 0.25, z1 - 0.08], [to + 0.03, high - 0.1, z1 - 0.08], 0.014);
    });
  }

  // Cab.
  const { from: cx0, to: cx1, high: cy } = p.cab, ch = p.half - 0.03, y0 = west ? p.deck - 0.28 : p.deck, crown = cy + (west ? 0.22 : 0.34), wall: Role = west ? "boards" : jacket, cabTint: Tint = west ? s.colours.coach2 : green;
  const roofLine = (w: number, base = cy): P2[] => Array.from({ length: 13 }, (_, i): P2 => { const u = -1 + i / 6; return [u * w, base + (crown - cy) * (1 - Math.abs(u) ** 2.1)]; });
  b.both(() => {
    const mid = (cx0 + cx1) / 2, w = cx1 - cx0;
    b.move(0, 0, ch, () => {
      if (west) { b.plate(wall, rounded(cx0, y0, cx1, cy, 0.01, 1), 0.05, { tint: cabTint, holes: [rounded(cx0 + 0.13, p.deck + 0.82, mid - 0.06, cy - 0.2, 0.16, 5), rounded(mid + 0.06, p.deck + 0.82, cx1 - 0.13, cy - 0.2, 0.16, 5)] }); for (const [a, c] of [[cx0 + 0.13, mid - 0.06], [mid + 0.06, cx1 - 0.13]]) b.move(0, 0, 0.03, () => b.tube("brass", [...rounded(a, p.deck + 0.82, c, cy - 0.2, 0.16, 5), rounded(a, p.deck + 0.82, c, cy - 0.2, 0.16, 5)[0]].map(([u, v]): V3 => [u, v, 0]), 0.012, { sides: 5 })); }
      else if (tank) { b.plate(wall, [[cx0, y0], [mid - 0.22, y0], [mid - 0.22, p.deck + 1.02], [mid - 0.3, p.deck + 1.12], [cx0 + 0.12, p.deck + 1.12], [cx0 + 0.12, cy - 0.16], [cx1 - 0.12, cy - 0.16], [cx1 - 0.12, p.deck + 1.12], [mid + 0.4, p.deck + 1.12], [mid + 0.32, p.deck + 1.02], [mid + 0.32, y0], [cx1, y0], [cx1, cy], [cx0, cy]], 0.035, { tint: cabTint }); }
      else b.plate(wall, [[cx0 + 0.3, y0], [cx1, y0], [cx1, cy], [cx0 + 0.05, cy], [cx0 + 0.08, cy - 0.22], [cx0 + 0.42, cy - 0.5], [cx0 + 0.52, p.deck + 1.3], [cx0 + 0.42, p.deck + 1.05], [cx0 + 0.3, p.deck + 0.96]], 0.035, { tint: cabTint, holes: [rounded(cx1 - 0.52, p.deck + 1.12, cx1 - 0.12, cy - 0.32, 0.13, 5)] });
    });
    if (!west) { for (const x of tank ? [mid - 0.26, mid + 0.36] : [cx0 + 0.27]) b.rod("brass", [x, p.deck - 0.02, ch + 0.05], [x, p.deck + 1.25, ch + 0.05], 0.015); b.box("paint", [mid + w * 0.36, p.deck + 0.52, ch + 0.0195], [0.012, 0.8, 0.003], { bevel: 0, tint: gold }); }
    // Steps.
    const sx2 = tank ? mid + 0.05 : cx0 + 0.35; for (const [y, out] of [[p.deck - 0.36, 0], [p.deck - 0.72, 0.05]]) { b.box("plank", [sx2, y, ch - 0.02 + out], [0.42, 0.035, 0.22], { bevel: 0.006, tint: [0.55, 0.48, 0.42] }); } for (const e of [-0.21, 0.21]) b.box("iron", [sx2 + e, p.deck - 0.4, ch - 0.08], [0.02, 0.72, 0.1], { bevel: 0.004 });
  });
  for (const [x, e] of [[cx1 - 0.02, 1], ...(tank ? [[cx0 + 0.02, -1]] : [])]) b.within(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0, 0), () => {
    // Front and back walls with round or arched lights.
    b.plate(wall, [[-ch, y0], [ch, y0], ...roofLine(ch, cy - 0.035).reverse()], 0.03, { tint: cabTint, holes: [-1, 1].map((k) => (west ? rounded(k * 0.86 - 0.24, p.deck + 0.95, k * 0.86 + 0.24, cy - 0.12, 0.1) : circle(0.185, 20, [k * (tank ? 0.72 : 0.84), cy - 0.3]))) });
    for (const k of [-1, 1]) { b.box("glass", [k * (west ? 0.86 : tank ? 0.72 : 0.84), west ? (p.deck + cy + 0.83) / 2 : cy - 0.3, 0], [0.5, west ? cy - p.deck - 1.0 : 0.38, 0.006], { bevel: 0 }); if (!west) b.latheTo("brass", [k * (tank ? 0.72 : 0.84), cy - 0.3, e * 0.012], [k * (tank ? 0.72 : 0.84), cy - 0.3, e * 9], [[0.215, 0], [0.215, 0.012], [0.18, 0.016], [0.18, 0]], { sides: 22 }); }
  });
  const rx0 = cx0 - (west ? 0.55 : tank ? 0.18 : 0.35), rx1 = cx1 + (west ? 0.32 : 0.16), eaves = ch + (west ? 0.2 : 0.09); b.sweep("paint", rowsX(small ? [rx0, (rx0 + rx1) / 2, rx1] : [rx0, rx1]), [[-eaves, cy - 0.045], ...roofLine(eaves, cy), [eaves, cy - 0.045]], { tint: west ? [0.3, 0.24, 0.22] : [0.3, 0.3, 0.32] });
  for (const x of [rx0 + 0.035, rx1 - 0.035, ...(small ? [(rx0 + rx1) / 2] : [])]) b.sweep("iron", rowsX([x - 0.02, x + 0.02]), [[-eaves, cy - 0.05], ...roofLine(eaves, cy + 0.014), [eaves, cy - 0.05]], {});
  // Floor, and the back of the boiler with its fittings.
  b.box("plank", [(cx0 + cx1) / 2 - (tank ? 0 : 0.2), p.deck + (west ? -0.2 : 0.02), 0], [cx1 - cx0 + (tank ? 0 : 0.4), 0.05, ch * 2 - 0.06], { tint: [0.5, 0.45, 0.4] });
  b.move(cx1 - 0.08, 0, 0, () => { const y = B.y - 0.12, w = B.r * 0.92; b.within(new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(-0.14, 0, 0), () => b.plate("soot", [[-w, p.deck], [w, p.deck], ...circle(w, 14, [0, y], 0, Math.PI)], 0.25, { tint: [1.6, 1.55, 1.5], bevel: 0.05 })); b.latheTo("iron", [-0.26, p.deck + 0.42, 0], [-9, p.deck + 0.42, 0], [[0.2, 0], [0.2, 0.03], [0, 0.05]], { sides: 18 }); for (const [z, h] of [[-0.24, 0.35], [0.02, 0.42], [0.26, 0.33]]) { b.latheTo("brass", [-0.27, y + h, z], [-9, y + h, z], [[0.085, 0], [0.085, 0.05], [0.07, 0.055]], { sides: 16 }); b.latheTo("enamel", [-0.27, y + h, z], [-9, y + h, z], [[0.07, 0.04], [0, 0.042]], { sides: 14 }); } b.rod("rod", [-0.3, y + 0.16, 0], [-0.34, y + 0.12, 0.42], 0.018); for (const z of [-0.34, 0.34]) b.rod("brass", [-0.3, y - 0.15, z], [-0.3, y + 0.15, z], 0.02); b.tube("copper", [[-0.27, y + 0.1, -0.12], [-0.4, y - 0.1, -0.2], [-0.35, p.deck + 0.1, -0.4]], 0.016, { bend: 0.1 }); });

  if (tank) {
    // Bunker behind the cab.
    const hh = 2.42; b.both(() => b.move(0, 0, ch, () => b.plate(jacket, rounded(p.rear + 0.08, p.deck, cx0 + 0.02, hh, 0.04, 2), 0.035, { tint: green }))); b.box(jacket, [p.rear + 0.09, (p.deck + hh) / 2, 0], [0.035, hh - p.deck, ch * 2], { tint: green }); b.both(() => { for (const y of [hh + 0.1, hh + 0.2]) b.rod("iron", [p.rear + 0.09, y, ch], [cx0, y, ch], 0.012, { sides: 6 }); b.rod("iron", [p.rear + 0.09, hh, ch], [p.rear + 0.09, hh + 0.21, ch], 0.014, { sides: 6 }); }); for (const y of [hh + 0.1, hh + 0.2]) b.rod("iron", [p.rear + 0.09, y, -ch], [p.rear + 0.09, y, ch], 0.012, { sides: 6 });
    heap(b, p.rear + 0.12, cx0, ch - 0.03, hh - 0.12, 0.38, seed);
    b.turn("y", Math.PI, [p.rear + 0.04, 0, 0], () => { for (const z of [-0.78, 0.78]) lamp(b, [0.03, p.deck + 0.06, z], 0.2, "paint", [0.08, 0.08, 0.09], options.light ? "red" : "lamp"); });
  }
  if (!west) { for (const z of [-0.78, 0.78]) lamp(b, [p.front - 0.18, p.deck, z], 0.22, "paint", [0.08, 0.08, 0.09]); lamp(b, [B.front + 0.03, B.y + B.r + 0.07, 0], 0.22, "paint", [0.08, 0.08, 0.09]); b.box("iron", [B.front - 0.04, B.y + B.r + 0.055, 0], [0.24, 0.03, 0.2], {}); }
  else {
    // Pilot: bars from the beam down to a low point ahead, with a deck and braces behind.
    const tip = p.front + 1.35, low = 0.1, bars = small ? 11 : 7;
    for (let i = 0; i < bars; i++) { const z = -1.18 + (2.36 * i) / (bars - 1), out = tip - Math.abs(z) * 0.95; b.beam("plank", [p.front + 0.08, 0.86, z * 0.94], [out, low + 0.05, z * 0.98], 0.075, 0.075, { tint: red, up: [0, 0, 1], bevel: 0.01 }); }
    b.both(() => { b.beam("plank", [tip + 0.02, low, 0], [tip - 1.12, low, 1.2], 0.09, 0.1, { tint: red }); b.beam("iron", [p.front - 0.1, 0.3, 0.55], [tip - 0.55, low, 0.4], 0.04, 0.04); b.rod("rod", [p.front - 0.05, p.deck - 0.35, 0.5], [B.front - 0.15, B.y - 0.15, B.r * 0.8], 0.022); });
    b.box("plank", [p.front - 0.38, 1.16, 0], [0.85, 0.05, 2.36], { tint: [0.9, 0.62, 0.42] }); b.beam("iron", [p.front + 0.05, 0.92, 0], [tip - 0.1, 0.55, 0], 0.09, 0.05); b.box("iron", [tip - 0.08, 0.55, 0], [0.09, 0.14, 0.13], { bevel: 0.02 });
    b.both(() => b.beam("iron", [p.front - 0.7, 1.12, 0.62], [p.front - 0.7, R + 0.2, 0.62], 0.05, 0.05));
  }

  // Cylinders with their chests, slide bars, and the bracket that the link hangs in.
  const cyl = p.cylinder, chestY = R + spec.valve.y, cocks: V3[] = [];
  b.both((side) => {
    const l = p.crank * 2 + 0.24, z = zm;
    b.latheTo("enamel", [cylX - l / 2, R, z], [99, R, z], [[cyl * 0.4, -0.1], [cyl * 0.45, -0.03], [cyl + 0.045, -0.02], [cyl + 0.055, 0], [cyl + 0.055, 0.04], [cyl + 0.03, 0.045], [cyl + 0.03, l - 0.045], [cyl + 0.055, l - 0.04], [cyl + 0.055, l], [cyl + 0.04, l + 0.02], [cyl * 0.55, l + 0.03], [cyl * 0.4, l + 0.06], [0, l + 0.07]], { sides: 30, tint: west ? s.colours.coach2 : green });
    if (small) for (const e of [0.024, l + 0.022]) b.rivets("iron", circle(cyl * 0.86, 12).map(([u, v]): V3 => [cylX - l / 2 + e, R + v, z + u]), 0.018, [e > 1 || e > l / 2 ? 1 : -1, 0, 0]);
    for (const e of [0.05, l - 0.05]) b.latheTo("brass", [cylX - l / 2 + e, R, z], [99, R, z], [[cyl + 0.033, -0.012], [cyl + 0.04, 0], [cyl + 0.033, 0.012]], { sides: 28 });
    if (west) { b.box("paint", [cylX, R + cyl + 0.18, z - 0.02], [l * 0.82, 0.24, 0.34], { tint: s.colours.coach2, bevel: 0.02 }); b.box("brass", [cylX, R + cyl + 0.31, z - 0.02], [l * 0.86, 0.03, 0.38], { bevel: 0.008 }); }
    else { b.latheTo("enamel", [cylX - l / 2 - 0.02, chestY, z + 0.06], [99, chestY, z + 0.06], [[0.05, -0.08], [0.06, -0.03], [0.13, -0.02], [0.14, 0], [0.14, l + 0.04], [0.12, l + 0.06], [0.06, l + 0.07], [0.05, l + 0.14], [0, l + 0.14]], { sides: 22, tint: green }); b.box("paint", [cylX, (R + cyl + chestY - 0.1) / 2, z + 0.02], [l * 0.8, chestY - R - cyl + 0.12, 0.24], { tint: green, bevel: 0.02 }); }
    b.box("iron", [cylX, R + 0.05, (z + zf) / 2 - 0.05], [l * 0.7, 0.34, z - zf], { bevel: 0.02 });
    const bar0 = X0 + p.reach - p.crank - 0.2, bar1 = cylX - l / 2; for (const y of [-0.13, 0.13]) b.box("rod", [(bar0 + bar1) / 2, R + y, z], [bar1 - bar0, 0.035, 0.07], { bevel: 0.006, tint: [0.85, 0.85, 0.87] });
    b.box("iron", [bar0 + 0.03, (R - 0.16 + p.deck) / 2, z - 0.06], [0.05, p.deck - R + 0.18, 0.22], { bevel: 0.01, tint: red });
    if (p.gear) { const lx = X0 + spec.link.x, ly = R + spec.link.y; b.box("paint", [lx, (ly + 0.28 + p.deck) / 2 - 0.05, zg - 0.13], [0.34, Math.max(0.12, Math.abs(p.deck - ly) + 0.1), 0.05], { tint: red, bevel: 0.01 }); for (const e of [-0.075, 0.075]) b.move(lx, ly, zg + e, () => b.latheTo("iron", [0, 0, -0.012], [0, 0, 9], [[0, 0], [0.055, 0], [0.055, 0.024], [0, 0.024]], { sides: 14 })); b.beam("iron", [lx, ly + 0.04, zg - 0.09], [lx, p.deck - 0.02, zg - 0.09], 0.05, 0.09); }
    for (const e of [-0.32, 0.32]) { b.rod("brass", [cylX + e * l, R - cyl - 0.02, z], [cylX + e * l, R - cyl - 0.1, z], 0.016); cocks.push([cylX + e * l, R - cyl - 0.14, side * z]); } b.rod("iron", [cylX - 0.32 * l, R - cyl - 0.06, z + 0.02], [cylX + 0.32 * l, R - cyl - 0.06, z + 0.02], 0.008, { sides: 5 });
  });

  // Everything that moves outside the wheels, a node each.
  let triangles = 0;
  const movers = new THREE.Group(); movers.name = "gear";
  const sidesOf = [1, -1].map((side) => {
    const phase = side > 0 ? 0 : Math.PI / 2, name = side > 0 ? "right" : "left", group = new THREE.Group(); group.name = `gear-${name}`;
    const make = (key: string, z: number, draw: (c: Batch) => void) => { const c = stock.batch(`${key}/${name}`); c.within(new THREE.Matrix4().makeScale(1, 1, side), () => draw(c)); const n = node(c, finish, `${key}-${name}`); n.position.z = side * z; group.add(n); triangles += c.triangles; return n; };
    const coupling = make("coupling-rod", zc, (c) => { const xs = [...p.axles].sort((a, d) => a - d); for (let i = 0; i + 1 < xs.length; i++) c.move(xs[i] - X0, 0, 0, () => rodPlate(c, xs[i + 1] - xs[i], 0.095, 0.095, 0.105, 0.05, { fluted: true })); });
    const main = make("main-rod", zm, (c) => rodPlate(c, p.reach, 0.115, 0.075, 0.135, 0.055, { fluted: true }));
    const cross = make("crosshead", zm, (c) => {
      c.plate("rod", rounded(-0.13, -0.11, 0.11, 0.11, 0.03), 0.1, { bevel: 0.012 }); for (const y of [-0.122, 0.122]) c.box("brass", [-0.01, y * 0.92, 0], [0.26, 0.02, 0.1], { bevel: 0.004 }); c.nut("rod", [0, 0, 0.05], [0, 0, 1], 0.04, 0.03);
      c.rod("rod", [0.1, 0, 0], [0.1 + p.crank * 2 + 0.38, 0, 0], 0.034, { sides: 14, tint: [1.15, 1.15, 1.17] });
      if (p.gear) c.beam("rod", [spec.arm.x, -0.05, 0.03], [spec.arm.x, spec.arm.y - 0.04, 0.075], 0.05, 0.03, { up: [1, 0, 0] });
    });
    if (!p.gear) return { side, phase, coupling, main, cross };
    const eccentric = make("eccentric-rod", zg, (c) => rodPlate(c, gear.eccentricRod, 0.055, 0.045, 0.062, 0.03, { fluted: true }));
    const link = make("link", zg, (c) => {
      // Two cheeks cut to the arc on which the block slides.
      const L = gear.radiusRod, f = { x: spec.valve.x - spec.link.x, y: 0 }, half = spec.half + 0.045, arc = (d: number, e: number) => Array.from({ length: 9 }, (_, i): P2 => { const t = Math.PI + ((e * (1 - (i / 8) * 2)) / L); return [f.x + (L + d) * Math.cos(t), (L + d) * Math.sin(t)]; });
      for (const e of [-0.024, 0.024]) c.move(0, 0, e, () => { c.plate("rod", [...arc(0.052, half), ...arc(0.018, half).reverse()], 0.014, { bevel: 0.003 }); c.plate("rod", [...arc(-0.018, half), ...arc(-0.052, half).reverse()], 0.014, { bevel: 0.003 }); });
      for (const e of [-1, 1]) c.box("rod", [f.x + L * Math.cos(Math.PI + (e * half) / L), L * Math.sin(Math.PI + (e * half) / L), 0], [0.11, 0.03, 0.062], { bevel: 0.006 });
      c.beam("rod", [-0.02, -half, 0], [spec.foot.x, spec.foot.y, 0], 0.045, 0.05, { up: [1, 0, 0] }); c.latheTo("brass", [spec.foot.x, spec.foot.y, -0.03], [spec.foot.x, spec.foot.y, 9], [[0, 0], [0.034, 0], [0.034, 0.06], [0, 0.062]], { sides: 12 });
    });
    const radius = make("radius-rod", zg, (c) => { rodPlate(c, gear.radiusRod, 0.036, 0.034, 0.05, 0.022, { fluted: false }); c.box("brass", [0, 0, 0], [0.034, 0.075, 0.046], { bevel: 0.004 }); c.beam("rod", [-0.18, 0, 0], [0, 0, 0], 0.02, 0.045); });
    const lever = make("combination-lever", zg - 0.03, (c) => { const l = spec.above + spec.below; c.plate("rod", [[-0.022, -0.03], [0.022, -0.03], [0.034, spec.below], [0.026, l + 0.03], [-0.026, l + 0.03], [-0.034, spec.below]], 0.03, { bevel: 0.006 }); for (const y of [0, spec.below, l]) c.latheTo("brass", [0, y, -0.026], [0, y, 9], [[0, 0], [0.026, 0], [0.026, 0.055], [0, 0.057]], { sides: 10 }); });
    const union = make("union-link", zg - 0.03, (c) => rodPlate(c, spec.union, 0.03, 0.03, 0.036, 0.024, {}));
    const spindle = make("valve-spindle", zm + 0.06, (c) => { c.rod("rod", [0, 0, 0], [cylX - X0 - spec.valve.x - p.crank + 0.05, 0, 0], 0.02, { sides: 10, tint: [1.15, 1.15, 1.17] }); c.box("rod", [0, 0, 0], [0.09, 0.075, 0.05], { bevel: 0.01 }); });
    return { side, phase, coupling, main, cross, eccentric, link, radius, lever, union, spindle };
  });
  movers.position.set(X0, R, 0);
  for (const s2 of sidesOf) movers.add(s2.main.parent!);
  stock.extra.push(movers);
  let notch = 1, rolled = 0;
  const angleOf = (a: { x: number; y: number }, c: { x: number; y: number }) => Math.atan2(c.y - a.y, c.x - a.x);
  const sample = (metres: number) => {
    rolled = metres;
    for (const q of sidesOf) {
      const g = gear.pose(q.phase - metres / R, notch), at = (n: THREE.Object3D, u: { x: number; y: number }, turn = 0) => { n.position.x = u.x; n.position.y = u.y; n.rotation.z = turn; };
      at(q.coupling, g.crank); at(q.main, g.crank, angleOf(g.crank, g.crosshead)); at(q.cross, g.crosshead);
      if (q.eccentric) { at(q.eccentric, g.eccentric, angleOf(g.eccentric, g.foot)); at(q.link!, spec.link, g.lean); at(q.radius!, g.die, angleOf(g.die, g.radius)); at(q.lever!, g.union, angleOf(g.union, g.radius) - Math.PI / 2); at(q.union!, g.arm, angleOf(g.arm, g.union)); at(q.spindle!, g.valve); }
    }
  };
  stock.moved.push(sample);
  const back = west ? p.rear - 0.05 : p.rear, frontFace = p.front + (west ? 1.45 : reach + 0.04), rearFace = tank ? p.rear - reach - 0.04 : back - 0.12;
  const made = stock.done(frontFace - rearFace, p.tonnes, [0, 0], (frontFace + rearFace) / 2);
  made.triangles += triangles;
  const engine = made as Engine;
  engine.gear = gear; engine.beat = (Math.PI * R) / 2; engine.chimney = [chimneyX, top + mouth, 0]; engine.cocks = cocks;
  engine.notch = (v) => { notch = Math.max(-1, Math.min(1, v)); sample(rolled); };
  engine.roll(0);
  if (p.tender) engine.tender = tender(s, finish, p, options);
  return engine;
}
function spring(b: Batch, x: number, y: number, z: number) { for (let i = 0; i < 5; i++) b.box("iron", [x, y - i * 0.018, z], [0.86 - i * 0.14, 0.014, 0.08], { bevel: 0.002 }); b.box("iron", [x, y - 0.04, z], [0.09, 0.13, 0.1], { bevel: 0.008 }); }

function tender(s: Style, finish: Finish, p: Plan, options: { detail?: number; seed?: number }): Vehicle {
  const { detail = 2, seed = 1 } = options, stock = new Stock(s, finish, "tender", detail, seed), b = stock.body, west = s.id === "frontier", small = detail > 1, long = west ? 5.4 : 6.1, hb = long / 2, half = p.half - 0.06, floor = west ? 1.12 : 1.34, high = west ? 2.42 : 2.72, green = west ? ([0.3, 0.37, 0.46] as Tint) : s.colours.engine, gold = s.colours.lining, red = s.colours.frame, reach = 0.48;
  if (west) for (const e of [1, -1]) bogie(stock, e * 1.45, 1.4, 0.38, "bar", red);
  else {
    const t = stock.truck({ at: 0, axles: [1.95, 0, -1.95], radius: 0.6 }), z = s.limits.gauge / 2 + 0.2; for (const a of t.axles) wheelset(a.batch, s, { radius: 0.6, spokes: 12, tint: green });
    b.both(() => { b.move(0, 0, z, () => b.plate("paint", [[-hb + 0.05, floor - 0.04], [-hb + 0.05, 0.9], [-2.4, 0.5], [-1.5, 0.5], [-1.25, 0.88], [-0.7, 0.88], [-0.45, 0.5], [0.45, 0.5], [0.7, 0.88], [1.25, 0.88], [1.5, 0.5], [2.4, 0.5], [hb - 0.05, 0.9], [hb - 0.05, floor - 0.04]], 0.035, { tint: red })); for (const x of [1.95, 0, -1.95]) { b.box("iron", [x, 0.6, z + 0.06], [0.24, 0.26, 0.14], { bevel: 0.02 }); b.box("iron", [x, 0.6, z + 0.14], [0.15, 0.16, 0.03], { bevel: 0.012, tint: [1.2, 1.2, 1.2] }); spring(b, x, 1.02, z + 0.08); b.rod("iron", [x, 0.72, z + 0.08], [x, 0.94, z + 0.08], 0.025); } });
  }
  b.box("iron", [0, floor - 0.05, 0], [long, 0.1, half * 2 + 0.06], { bevel: 0.012 });
  b.both(() => {
    b.move(0, 0, half - 0.02, () => b.plate("enamel", rounded(-hb + 0.1, floor, hb - 0.1, high, 0.05, 3), 0.035, { tint: green }));
    for (const [x0, y0, x1, y1] of [[-hb + 0.24, floor + 0.14, hb - 0.24, high - 0.14]]) for (const [cx, cy, a, c] of [[(x0 + x1) / 2, y0, x1 - x0, 0.022], [(x0 + x1) / 2, y1, x1 - x0, 0.022], [x0, (y0 + y1) / 2, 0.022, y1 - y0], [x1, (y0 + y1) / 2, 0.022, y1 - y0]]) b.box("paint", [cx, cy, half], [a, c, 0.004], { bevel: 0, tint: gold });
    // Flared top, or coal rails.
    if (west) b.sweep("enamel", rowsX([-hb + 0.1, hb - 0.1]), [[half - 0.04, high], [half + 0.1, high + 0.16], [half + 0.12, high + 0.15], [half - 0.01, high - 0.02]], { tint: green }); else for (const y of [0.11, 0.22, 0.33]) b.rod("iron", [-hb + 0.3, high + y, half - 0.02], [hb - 0.2, high + y, half - 0.02], 0.014, { sides: 6 });
    if (!west) for (let i = 0; i < 6; i++) b.rod("iron", [-hb + 0.3 + (i * (long - 0.5)) / 5, high, half - 0.02], [-hb + 0.3 + (i * (long - 0.5)) / 5, high + 0.34, half - 0.02], 0.014, { sides: 6 });
    if (small) for (const y of [floor + 0.05, high - 0.05]) b.rivets("enamel", Array.from({ length: 46 }, (_, i) => [-hb + 0.18 + ((long - 0.36) * i) / 45, y, half - 0.003] as V3), 0.01, [0, 0, 1], green);
    b.rod("brass", [hb - 0.06, floor + 0.05, half], [hb - 0.06, high - 0.1, half], 0.015); for (const [y, o] of [[floor - 0.36, 0], [floor - 0.7, 0.05]]) b.box("plank", [hb - 0.35, y, half - 0.04 + o], [0.42, 0.035, 0.22], { bevel: 0.006, tint: [0.55, 0.48, 0.42] }); for (const e of [-0.21, 0.21]) b.box("iron", [hb - 0.35 + e, floor - 0.4, half - 0.1], [0.02, 0.7, 0.1], { bevel: 0.004 });
  });
  b.box("enamel", [-hb + 0.1, (floor + high) / 2, 0], [0.04, high - floor, half * 2 - 0.04], { tint: green }); b.box("enamel", [hb - 0.2, (floor + high) / 2 - 0.15, 0], [0.04, high - floor - 0.3, half * 2 - 0.06], { tint: green });
  b.box("iron", [-hb + 0.95, high - 0.06, 0], [1.7, 0.04, half * 2 - 0.05], {}); b.move(-hb + 0.7, high - 0.04, 0, () => b.lathe("iron", [[0.26, 0], [0.26, 0.14], [0.28, 0.15], [0.28, 0.18], [0.06, 0.21], [0, 0.21]], { sides: 22 })); b.box("enamel", [-hb + 1.8, high + 0.06, 0], [0.04, 0.42, half * 2 - 0.06], { tint: green });
  if (west) { const r = b.random; for (let i = 0; i < (small ? 74 : 60); i++) { const row = Math.floor(i / 12), z = -half + 0.16 + ((i % 12) * (half * 2 - 0.32)) / 11, y = high - 0.42 + row * 0.13 + 0.05 * r(), x = 0.55 + (r() - 0.5) * 0.35; b.beam("timber", [x - 0.85, y, z], [x + 0.85, y + (r() - 0.5) * 0.09, z + (r() - 0.5) * 0.12], 0.13 + 0.04 * r(), 0.12 + 0.04 * r(), { rough: small ? 0.012 : 0, tint: [1.15 + 0.3 * r(), 1, 0.8], caps: "plank" }); } }
  else heap(b, -hb + 1.85, hb - 0.24, half - 0.05, high - 0.16, 0.5, seed + 3);
  b.box("paint", [-hb, 1.02, 0], [0.09, 0.4, half * 2 + 0.06], { tint: red, bevel: 0.015 });
  b.turn("y", Math.PI, [-hb - 0.04, 0, 0], () => { coupler(b, s, west ? 0.86 : 1.04, reach, [0.35, 0.35, 0.35]); if (!west) for (const z of [-0.8, 0.8]) lamp(b, [-0.02, floor + 0.02, z], 0.2, "paint", [0.08, 0.08, 0.09]); });
  return stock.done(long + reach + 0.05, 28, west ? [0, 1] : [0, 0], -reach / 2);
}

/** A four-axled electric engine with a pantograph that reaches the wire. */
export function electricEngine(s: Style, finish: Finish, options: { detail?: number; seed?: number; light?: boolean } = {}): Engine {
  const { detail = 2, seed = 1 } = options, stock = new Stock(s, finish, "engine", detail, seed), b = stock.body, small = detail > 1, long = 17.6, hb = long / 2, half = 1.46, floor = 1.12, eave = 3.32, roof = 3.86, main = s.colours.engine, light = s.colours.lining, dark: Tint = [0.2, 0.21, 0.23], reach = 0.6, base = 2.75;
  for (const e of [1, -1]) { const t = bogie(stock, e * 4.35, base, 0.6, "cast", [0.42, 0.44, 0.47]); t.batch.both(() => { for (const x of [-base / 2, base / 2]) t.batch.latheTo("rod", [x, 0.6, s.limits.gauge / 2 + 0.3], [x, 0.6, 9], [[0.12, 0], [0.12, 0.03], [0.09, 0.045], [0, 0.05]], { sides: 18, tint: [0.7, 0.7, 0.72] }); t.batch.rod("iron", [-0.5, 1, s.limits.gauge / 2 + 0.36], [0.7, 0.72, s.limits.gauge / 2 + 0.36], 0.05, { sides: 12, tint: [1.6, 1.5, 0.6] }); }); }
  // The body is one long section that narrows and leans back towards each nose.
  const nose = [[-1, 1.45], [-0.97, 1.0], [-0.93, 0.62], [-0.885, 0.3], [-0.83, 0.09], [-0.76, 0]] as const, xs = [...nose.map(([u]) => u * hb), ...(small ? [-4, 0, 4] : [0]), ...[...nose].reverse().map(([u]) => -u * hb)], lean = (x: number) => { const u = Math.abs(x) / hb; for (let i = 0; i + 1 < nose.length; i++) { const [a, d] = [nose[i], nose[i + 1]]; if (u <= -a[0] + 1e-9 && u >= -d[0] - 1e-9) return a[1] + ((d[1] - a[1]) * (-a[0] - u)) / (-a[0] + d[0]); } return 0; };
  const section = (i: number): P2[] => { const k = lean(xs[i]), w = half - k * 0.17, cut = roof - k * 1.28, right: P2[] = [[w - 0.1, floor - 0.22], [w - 0.01, floor - 0.08], [w, floor + 0.2], [w, Math.min(1.9, cut - 0.35)], [w - 0.012, Math.min(eave - 0.32, cut - 0.22)], [w - 0.06, Math.min(eave, cut - 0.12)], [w - 0.24, Math.min(eave + 0.27, cut - 0.05)], [w - 0.62, Math.min(eave + 0.46, cut - 0.02)], [w * 0.28, cut]]; return [...right.map(([z, y]): P2 => [-z, y]), ...right.reverse()]; };
  b.sweep("enamel", rowsX(xs), section, { smooth: true, tint: (_, k) => { const j = Math.min(k, 17 - k); return j <= 1 ? times(dark, 1.6) : j >= 6 ? [0.5, 0.51, 0.53] : main; } });
  b.both(() => {
    // Side: a pale band, louvres, windows and doors to the cabs.
    b.box("enamel", [0, floor + 0.36, half + 0.004], [long * 0.76, 0.15, 0.012], { bevel: 0.003, tint: light });
    for (let i = 0; i < 7; i++) { const x = -4.05 + i * 1.35; if (i % 3 === 1) { b.box("soot", [x, 2.72, half - 0.004], [1.0, 0.62, 0.02], { bevel: 0.004, tint: [2, 2, 2] }); b.box("glass", [x, 2.72, half + 0.004], [0.9, 0.52, 0.02], { bevel: 0.004 }); } else { b.box("soot", [x, 2.72, half - 0.006], [1.05, 0.66, 0.02], { bevel: 0.004, tint: [1.4, 1.4, 1.4] }); const slats = small ? 9 : 4; for (let k = 0; k < slats; k++) b.box("rod", [x, 2.7175 + ((k + 0.5) / slats - 0.5) * 0.63, half + 0.012], [1.0, 0.405 / slats, 0.03], { bevel: 0.004, tint: [0.62, 0.64, 0.66] }); } }
    for (const e of [-1, 1]) { const x = e * hb * 0.735; b.box("enamel", [x, 2.1, half + 0.004], [0.66, 1.72, 0.016], { bevel: 0.01, tint: times(main, 0.92) }); b.box("glass", [x, 2.62, half + 0.012], [0.42, 0.58, 0.014], { bevel: 0.006 }); for (const d of [-0.44, 0.44]) b.rod("rod", [x + d, 1.3, half + 0.055], [x + d, 2.5, half + 0.055], 0.016); for (const y of [0.92, 0.62]) b.box("iron", [x, y, half - 0.03], [0.5, 0.03, 0.16], { bevel: 0.006 }); }
    for (const [x, w] of [[-1.2, 2.3], [1.4, 2.4]]) b.box("paint", [x, 0.72, half - 0.3], [w, 0.55, 0.45], { tint: dark, bevel: 0.04 });
  });
  for (const e of [-1, 1]) b.turn("y", e > 0 ? 0 : Math.PI, [0, 0, 0], () => {
    // Windscreen on the slope of the nose, with wipers, lamps above and below, and the beam with its buffers.
    const at = (y: number, z: number, out = 0.012): V3 => { let lo = 0.76 * hb, hi = hb; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (roof - lean(m) * 1.28 - 0.05 > y) lo = m; else hi = m; } return [lo + out, y + out * 0.7, z]; };
    for (const k of [-1, 1]) { const q = [at(2.52, k * 0.06), at(2.52, k * 1.08), at(3.3, k * 1.02), at(3.3, k * 0.06)]; if (k > 0) q.reverse(); b.face("glass", q); b.beam("soot", at(2.5, k * 0.2, 0.03), at(3.05, k * 0.55, 0.035), 0.02, 0.02); }
    for (const z of [-0.92, 0.92]) { b.latheTo("rod", [hb - 0.11, 1.62, z], [99, 1.68, z], [[0.15, 0], [0.155, 0.1], [0.13, 0.115]], { sides: 20 }); b.latheTo("lamp", [hb - 0.11, 1.62, z], [99, 1.68, z], [[0.13, 0.09], [0, 0.105]], { sides: 18, tint: e > 0 || options.light ? trimLight : [0.3, 0.3, 0.3] }); b.latheTo("red", [hb - 0.1, 1.62, z * 0.72], [99, 1.68, z * 0.72], [[0.07, 0.085], [0, 0.095]], { sides: 14, tint: e > 0 ? [0.25, 0.25, 0.25] : [1, 1, 1] }); }
    b.latheTo("lamp", at(3.5, 0, -0.03), at(3.5, 0, 9), [[0.12, 0], [0.12, 0.05], [0, 0.06]], { sides: 18 });
    b.box("paint", [hb - 0.12, 1.04, 0], [0.3, 0.44, 2.6], { tint: dark, bevel: 0.03 }); b.move(hb + 0.02, 0, 0, () => coupler(b, s, 1.04, reach, dark)); b.beam("paint", [hb - 0.14, 0.42, -1.2], [hb - 0.14, 0.42, 1.2], 0.1, 0.5, { tint: dark, up: [0, 1, 0] });
    for (const z of [-1.18, 1.18]) b.rod("rod", [hb - 0.02, 1.35, z], [hb - 0.02, 1.95, z], 0.015);
  });
  // Roof gear: insulators, bars, resistors, and two pantographs of which one is up.
  for (const x of [-1.7, 0.1, 1.9]) b.box("paint", [x, roof + 0.03, 0], [1.5, 0.3, 1.25], { tint: [0.52, 0.54, 0.56], bevel: 0.05 });
  const pot = (x: number, z: number) => b.move(x, roof - 0.02, z, () => b.lathe("enamel", [[0.05, 0], ...Array.from({ length: 5 }, (_, k): P2[] => [[0.05, 0.03 + k * 0.05], [0.085, 0.045 + k * 0.05], [0.05, 0.065 + k * 0.05]]).flat(), [0.035, 0.3], [0, 0.3]], { sides: 14, tint: [0.5, 0.24, 0.16] }));
  for (const x of [-4.9, -3.3, 3.3, 4.9]) for (const z of [-0.62, 0.62]) pot(x, z);
  for (const x of [-2.6, 0, 2.6]) pot(x, 0.85); b.tube("copper", [[-3.3, roof + 0.3, 0.85], [3.3, roof + 0.3, 0.85]], 0.02);
  for (const e of [-1, 1]) {
    const x = e * 4.1, up = e < 0, foot = roof + 0.3, top = up ? 5.48 : roof + 0.5, elbow: V3 = up ? [x + 1.05, foot + (top - foot) * 0.46, 0] : [x + 1.1, foot + 0.12, 0], head: V3 = [x - (up ? 0.1 : 0.5), top - 0.06, 0], t: Tint = [0.75, 0.2, 0.16];
    for (const z of [-0.62, 0.62]) b.rod("paint", [x - 0.8, foot, z], [x + 0.8, foot, z], 0.03, { tint: t }); for (const d of [-0.8, 0.5]) b.rod("paint", [x + d, foot, -0.62], [x + d, foot, 0.62], 0.03, { tint: t });
    b.beam("paint", [x - 0.8, foot + 0.03, 0], elbow, 0.1, 0.06, { tint: t }); b.rod("paint", [x - 0.45, foot, 0.12], [elbow[0] - 0.08, elbow[1] - 0.08, 0.1], 0.016, { tint: t }); for (const z of [-0.32, 0.32]) b.rod("paint", [elbow[0], elbow[1], z * 0.15], [head[0], head[1], z], 0.02, { tint: t });
    for (const d of [-0.16, 0.16]) b.tube("soot", [[head[0] + d, head[1] - 0.16, -0.86], [head[0] + d, head[1] + 0.02, -0.6], [head[0] + d, head[1] + 0.04, 0], [head[0] + d, head[1] + 0.02, 0.6], [head[0] + d, head[1] - 0.16, 0.86]], 0.022, { bend: 0.12 }); b.rod("paint", [head[0], head[1] - 0.02, -0.36], [head[0], head[1] - 0.02, 0.36], 0.018, { tint: t });
  }
  const made = stock.done(long + 0.04 + reach * 2, 84, [0, 1]) as Engine;
  made.beat = 0; made.notch = () => {};
  return made;
}
const trimLight: Tint = [1, 1, 1];
export const engineOf = (s: Style, finish: Finish, options: { detail?: number; seed?: number; light?: boolean } = {}): Engine => (s.id === "electric" ? electricEngine : steamEngine)(s, finish, options);
