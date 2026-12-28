// Stunt track: the same kind of way as a railway, but it may stand on its head. Pieces say how the track bends upwards,
// how it bends sideways and how it rolls. A rider then runs over it by energy alone, and is held on only by the force that
// the track presses with. Where that force would have to pull, the rider comes off and flies.
import * as THREE from "three";
import { Batch, circle, type Finish, type P2, times, V, type V3 } from "./mesh.ts";
import { GRAVITY } from "./line.ts";
import { type Frame, frameOf, Row, type Way } from "./way.ts";
import type { Style } from "./styles.ts";
import { Stock, type Vehicle, wheelset } from "./stock.ts";

/** Bends at a share of the piece, for each metre: `up` lifts the nose, `side` turns to the right, `roll` leans to the right, all as the rider feels them. */
export type Piece = { name: string; length: number; up?(u: number): number; side?(u: number): number; roll?(u: number): number };
const bump = (u: number) => (1 - Math.cos(u * Math.PI * 2)), ramp = (u: number, ease: number) => Math.min(1, u / ease, (1 - u) / ease);
/** Solve a small set of linear equations. */
function solve(rows: number[][], right: number[]): number[] {
  const m = rows.map((r, i) => [...r, right[i]]), n = m.length;
  for (let i = 0; i < n; i++) { let k = i; for (let j = i; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[k][i])) k = j; [m[i], m[k]] = [m[k], m[i]]; for (let j = 0; j < n; j++) if (j !== i) { const f = m[j][i] / m[i][i]; for (let q = i; q <= n; q++) m[j][q] -= f * m[i][q]; } }
  return m.map((r, i) => r[n] / r[i]);
}
/** Add a small share of each turn to a piece, so that it leaves as straight and as upright as it came, and `aside` metres to the right if that is given. */
function settled(piece: Piece, aside?: number): Piece {
  const { length, up: up0 = () => 0, side: side0 = () => 0, roll: roll0 = () => 0 } = piece;
  // Three shapes for each axis, all of them still at both ends. The smallest mix of them that does the work is taken.
  const shapes = [bump, (u: number) => bump(u * 2), (u: number) => Math.sin(u * Math.PI * 2) * bump(u)], fix = new Array<number>(9).fill(0), add = (axis: number, u: number) => shapes.reduce((n, f, i) => n + fix[axis * 3 + i] * f(u), 0) / length;
  const up = (u: number) => up0(u) + add(0, u), side = (u: number) => side0(u) + add(1, u), roll = (u: number) => roll0(u) + add(2, u);
  // The turn that is left over at the end, about the car's own axes, and how far it is from the place that was asked for.
  const askew = () => {
    const q = new THREE.Quaternion(), n = 600, d = length / n, on = V(0, 0, 0); let z = 0;
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, w = V(roll(u), -side(u), up(u)).multiplyScalar(d), a = w.length(); q.multiply(new THREE.Quaternion().setFromAxisAngle(w.divideScalar(a || 1), a)); z += on.set(d, 0, 0).applyQuaternion(q).z; }
    const s = q.w < 0 ? -2 : 2; return [s * q.x, s * q.y, s * q.z, ...(aside === undefined ? [] : [(z - aside) / length])];
  };
  for (let i = 0; i < 12; i++) {
    const e = 1e-4, now = askew(), m = now.length;
    if (Math.hypot(...now) < 1e-7) break;
    const c = fix.map((_, k) => { fix[k] += e; const d = askew().map((x, j) => (x - now[j]) / e); fix[k] -= e; return d; });
    const step = solve(Array.from({ length: m }, (_, a) => Array.from({ length: m }, (_, b) => c.reduce((n, d) => n + d[a] * d[b], 0))), now);
    c.forEach((d, k) => { fix[k] -= d.reduce((n, x, j) => n + x * step[j], 0); });
  }
  return { ...piece, up, side, roll };
}
/** The pieces from which a course is put together. Angles are in radians. */
export const pieces = {
  straight: (length: number): Piece => ({ name: "straight", length }),
  /** Bends the nose up or down by an angle, softly at both ends. */
  bend: (angle: number, length: number): Piece => ({ name: "bend", length, up: (u) => (angle / length) * bump(u) }),
  /** A turn at a steady lean. It rolls in, runs round and rolls out. */
  turn: (angle: number, radius: number, lean: number): Piece[] => {
    const ease = Math.max(4, Math.abs(lean) * 6), s = Math.sign(angle), l = Math.abs(angle) * radius - ease;
    // Over the first and the last stretch the turn grows with the lean.
    const at = (k: number, on: (u: number) => number): Piece => { const c = (u: number) => Math.cos(lean * on(u)), n = (u: number) => Math.sin(lean * on(u)); return { name: "banking", length: ease, side: (u) => (s / radius) * on(u) * c(u), up: (u) => (1 / radius) * on(u) * n(u), roll: (u) => (s * lean * k * bump(u)) / ease }; };
    const smooth = (u: number) => u - Math.sin(u * Math.PI * 2) / (Math.PI * 2);
    return [at(1, smooth), { name: "turn", length: l, side: () => (s / radius) * Math.cos(lean), up: () => (1 / radius) * Math.sin(lean) }, at(-1, (u) => 1 - smooth(u))];
  },
  /** A loop whose bend grows towards its top, so that it is tall and narrow and presses the rider evenly. `sharp` is 1 for a circle. */
  loop: (height: number, sharp = 2.1, aside = 0): Piece => {
    // The bend is found once for a loop of length 1 and then scaled to the height.
    const shape = (u: number) => { const k = (x: number) => 1 + (sharp - 1) * Math.sin(Math.PI * x) ** 2; return k(u); }, n = 2000; let sum = 0; for (let i = 0; i < n; i++) sum += shape((i + 0.5) / n) / n;
    let a = 0, y = 0, top = 0; for (let i = 0; i < n; i++) { a += (shape((i + 0.5) / n) / sum / n) * Math.PI * 2; y += Math.sin(a) / n; top = Math.max(top, y); }
    const length = height / top, bend = (u: number) => ((shape(u) / sum) * Math.PI * 2) / length;
    return aside ? settled({ name: "loop", length, up: bend }, aside) : { name: "loop", length, up: bend };
  },
  /** A full roll about the direction of travel. */
  corkscrew: (length: number, hand: 1 | -1 = 1): Piece => settled({ name: "corkscrew", length, roll: (u) => (hand * Math.PI * 2 * bump(u)) / length, up: (u) => 0.055 * ramp(u, 0.25) }),
};
export type Course = Way & { marks: { name: string; from: number; to: number }[]; length: number };
/** Lay pieces one after the other. With `close` the end is led back to the beginning on a curve that joins both without a kink. */
export function course(list: (Piece | Piece[])[], start: { p: THREE.Vector3; ahead: THREE.Vector3 }, options: { close?: boolean; step?: number } = {}): Course {
  const all = list.flat(), h = options.step ?? 0.1, frames: Frame[] = [], marks: Course["marks"] = [], first = frameOf(start.p, start.ahead, V(0, 1, 0));
  let f = first, s = 0;
  frames.push(f);
  const turned = (g: Frame, up: number, side: number, roll: number, d: number): Frame => {
    // Three small turns about the rider's own axes, taken together as one.
    const w = g.right.clone().multiplyScalar(up * d).addScaledVector(g.up, -side * d).addScaledVector(g.ahead, roll * d), a = w.length();
    if (a < 1e-12) return { p: g.p.clone().addScaledVector(g.ahead, d), ahead: g.ahead, up: g.up, right: g.right };
    const axis = w.divideScalar(a), q = new THREE.Quaternion().setFromAxisAngle(axis, a), half = new THREE.Quaternion().setFromAxisAngle(axis, a / 2), ahead = g.ahead.clone().applyQuaternion(q), chord = g.ahead.clone().applyQuaternion(half);
    return frameOf(g.p.clone().addScaledVector(chord, d * (a > 1e-6 ? Math.sin(a / 2) / (a / 2) : 1)), ahead, g.up.clone().applyQuaternion(q));
  };
  for (const piece of all) {
    const n = Math.max(1, Math.round(piece.length / h)), d = piece.length / n, from = s;
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; f = turned(f, piece.up?.(u) ?? 0, piece.side?.(u) ?? 0, piece.roll?.(u) ?? 0, d); s += d; frames.push(f); }
    marks.push({ name: piece.name, from, to: s });
  }
  if (options.close) {
    // A curve of the fifth degree meets both ends in place, direction and bend. The lean fades from one end to the other.
    const a = f, c = first, gap = a.p.distanceTo(c.p), reach = gap * 1.15, at = (t: number) => { const t2 = t * t, t3 = t2 * t, t4 = t3 * t, t5 = t4 * t, h0 = 1 - 10 * t3 + 15 * t4 - 6 * t5, h1 = t - 6 * t3 + 8 * t4 - 3 * t5, h3 = 10 * t3 - 15 * t4 + 6 * t5, h4 = -4 * t3 + 7 * t4 - 3 * t5; return a.p.clone().multiplyScalar(h0).addScaledVector(a.ahead, reach * h1).addScaledVector(c.p, h3).addScaledVector(c.ahead, reach * h4); };
    const fine = 4000, run = [0], points = Array.from({ length: fine + 1 }, (_, i) => at(i / fine));
    for (let i = 1; i <= fine; i++) run.push(run[i - 1] + points[i].distanceTo(points[i - 1]));
    const long = run[fine], n = Math.max(8, Math.round(long / h));
    for (let i = 1, k = 0; i < n; i++) { const want = (long * i) / n; while (run[k + 1] < want) k++; const t = (k + (want - run[k]) / (run[k + 1] - run[k])) / fine, e = 1e-4, w = t * t * (3 - 2 * t); frames.push(frameOf(at(t), at(t + e).sub(at(t - e)), a.up.clone().lerp(c.up, w))); }
    marks.push({ name: "closing curve", from: s, to: s + long }); s += long;
  }
  // Frames stand at nearly even distances. Read them back at exactly even ones.
  const run = [0]; for (let i = 1; i < frames.length; i++) run.push(run[i - 1] + frames[i].p.distanceTo(frames[i - 1].p));
  const whole = run.at(-1)! + (options.close ? frames.at(-1)!.p.distanceTo(first.p) : 0), count = Math.round(whole / 0.1), step = whole / count, spots = options.close ? [...frames, first] : frames, places = options.close ? [...run, whole] : run;
  let k = 0;
  const way = new Row(count + (options.close ? 0 : 1), step, (x) => { while (k < places.length - 2 && places[k + 1] < x) k++; const t = Math.min(1, (x - places[k]) / (places[k + 1] - places[k])), [a, c] = [spots[k], spots[k + 1]]; return frameOf(a.p.clone().lerp(c.p, t), a.ahead.clone().lerp(c.ahead, t), a.up.clone().lerp(c.up, t)); }, options.close);
  return { length: way.length, closed: way.closed, at: (x) => way.at(x), marks: marks.map((m) => ({ ...m, from: (m.from / s) * whole, to: (m.to / s) * whole })) };
}

