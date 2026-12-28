// Points and crossings from nothing but the routes through them. A flange needs a clear way beside each rail it follows, so
// every rail is cut where another route's flange crosses it. The nose of a frog, its wings and its throat are what is left.
// `pass` then rolls a wheelset through the result and tries every place it could take between the rails.
import { Clipper, FillRule, type PathD, type PathsD } from "clipper2-ts";
import * as THREE from "three";
import type { Way } from "./way.ts";

/** Clear way for a flange beside a rail, and beside a check rail, which stands closer so that it can hold a wheel back. */
export const FLANGEWAY = 0.044, CHECK = 0.041;
export type Side = -1 | 1;
/** A flat way of arcs and straights in the plane y = 0. It begins at the origin and runs along +X. Positive curvature turns right, to +Z. */
export function flatWay(arcs: { length: number; k: number }[], from: { x: number; z: number; h: number } = { x: 0, z: 0, h: 0 }): Way {
  const starts = [{ s: 0, ...from }];
  const along = (o: { x: number; z: number; h: number }, k: number, u: number) => { const h = o.h + k * u; return Math.abs(k) < 1e-9 ? { x: o.x + Math.cos(o.h) * u, z: o.z + Math.sin(o.h) * u, h } : { x: o.x + (Math.sin(h) - Math.sin(o.h)) / k, z: o.z - (Math.cos(h) - Math.cos(o.h)) / k, h }; };
  for (const a of arcs) { const o = starts.at(-1)!; starts.push({ s: o.s + a.length, ...along(o, a.k, a.length) }); }
  const length = starts.at(-1)!.s;
  return {
    length, closed: false,
    at(s) {
      let i = 0;
      while (i < arcs.length - 1 && s > starts[i + 1].s) i++;
      const { x, z, h } = along(starts[i], s > length ? 0 : arcs[i].k, s - starts[i].s), c = Math.cos(h), n = Math.sin(h);
      return { p: new THREE.Vector3(x, 0, z), ahead: new THREE.Vector3(c, 0, n), up: new THREE.Vector3(0, 1, 0), right: new THREE.Vector3(-n, 0, c) };
    },
  };
}

/** A rail with its whole section, along the gauge line of one side of a route. */
export type Run = { route: number; side: Side; from: number; to: number };
/** A check or wing rail: `gap` metres inside the gauge line, bent away at its ends. */
export type Guard = Run & { gap: number; flare: number };
export type Blade = Run & {
  /** Route that this blade leads into when it lies against its stock rail. */
  /** Metres from the closed blade's tip to where it stands when open. */
  throw: number;
  /** Sideways shift of the open blade at a place along it. */
  open(s: number): number;
  /** Width of its head at a place: planed away towards the tip. */
  wide(s: number): number;
};
export type Frog = { x: number; z: number; /** Between the two gauge lines. */ angle: number; at: [number, number]; rails: [Side, Side]; routes: [number, number]; /** Cast pieces seen from above: outlines first, then holes, as Clipper gives them. */ heads: PathsD };
export type Junction = { gauge: number; head: number; routes: Way[]; runs: Run[]; guards: Guard[]; blades: Blade[]; frogs: Frog[]; /** Where the blades' tips lie on each route. */ toe?: number };

const path = (way: Way, off: (s: number) => number, from: number, to: number, step = 0.05): [number, number][] => {
  const n = Math.max(1, Math.ceil((to - from) / step));
  return Array.from({ length: n + 1 }, (_, i) => { const s = from + ((to - from) * i) / n, { p, right } = way.at(s), o = off(s); return [p.x + right.x * o, p.z + right.z * o]; });
};
/** A strip of a route between two offsets to the right. */
function strip(way: Way, a: (s: number) => number, b: (s: number) => number, from: number, to: number, step?: number): PathD {
  const p = [...path(way, a, from, to, step), ...path(way, b, from, to, step).reverse()].map(([x, y]) => ({ x, y }));
  return Clipper.isPositiveD(p) ? p : p.reverse();
}
const clean = (paths: PathsD) => paths.filter((p) => p.length > 2 && Math.abs(Clipper.areaD(p)) > 1e-6);
const lift = (g: Guard, s: number) => { const e = Math.min(s - g.from, g.to - s); return g.gap + g.flare * Math.max(0, 1 - e / 0.4) ** 1.5; };
export const guardOffset = (j: Junction, g: Guard, s: number) => g.side * (j.gauge / 2 - lift(g, s));