/** What the track does to a rider at a place and a speed, in units of the rider's own weight. `press` is above zero while the track pushes. */
export function load(way: Way, s: number, speed: number): { press: number; side: number } {
  const e = 0.25, a = way.at(s - e).ahead, c = way.at(s + e).ahead, f = way.at(s), pull = c.sub(a).multiplyScalar(speed ** 2 / (2 * e)).add(V(0, GRAVITY, 0));
  return { press: pull.dot(f.up) / GRAVITY, side: pull.dot(f.right) / GRAVITY };
}
export type RideMoment = { s: number; speed: number; press: number; side: number; /** Off the track, and where. */ flying?: { p: THREE.Vector3; ahead: THREE.Vector3; up: THREE.Vector3; landed: boolean } };
export type RideOptions = { start: number; speed: number; seconds: number; /** Rolling and air resistance, as a share of the weight and for each metre. */ rolling?: number; air?: number; /** A chain or a motor holds this speed between two places. */ drive?: { from: number; to: number; speed: number }[]; /** Wheels under the rail as well, so that the rider cannot come off. */ held?: boolean; floor?: number };
/** Let a rider go. The run is worked out once and read back at any time. */
export function ride(way: Way, o: RideOptions) {
  const step = 1 / 240, keep = 4, { rolling = 0.012, air = 0.0011, drive = [], floor = 0 } = o, out: RideMoment[] = [];
  let s = o.start, v = o.speed, flying: RideMoment["flying"], fall = V(0, 0, 0), left: number | undefined;
  for (let i = 0; i <= Math.ceil(o.seconds / step); i++) {
    const f = way.at(s), w = flying ? { press: 0, side: 0 } : load(way, s, v);
    if (!flying && w.press < 0 && !o.held) { flying = { p: f.p.clone(), ahead: f.ahead.clone(), up: f.up.clone(), landed: false }; fall = f.ahead.clone().multiplyScalar(v); left = s; }
    if (i % keep === 0) out.push({ s, speed: v, press: w.press, side: w.side, ...(flying ? { flying: { p: flying.p.clone(), ahead: flying.ahead.clone(), up: flying.up.clone(), landed: flying.landed } } : {}) });
    if (flying) {
      if (flying.landed) continue;
      fall.y -= GRAVITY * step; flying.p.addScaledVector(fall, step); v = fall.length();
      // The nose follows the flight.
      const g = frameOf(flying.p, flying.ahead.clone().lerp(fall.clone().normalize(), 0.012), flying.up); flying.ahead = g.ahead; flying.up = g.up;
      if (flying.p.y < floor + 0.45) { flying.p.y = floor + 0.45; flying.landed = true; v = 0; }
      continue;
    }
    // Height gives the speed exactly, and only what rubs takes some of it away.
    const lost = GRAVITY * rolling * Math.max(0.2, Math.abs(w.press)) + air * v * v, y0 = f.p.y, next = s + v * step, y1 = way.at(next).p.y, e = v * v + 2 * GRAVITY * (y0 - y1) - 2 * lost * v * step;
    s = next; v = e > 0 ? Math.sqrt(e) : 0;
    const here = way.closed ? ((s % way.length) + way.length) % way.length : s, d = drive.find((q) => here >= q.from && here <= q.to);
    if (d) v += Math.max(-9 * step, Math.min(9 * step, d.speed - v));
    if (!way.closed && s > way.length) { s = way.length; v = 0; }
  }
  return { seconds: o.seconds, moments: out, /** Where it came off, if it did. */ left, at(time: number): RideMoment { const q = Math.max(0, Math.min(out.length - 1.0001, time / (step * keep))), i = Math.floor(q), t = q - i, a = out[i], b = out[i + 1] ?? a, m = (x: number, y: number) => x + (y - x) * t; return { s: m(a.s, b.s), speed: m(a.speed, b.speed), press: m(a.press, b.press), side: m(a.side, b.side), ...(a.flying && b.flying ? { flying: { p: a.flying.p.clone().lerp(b.flying.p, t), ahead: a.flying.ahead.clone().lerp(b.flying.ahead, t).normalize(), up: a.flying.up.clone().lerp(b.flying.up, t).normalize(), landed: a.flying.landed } } : {}) }; } };
}
/** The least speed at the foot of a course from which a rider keeps contact all the way, found by halving. */
export function leastSpeed(way: Way, from: number, to: number, most = 60): number {
  const holds = (v0: number) => { const y = way.at(from).p.y; for (let s = from; s <= to; s += 0.1) { const v2 = v0 * v0 + 2 * GRAVITY * (y - way.at(s).p.y); if (v2 < 0 || load(way, s, Math.sqrt(v2)).press < 0) return false; } return true; };
  let lo = 0, hi = most; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (holds(m)) hi = m; else lo = m; } return hi;
}