/** Where the gauge lines of two rails cross, with the distances along both routes. */
function crossings(a: Way, sa: Side, b: Way, sb: Side, gauge: number) {
  const step = 0.1, A = path(a, () => (sa * gauge) / 2, 0, a.length, step), B = path(b, () => (sb * gauge) / 2, 0, b.length, step), found: { x: number; z: number; at: [number, number]; angle: number }[] = [], na = a.length / (A.length - 1), nb = b.length / (B.length - 1);
  for (let i = 0; i + 1 < A.length; i++) for (let k = 0; k + 1 < B.length; k++) {
    const [p, q, r, t] = [A[i], A[i + 1], B[k], B[k + 1]];
    if (Math.max(p[0], q[0]) < Math.min(r[0], t[0]) || Math.min(p[0], q[0]) > Math.max(r[0], t[0]) || Math.max(p[1], q[1]) < Math.min(r[1], t[1]) || Math.min(p[1], q[1]) > Math.max(r[1], t[1])) continue;
    const ux = q[0] - p[0], uz = q[1] - p[1], vx = t[0] - r[0], vz = t[1] - r[1], det = ux * vz - uz * vx;
    // Rails that run into each other where a blade begins do not cross.
    if (Math.abs(det) < 1e-5 * step) continue;
    const u = ((r[0] - p[0]) * vz - (r[1] - p[1]) * vx) / det, v = ((r[0] - p[0]) * uz - (r[1] - p[1]) * ux) / det;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
    found.push({ x: p[0] + ux * u, z: p[1] + uz * u, at: [(i + u) * na, (k + v) * nb], angle: Math.asin(Math.min(1, Math.abs(det) / Math.hypot(ux, uz) / Math.hypot(vx, vz))) });
  }
  return found;
}

/** Build the frogs of a junction, and split the plain rails round them. */
function finish(gauge: number, head: number, routes: Way[], rails: Run[], blades: Blade[], toe?: number): Junction {
  const half = gauge / 2, frogs: Frog[] = [], guards: Guard[] = [], cuts: { rail: Run; from: number; to: number }[] = [];
  const offs = (side: Side, a: number, b: number): [(s: number) => number, (s: number) => number] => [() => side * a, () => side * b];
  for (let i = 0; i < rails.length; i++) for (let k = i + 1; k < rails.length; k++) {
    const A = rails[i], B = rails[k];
    if (A.route === B.route) continue;
    for (const c of crossings(routes[A.route], A.side, routes[B.route], B.side, gauge)) {
      if (c.at[0] < A.from || c.at[0] > A.to || c.at[1] < B.from || c.at[1] > B.to) continue;
      const sharp = Math.sin(c.angle), heads: PathsD[] = [], ways: PathsD = [], reach = Math.max(0.42, (2 * head + 0.05) / sharp), throat = Math.max(0.42, (FLANGEWAY + 0.05) / sharp), wing = Math.min(reach, 0.075 / sharp + 0.45);
      for (const [n, [mine, other]] of ([[A, B], [B, A]] as const).entries()) {
        const s = c.at[n], way = routes[mine.route], { side } = mine;
        // The nose lies on the side where the other rail has crossed over to the outside of this one.
        const probe = way.at(s + 0.2), px = probe.p.x + probe.right.x * side * half - c.x, pz = probe.p.z + probe.right.z * side * half - c.z, there = routes[other.route].at(c.at[1 - n]), across = (px * there.right.x + pz * there.right.z) * other.side, nose = across > 0 ? 1 : -1;
        const from = Math.max(mine.from, s - (nose > 0 ? throat : reach)), to = Math.min(mine.to, s + (nose > 0 ? reach : throat));
        heads.push([strip(way, ...offs(side, half, half + head), from, to)]);
        // A hair over the gauge line, so that two rows of short chords leave no sliver between them.
        ways.push(strip(way, ...offs(side, half + 1e-4, half - FLANGEWAY), from - 0.3, to + 0.3));
        cuts.push({ rail: mine, from, to });
        // The wing: what the wheel stands on while the other flange passes, and what keeps the flange in its way.
        const g: Guard = { route: mine.route, side, gap: FLANGEWAY, flare: 0.05, from: nose > 0 ? s - (FLANGEWAY * 1.02) / sharp : s - wing, to: nose > 0 ? s + wing : s + (FLANGEWAY * 1.02) / sharp }, wide = sharp > 0.5;
        if (wide) { g.from = from; g.to = to; }
        const free = (u: number) => side * (half - FLANGEWAY - (wide ? 0 : g.flare * Math.max(0, 1 - (nose > 0 ? g.to - u : u - g.from) / 0.35) ** 1.5));
        heads.push([strip(way, free, (u) => free(u) - side * head, g.from, g.to, 0.03)]);
        // The check rail stands beside the other wheel of the same route.
        const hold = Math.max(0.75, 0.16 / sharp + 0.5);
        guards.push({ route: mine.route, side: -side as Side, gap: CHECK, flare: 0.045, from: s - hold, to: s + hold });
      }
      const union = Clipper.unionD(heads.flat(), FillRule.NonZero, 5);
      frogs.push({ x: c.x, z: c.z, angle: c.angle, at: c.at, rails: [A.side, B.side], routes: [A.route, B.route], heads: clean(Clipper.differenceD(union, ways, FillRule.NonZero, 5)) });
    }
  }
  const runs: Run[] = rails.flatMap((r) => {
    const mine = cuts.filter((c) => c.rail === r).sort((a, b) => a.from - b.from), out: Run[] = [];
    let at = r.from;
    for (const c of mine) { if (c.from > at + 1e-3) out.push({ ...r, from: at, to: c.from }); at = Math.max(at, c.to); }
    if (r.to > at + 1e-3) out.push({ ...r, from: at });
    return out;
  });
  // Check rails that meet become one. Where a check rail would stand in a frog, the frog's own wings do its work.
  const merged: Guard[] = [];
  for (const g of guards.sort((a, b) => a.route - b.route || a.side - b.side || a.from - b.from)) {
    const last = merged.at(-1);
    if (last && last.route === g.route && last.side === g.side && g.from < last.to + 0.6) last.to = Math.max(last.to, g.to); else merged.push({ ...g });
  }
  const trimmed = merged.flatMap((g) => {
    let parts = [g];
    for (const c of cuts) if (c.rail.route === g.route && c.rail.side === g.side) parts = parts.flatMap((p) => [{ ...p, to: Math.min(p.to, c.from) }, { ...p, from: Math.max(p.from, c.to) }].filter((q) => q.to - q.from > 0.25));
    return parts;
  });
  return { gauge, head, routes, runs, guards: trimmed, blades, frogs, toe };
}