/** Track for stunts: two tubes for the wheels, ties, a spine, and legs down to the ground wherever nothing is in their way. */
export function stuntTrack(way: Way, s: Style, finish: Finish, options: { gauge?: number; detail?: number; seed?: number; floor?: (x: number, z: number) => number } = {}): { object: THREE.Group; legs: number } {
  const { gauge = 1, detail = 2, seed = 1, floor = () => 0 } = options, b = new Batch(s.span, `stunt/${seed}`, detail), n = Math.ceil(way.length / (detail > 1 ? 0.5 : 1.2)), rows = Array.from({ length: n + 1 }, (_, i) => { const f = way.at(Math.min(way.length - (way.closed ? 0 : 1e-6), (way.length * i) / n)); return f; }), wood = s.crossing === "trestle" || s.id === "victorian", ring = (r: number, x: number, y: number, k: number): P2[] => circle(r, k, [x, y]).reverse(), main = s.id === "electric" ? s.colours.wagon : s.colours.engine, rail = s.id === "electric" || s.id === "alpine" ? s.colours.frame : s.colours.lining, k = detail > 1 ? 10 : 5;
  for (const side of [-1, 1]) { b.sweep("paint", rows, ring(0.06, side * (gauge / 2 + 0.035), -0.06, k), { tint: rail, smooth: true, caps: !way.closed }); b.sweep("railtop", rows, [[side * (gauge / 2 + 0.035) - 0.03, -0.0075], [side * (gauge / 2 + 0.035), 0.0012], [side * (gauge / 2 + 0.035) + 0.03, -0.0075]], { closed: false }); }
  if (!wood) b.sweep("paint", rows, ring(0.15, 0, -0.62, k + 2), { tint: main, smooth: true, caps: !way.closed });
  const ties = Math.round(way.length / (wood ? 0.62 : 0.95)), m = new THREE.Matrix4();
  for (let i = 0; i < ties; i++) {
    const f = way.at((way.length * (i + 0.5)) / ties); m.makeBasis(f.ahead, f.up, f.right).setPosition(f.p);
    b.within(m, () => {
      if (wood) { b.beam("plank", [0, -0.17, -gauge / 2 - 0.3], [0, -0.17, gauge / 2 + 0.3], 0.16, 0.11, { tint: times([1, 0.92, 0.84], 0.8 + 0.3 * b.random()) }); for (const z of [-1, 1]) if (detail > 1) b.box("iron", [0, -0.1, z * (gauge / 2 + 0.035)], [0.09, 0.05, 0.17], { bevel: 0.01 }); }
      else for (const z of [-1, 1]) { b.rod("paint", [0, -0.09, z * (gauge / 2 + 0.02)], [0, -0.52, z * 0.09], 0.036, { tint: main, sides: 7 }); if (z > 0) b.rod("paint", [0, -0.09, -gauge / 2], [0, -0.09, gauge / 2], 0.03, { tint: main, sides: 7 }); }
    });
  }
  if (wood) for (const z of [-0.36, 0.36]) b.sweep("plank", rows, [[z - 0.07, -0.44], [z - 0.07, -0.225], [z + 0.07, -0.225], [z + 0.07, -0.44]], { caps: !way.closed, tint: [0.85, 0.72, 0.6] });
  // Legs stand under the track where it is not upside down and where no other piece of track passes below.
  let legs = 0;
  const pitch = wood ? 3.1 : 7.5, all = Math.round(way.length / pitch), crowd = Array.from({ length: Math.ceil(way.length / 0.8) }, (_, i) => way.at(i * 0.8).p);
  for (let i = 0; i < all; i++) {
    const f = way.at((way.length * (i + 0.5)) / all), y0 = floor(f.p.x, f.p.z), high = f.p.y - y0;
    if (f.up.y < 0.35 || high < 0.9) continue;
    const from = f.p.clone().addScaledVector(f.up, wood ? -0.46 : -0.76), blocked = crowd.some((c) => c.y < from.y - 0.6 && Math.hypot(c.x - from.x, c.z - from.z) < 1.25);
    if (blocked) continue;
    legs++;
    const flat = V(f.right.x, 0, f.right.z).normalize(), foot = (d: number): V3 => { const x = from.x + flat.x * d, z = from.z + flat.z * d; return [x, floor(x, z), z]; };
    if (wood) {
      const spread = 0.62 + high * 0.13, a = V(...foot(-spread)), c = V(...foot(spread)), ta = from.clone().addScaledVector(f.right, -0.55), tc = from.clone().addScaledVector(f.right, 0.55), wide = 0.19;
      for (const [u, d] of [[ta, a], [tc, c]] as const) { b.beam("timber", d.toArray() as V3, u.toArray() as V3, wide, wide, { tint: times([1, 0.95, 0.88], 0.85 + 0.25 * b.random()) }); b.box("dressed", [d.x, d.y + 0.06, d.z], [0.5, 0.3, 0.5], { bevel: 0.03 }); }
      b.beam("timber", ta.clone().addScaledVector(f.right, -0.25).toArray() as V3, tc.clone().addScaledVector(f.right, 0.25).toArray() as V3, wide, wide);
      const floors = Math.max(1, Math.round(high / 2.8)); for (let q = 0; q < floors; q++) { const l = (t: number) => ta.clone().lerp(a, t), r = (t: number) => tc.clone().lerp(c, t), t0 = q / floors + 0.03, t1 = (q + 1) / floors - 0.03, o = f.ahead.clone().setY(0).normalize().multiplyScalar(0.13); if (high > 1.6) { b.beam("plank", l(t0).add(o).toArray() as V3, r(t1).add(o).toArray() as V3, 0.05, 0.15); b.beam("plank", r(t0).sub(o).toArray() as V3, l(t1).sub(o).toArray() as V3, 0.05, 0.15); } if (q) b.beam("timber", l(q / floors).toArray() as V3, r(q / floors).toArray() as V3, 0.15, 0.15); }
    } else {
      const lean = high > 6 ? high * 0.16 : 0, thick = 0.1 + Math.min(0.1, high * 0.008);
      for (const d of lean ? [-lean, lean] : [0]) { const at = foot(d); b.rod("paint", at, from.toArray() as V3, thick, { tint: main, sides: detail > 1 ? 14 : 6, end: thick * 0.85 }); b.box("dressed", [at[0], at[1] + 0.05, at[2]], [0.8, 0.3, 0.8], { bevel: 0.03 }); b.latheTo("paint", [at[0], at[1] + 0.2, at[2]], [at[0], 999, at[2]], [[0.28, 0], [0.28, 0.03], [thick + 0.02, 0.035]], { sides: 14, tint: main }); }
      if (lean) { const l = V(...foot(-lean)).lerp(from, 0.45), r = V(...foot(lean)).lerp(from, 0.45); b.rod("paint", l.toArray() as V3, r.toArray() as V3, 0.06, { tint: main }); }
      b.within(new THREE.Matrix4().makeBasis(f.ahead, f.up, f.right).setPosition(f.p), () => b.latheTo("paint", [-0.2, -0.62, 0], [9, -0.62, 0], [[0.15, 0], [0.19, 0], [0.19, 0.4], [0.15, 0.4]], { sides: 14, tint: main }));
    }
  }
  return { object: b.build(finish, "stunt-track"), legs };
}
/** A car for stunts, for two riders behind each other. It has wheels on top of the rails only, so contact is all that holds it. */
export function stuntCar(s: Style, finish: Finish, options: { gauge?: number; detail?: number } = {}): Vehicle {
  const { gauge = 1, detail = 2 } = options, stock = new Stock(s, finish, "stunt-car", detail), b = stock.body, own = { ...s, limits: { ...s.limits, gauge: gauge + 0.03 } }, R = 0.17, red = s.id === "electric" ? s.colours.engine : s.colours.frame, trim = s.colours.lining;
  for (const at of [0.62, -0.62]) { const t = stock.truck({ at, axles: [0], radius: R }); wheelset(t.axles[0].batch, own, { radius: R, tint: trim }); t.batch.both(() => t.batch.box("iron", [0, R + 0.03, gauge / 2 - 0.13], [0.18, 0.16, 0.05], { bevel: 0.012 })); }
  b.box("iron", [0, 0.33, 0], [2.0, 0.07, gauge - 0.3], { bevel: 0.015 });
  // A tub of plate that swells and closes to a nose. The section runs along X.
  const xs = [-1.08, -1.04, -0.9, -0.5, 0, 0.45, 0.8, 1.06, 1.22, 1.29], wide = [0.4, 0.5, 0.54, 0.56, 0.57, 0.56, 0.5, 0.36, 0.19, 0.05], high = [0.86, 0.94, 0.96, 0.8, 0.74, 0.8, 0.82, 0.7, 0.58, 0.5];
  const row = xs.map((x) => ({ p: V(x, 0, 0), right: V(0, 0, 1), up: V(0, 1, 0) })), outer = (i: number): P2[] => { const w = wide[i], h = high[i]; return [[-w, h], [-w * 1.02, 0.55], [-w * 0.86, 0.38], [-w * 0.5, 0.34], [w * 0.5, 0.34], [w * 0.86, 0.38], [w * 1.02, 0.55], [w, h]]; };
  b.sweep("enamel", row, (i) => [...outer(i)].reverse(), { closed: false, smooth: true, tint: (_, k) => (k > 1 && k < 6 ? times(red, 0.55) : red) });
  b.sweep("soot", row.slice(1, 7), (i) => outer(i + 1).map(([z, y]): P2 => [z * 0.94, Math.max(y, 0.42)]), { closed: false, smooth: true, tint: [2, 1.9, 1.8] });
  for (const e of [-1, 1]) b.tube("rod", xs.map((x, i): V3 => [x, high[i], e * wide[i]]), 0.022, { sides: 8 });
  // The nose is decked over, and the tail closed.
  for (const [i0, i1] of [[6, 7], [7, 8], [8, 9]]) b.face("enamel", [[xs[i0], high[i0], -wide[i0]], [xs[i0], high[i0], wide[i0]], [xs[i1], high[i1], wide[i1]], [xs[i1], high[i1], -wide[i1]]], undefined, red); b.face("enamel", outer(0).map(([z, y]): V3 => [xs[0], y, z]), undefined, red);
  for (const x of [-0.62, 0.12]) { b.turn("z", 0.22, [x, 0.74, 0], () => { b.box("plank", [-0.12, 0.08, 0], [0.09, 0.62, 0.72], { bevel: 0.035, tint: [0.45, 0.2, 0.14] }); b.box("plank", [-0.16, 0.46, 0], [0.08, 0.18, 0.3], { bevel: 0.035, tint: [0.45, 0.2, 0.14] }); }); b.box("plank", [x + 0.1, 0.52, 0], [0.42, 0.1, 0.72], { bevel: 0.035, tint: [0.45, 0.2, 0.14] }); b.tube("rod", [[x + 0.46, 0.6, -0.4], [x + 0.32, 0.88, -0.34], [x + 0.32, 0.88, 0.34], [x + 0.46, 0.6, 0.4]], 0.02, { bend: 0.1 }); }
  b.both(() => { b.tube("paint", [[-0.95, 0.62, wide[2] * 1.03], [0, 0.6, 0.585], [0.75, 0.62, 0.52]], 0.014, { tint: trim, bend: 0.4 }); b.latheTo("rod", [1.1, 0.56, 0.24], [9, 0.56, 0.24], [[0.075, 0], [0.08, 0.06], [0.065, 0.07]], { sides: 16 }); b.latheTo("lamp", [1.1, 0.56, 0.24], [9, 0.56, 0.24], [[0.065, 0.055], [0, 0.07]], { sides: 14 }); });
  return stock.done(2.6, 0.6, [0, 1]);
}