export type TurnoutOptions = {
  gauge: number; head: number;
  /** Radius of the branch, measured against the main route. */
  radius: number;
  /** Angle between the routes where they leave, in radians. */
  angle: number;
  hand?: "left" | "right";
  /** Radius of the main route, positive to the right. Left out, it is straight. */
  main?: number;
  /** Straight rail in front of the blades. */
  lead?: number;
  /** Distance between the middles of the tracks where the timbers can part. */
  part?: number;
};
/** Points: two routes that share a beginning. Route 0 is the main one. */
export function turnout({ gauge, head, radius, angle, hand = "right", main, lead = 1.2, part = 2.7 }: TurnoutOptions): Junction {
  const way: Side = hand === "right" ? 1 : -1, k0 = main ? 1 / main : 0, k1 = k0 + way / radius, arc = Math.abs(angle * radius);
  const separation = (s: number) => { const a = flatWay([{ length: lead, k: 0 }, { length: 400, k: k0 }]).at(lead + s), b = flatWay([{ length: lead, k: 0 }, { length: arc, k: k1 }, { length: 400, k: k0 }]).at(lead + s); return Math.abs((b.p.x - a.p.x) * a.right.x + (b.p.z - a.p.z) * a.right.z); };
  let run = 4;
  while (separation(run) < part) run += 0.25;
  const routes = [flatWay([{ length: lead, k: 0 }, { length: run, k: k0 }]), flatWay([{ length: lead, k: 0 }, { length: Math.min(arc, run), k: k1 }, ...(run > arc ? [{ length: run - arc, k: k0 }] : [])])], length = lead + run;
  // Beyond the tips the outer rail of each route runs through. The inner rails begin as blades.
  const stock: Run[] = [{ route: 0, side: -way as Side, from: 0, to: length }, { route: 1, side: way, from: 0, to: length }];
  // How far the blade's route has left the rail it lies against. Both blades part from their rails alike, up to the thickness of a hair.
  const apart = (u: number) => separation(u), THROW = 0.125;
  // The blade turns about its heel. It has to be long enough that a flange passes behind it everywhere while it is open.
  let heel = 1;
  const free = (h: number) => { for (let u = 0; u <= h; u += 0.05) if (Math.max(0, apart(u) - head) + THROW * (1 - u / h) < FLANGEWAY + 0.004) return false; return true; };
  while (heel < run && !free(heel)) heel += 0.1;
  const blade = (route: number, side: Side): Blade => ({ route, side, from: lead, to: lead + heel, throw: THROW, open: (s) => THROW * Math.max(0, 1 - (s - lead) / heel), wide: (s) => Math.min(head, Math.max(0, apart(s - lead))) });
  const blades = [blade(0, way), blade(1, -way as Side)];
  return finish(gauge, head, routes, [...stock, { route: 0, side: way, from: lead + heel, to: length }, { route: 1, side: -way as Side, from: lead + heel, to: length }], blades, lead);
}
/** Two tracks that cross on the level. */
export function diamond({ gauge, head, angle, reach }: { gauge: number; head: number; angle: number; reach?: number }): Junction {
  const half = reach ?? Math.max(gauge * 1.6, (gauge / Math.sin(angle)) * 0.75 + 2.2), a = flatWay([{ length: half * 2, k: 0 }], { x: -half, z: 0, h: 0 }), b = flatWay([{ length: half * 2, k: 0 }], { x: -half * Math.cos(angle), z: -half * Math.sin(angle), h: angle });
  return finish(gauge, head, [a, b], [0, 1].flatMap((route) => ([-1, 1] as const).map((side) => ({ route, side, from: 0, to: half * 2 }))), []);
}

/** Everything a wheel can stand on or strike, seen from above, with the points lying for `route`. `slack` metres are left between the closed blade and its stock rail. */
export function heads(j: Junction, route = 0, options: { slack?: number; guards?: boolean } = {}): PathsD {
  const { slack = 0 } = options, half = j.gauge / 2, all: PathsD = [];
  for (const r of j.runs) all.push(strip(j.routes[r.route], () => r.side * half, () => r.side * (half + j.head), r.from, r.to));
  if (options.guards !== false) for (const g of j.guards) all.push(strip(j.routes[g.route], (s) => guardOffset(j, g, s), (s) => guardOffset(j, g, s) - g.side * j.head, g.from, g.to));
  for (const f of j.frogs) all.push(...f.heads);
  for (const b of j.blades) { const shift = (s: number) => (b.route === route ? slack * Math.max(0, 1 - (s - b.from) / (b.to - b.from)) : b.open(s)); all.push(strip(j.routes[b.route], (s) => b.side * (half - shift(s)), (s) => b.side * (half - shift(s) + b.wide(s)), b.from, b.to)); }
  return all;
}

export type Wheelset = { /** Between the backs of the flanges. */ back: number; flange: number; tread: number };
export const wheelsetFor = (gauge: number): Wheelset => ({ back: gauge - 0.075, flange: 0.03, tread: 0.1 });
export type Passage = {
  through: boolean;
  /** Where a flange has no way on. */
  struck?: number;
  /** The longest stretch where a wheel might hang free. */
  hanging: number;
  /** The least and greatest sideways place a wheelset can take, for each step. */
  free: { s: number; min: number; max: number }[];
};
/** Roll a wheelset along a route. It may lie anywhere between the rails and drift a little with each step, so if one bad place can be reached, it is found. */
export function pass(j: Junction, route: number, solid: PathsD, options: { wheels?: Wheelset; back?: boolean; from?: number; to?: number; step?: number } = {}): Passage {
  const way = j.routes[route], w = options.wheels ?? wheelsetFor(j.gauge), step = options.step ?? 0.01, cell = 0.00025, wide = 0.12, N = Math.round((2 * wide) / cell) + 1, from = options.from ?? 0, to = options.to ?? way.length, count = Math.floor((to - from) / step);
  const edges = Float64Array.from(solid.flatMap((poly) => poly.flatMap((a, i) => { const b = poly[(i + 1) % poly.length]; return [a.x, a.y, b.x, b.y]; }))), span = j.gauge / 2 + 0.3;
  let reach = new Uint8Array(N).fill(0), hanging = 0, run = 0, low = 0, high = N - 1;
  const free: Passage["free"] = [];
  // It comes in from plain track, so it begins between the rails.
  for (let i = 0; i < N; i++) if (Math.abs(i * cell - wide) < (j.gauge - w.back) / 2 - w.flange - 1e-6) reach[i] = 1;
  // An edge that lies away from the wheelset sleeps until the wheelset could have come to it. No corner can come nearer in one
  // step than the way moves on, plus what the greatest turn in one step makes at the farthest corner.
  const places = Array.from({ length: count + 1 }, (_, i) => { const s = options.back ? to - i * step : from + i * step; return { s, ...way.at(s) }; });
  let far = 0, turn = 0, move = 0;
  for (const { p } of [places[0], places[count]]) for (let n = 0; n < edges.length; n += 2) far = Math.max(far, Math.hypot(edges[n] - p.x, edges[n + 1] - p.z));
  for (let i = 1; i <= count; i++) { const a = places[i - 1], b = places[i]; turn = Math.max(turn, Math.hypot(a.right.x - b.right.x, a.right.z - b.right.z)); move = Math.max(move, Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z)); }
  // Seen from between the ends, a corner is no farther off than from an end plus the length of the route.
  const most = (move + turn * (far + move * count)) * 1.001 + 1e-9, awake: number[][] = Array.from({ length: count + 1 }, () => []);
  for (let n = 0; n < edges.length; n += 4) awake[0].push(n);
  for (let i = 0; i <= count; i++) {
    const { s, p, right } = places[i], marks: [number, number][] = [], ux = right.z, uz = -right.x, u0 = p.x * ux + p.z * uz, r0 = p.x * right.x + p.z * right.z;
    for (const n of awake[i]) {
      const da = edges[n] * ux + edges[n + 1] * uz - u0, db = edges[n + 2] * ux + edges[n + 3] * uz - u0, apart = da > 0 === db > 0, wake = i + (apart ? Math.max(1, Math.floor(Math.min(Math.abs(da), Math.abs(db)) / most)) : 1);
      if (wake <= count) awake[wake].push(n);
      if (apart) continue;
      const t = da / (da - db);
      marks.push([(edges[n] + (edges[n + 2] - edges[n]) * t) * right.x + (edges[n + 1] + (edges[n + 3] - edges[n + 1]) * t) * right.z - r0, da > 0 ? -1 : 1]);
    }
    // Outlines run one way round and holes the other, so the way an edge crosses tells whether iron begins or ends there.
    marks.sort((a, b) => a[0] - b[0]);
    const blocks: [number, number][] = [];
    let depth = 0, open = 0;
    for (const [o, d] of marks) { const before = depth; depth += d; if (!before && depth) open = o; else if (before && !depth && o - open > 1e-6 && o > -span && open < span) blocks.push([open, o]); }
    const next = new Uint8Array(N), inner = w.back / 2, outer = inner + w.flange, hair = 2e-4, near = blocks.flat();
    let any = false, dry = false, min = Infinity, max = -Infinity, first = N, last = -1;
    for (let k = Math.max(0, low - 1); k <= Math.min(N - 1, high + 1); k++) {
      if (!(reach[k] || (k > 0 && reach[k - 1]) || (k + 1 < N && reach[k + 1]))) continue;
      const y = k * cell - wide;
      let clear = true, left = false, rest = false;
      for (let n = 0; n < near.length; n += 2) {
        const a = near[n], b = near[n + 1];
        if ((a < y + outer - hair && b > y + inner + hair) || (a < y - inner - hair && b > y - outer + hair)) { clear = false; break; }
        const r = y + outer, l = y - outer;
        if ((b < r + w.tread ? b : r + w.tread) - (a > r ? a : r) > 0.008) rest = true;
        if ((b < l ? b : l) - (a > l - w.tread ? a : l - w.tread) > 0.008) left = true;
      }
      if (!clear) continue;
      next[k] = 1; any = true;
      if (y < min) min = y;
      if (y > max) max = y;
      if (k < first) first = k;
      last = k;
      if (!left || !rest) dry = true;
    }
    low = first; high = last;
    if (!any) return { through: false, struck: s, hanging, free };
    run = dry ? run + step : 0;
    hanging = Math.max(hanging, run);
    free.push({ s, min, max });
    reach = next;
  }
  const last = free.at(-1)!, play = (j.gauge - w.back) / 2 - w.flange + 0.002;
  return { through: Math.abs(last.min) <= play && Math.abs(last.max) <= play, hanging, free };
}
