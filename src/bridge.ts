// Bridges for any stretch of a line: masonry arches, timber trestles and concrete girders. A bridge is built as if the line
// were straight, with X along it and heights as they are in the land, and is then bent onto the way in plan. Its piers stand
// plumb, its courses lie level, and each foot goes down to the ground that is really there.
import * as THREE from "three";
import type { Ground } from "./line.ts";
import { Batch, type Finish, type P2, times, type Tint, V, type V3 } from "./mesh.ts";
import { fbm } from "./noise.ts";
import type { Role, Style } from "./styles.ts";
import { formationDepth } from "./works.ts";
import type { Way } from "./way.ts";

/** Bend what a batch holds from straight coordinates onto a way, seen from above. X becomes metres along it, Z metres to its right. */
export function bend(b: Batch, way: Way) {
  const e = 0.25, table = new Map<number, { x: number; z: number; ax: number; az: number }>();
  const read = (i: number) => { let f = table.get(i); if (!f) { const { p, ahead } = way.at(i * e), l = Math.hypot(ahead.x, ahead.z); table.set(i, f = { x: p.x, z: p.z, ax: ahead.x / l, az: ahead.z / l }); } return f; };
  for (const part of b.parts.values()) for (let i = 0; i < part.count; i++) {
    const s = part.position[i * 3], z = part.position[i * 3 + 2], k = Math.floor(s / e), t = s / e - k, a = read(k), c = read(k + 1), ax = a.ax + (c.ax - a.ax) * t, az = a.az + (c.az - a.az) * t, l = Math.hypot(ax, az), nx = part.normal[i * 3], nz = part.normal[i * 3 + 2];
    part.position[i * 3] = a.x + (c.x - a.x) * t - (az / l) * z; part.position[i * 3 + 2] = a.z + (c.z - a.z) * t + (ax / l) * z;
    part.normal[i * 3] = (nx * ax - nz * az) / l; part.normal[i * 3 + 2] = (nx * az + nz * ax) / l;
  }
}
export type Pier = { s: number; /** From the ground to the formation. */ high: number; top: number; foot: number };
export type Bridge = { object: THREE.Group; piers: Pier[]; clear: number; triangles: number; /** Half the room between the parapets, for the bed. */ room: number; /** The deck is open, so the sleepers lie on beams. */ open: boolean };
export type BridgeOptions = { detail?: number; seed?: number; /** Clear width of a span, which otherwise follows the height. */ clear?: number };
type Site = { b: Batch; s: Style; from: number; to: number; /** Formation height. */ deck: (x: number) => number; land: (x: number, z: number) => number; seed: number };

/** Height of the land under straight coordinates. */
const landOf = (way: Way, ground: Ground) => (x: number, z: number) => { const { p, ahead } = way.at(x), l = Math.hypot(ahead.x, ahead.z); return ground(p.x - (ahead.z / l) * z, p.z + (ahead.x / l) * z); };
const spread = (from: number, to: number, size: number) => { const n = Math.max(1, Math.round((to - from) / size)); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); };
/** Rain and soot on a wall: streaks that run down, and patches. */
const weather = (x: number, y: number, z: number, seed: number, under = 9): number => { const patch = fbm(x * 0.22, y * 0.3, z * 0.4, seed, 3), streak = fbm(x * 1.7, y * 0.08, z * 1.3, seed + 5, 3); return 0.76 + 0.3 * patch + 0.16 * streak - 0.16 * Math.exp(-Math.max(0, under) / 0.8); };
/** A flat wall between two edges, cut into pieces so that it can bend and weather. `side` is the way it faces. */
function wall(site: Site, role: Role, xs: number[], low: (x: number) => number, high: (x: number) => number, z: number, side: 1 | -1, rows = 2.2) {
  const { b, seed } = site, s = b.span[role];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], c = xs[i + 1], n = Math.max(1, Math.min(12, Math.ceil(Math.max(high(a) - low(a), high(c) - low(c)) / (b.detail > 1 ? rows : 8))));
    for (let k = 0; k < n; k++) {
      const at = (x: number, t: number): V3 => [x, low(x) + (high(x) - low(x)) * t, z], loop = [at(a, k / n), at(c, k / n), at(c, (k + 1) / n), at(a, (k + 1) / n)];
      if (side < 0) loop.reverse();
      b.face(role, loop, loop.map(([x, y]): P2 => [x / s, y / s]), loop.map(([x, y]): Tint => { const w = weather(x, y, z, seed, high(x) - y); return [w, w * 0.99, w * 0.965]; }));
    }
  }
}
/** Dressed stones in a row along the bridge. */
function course(site: Site, xs: number[], y: (x: number) => number, z: number, high: number, deep: number, bevel = 0.02) {
  const { b } = site;
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], c = xs[i + 1], m = (a + c) / 2, tone = 0.84 + 0.26 * b.random(), tilt = Math.atan2(y(c) - y(a), c - a);
    b.turn("z", tilt, [m, y(m), z], () => b.box("dressed", [0, 0, 0], [c - a - 0.012, high, deep], { bevel, tint: [tone, tone * 0.985, tone * 0.95] }));
  }
}

/** Arches of stone. */
function masonry(site: Site, options: BridgeOptions): { piers: Pier[]; clear: number; room: number } {
  const { b, s, from, to, deck, land, seed } = site, total = to - from, rubble = s.portal === "rubble", half = s.formation + (rubble ? 0 : 0.1);
  let tall = 0;
  for (let x = from; x <= to; x += 2) tall = Math.max(tall, deck(x) - land(x, 0));
  const wish = options.clear ?? Math.max(5.5, Math.min(rubble ? 11 : 13.5, 3.4 + tall * 0.42)), ring = 0.42 + wish * 0.022, cover = 0.4, thickOf = (c: number) => 0.7 + c * 0.13, count = Math.max(1, Math.round(total / (wish + thickOf(wish)))), pitch = total / count, thick = thickOf(wish) * (pitch / (wish + thickOf(wish))), clear = pitch - thick, R = clear / 2;
  const centre = (i: number) => from + i * pitch, spring = (i: number) => Math.min(deck(centre(i) + thick / 2), deck(centre(i + 1) - thick / 2)) - cover - ring - R, topOf = (i: number) => Math.min(i > 0 ? spring(i - 1) : Infinity, i < count ? spring(i) : Infinity) - 0.02, piers: Pier[] = [];
  const N = Math.max(9, Math.round((Math.PI * (R + ring / 2)) / (rubble ? 0.46 : 0.62)) | 1), small = b.detail > 1;
  for (let i = 0; i < count; i++) {
    const x0 = centre(i) + thick / 2, x1 = centre(i + 1) - thick / 2, m = (x0 + x1) / 2, y0 = spring(i), arc = Array.from({ length: N + 1 }, (_, k): P2 => { const a = Math.PI * (1 - k / N); return [m + Math.cos(a) * R, y0 + Math.sin(a) * R]; });
    // Spandrels, down to the arch itself. The ring of voussoirs stands a little proud of them.
    const under = (x: number) => y0 + Math.sqrt(Math.max(0, R * R - (x - m) ** 2)), xs = arc.map((p) => p[0]);
    for (const side of [1, -1] as const) {
      wall(site, "wall", xs, under, deck, side * half, side);
      wall(site, "wall", [centre(i), x0], () => topOf(i), deck, side * half, side);
      wall(site, "wall", [x1, centre(i + 1)], () => topOf(i + 1), deck, side * half, side);
      for (let k = 0; k < N; k++) {
        const a0 = Math.PI * (1 - k / N) - 0.004 / R, a1 = Math.PI * (1 - (k + 1) / N) + 0.004 / R, key = k === (N - 1) / 2, out = R + ring * (key ? 1.28 : rubble ? 0.86 + 0.3 * b.random() : k % 2 ? 1 : 1.1), tone = 0.82 + 0.3 * b.random(), at = (r: number, a: number): P2 => [m + Math.cos(a) * r, y0 + Math.sin(a) * r];
        b.within(new THREE.Matrix4().makeTranslation(0, 0, side * (half - 0.12 + (key ? 0.05 : 0))).multiply(new THREE.Matrix4().makeScale(1, 1, side)), () => b.plate("dressed", [at(R, a0), at(R, a1), at(out, a1), at(out, a0)].reverse(), 0.34, { back: false, bevel: 0.02, tint: [tone, tone * 0.98, tone * 0.94] }));
      }
    }
    // The soffit, from pier to pier, a finger's breadth behind the ring.
    const line: P2[] = [[x0, topOf(i)], ...arc.map(([x, y], k): P2 => { const a = Math.PI * (1 - k / N); return [x + Math.cos(a) * 0.02, y + Math.sin(a) * 0.02]; }), [x1, topOf(i + 1)]], zs = spread(-half, half, 1.1), w = b.span.wall;
    let run = 0;
    for (let k = 0; k + 1 < line.length; k++) {
      const [a, c] = [line[k], line[k + 1]], l = Math.hypot(c[0] - a[0], c[1] - a[1]), n = (k ? [m - (a[0] + c[0]) / 2, y0 - (a[1] + c[1]) / 2] : [1, 0]) as P2, nl = Math.hypot(...n) || 1;
      if (l > 1e-4) for (let j = 0; j + 1 < zs.length; j++) {
        const t = (y: number, z: number): Tint => { const q = 0.62 + 0.3 * fbm(z * 0.6, y * 0.7, a[0] * 0.3, seed + 9, 3); return [q, q * 0.98, q * 0.95]; };
        b.face("wall", [[a[0], a[1], zs[j]], [c[0], c[1], zs[j]], [c[0], c[1], zs[j + 1]], [a[0], a[1], zs[j + 1]]], [[zs[j] / w, run / w], [zs[j] / w, (run + l) / w], [zs[j + 1] / w, (run + l) / w], [zs[j + 1] / w, run / w]], [t(a[1], zs[j]), t(c[1], zs[j]), t(c[1], zs[j + 1]), t(a[1], zs[j + 1])], k && k < line.length - 2 ? [n[0] / nl, n[1] / nl, 0] : undefined);
      }
      run += l;
    }
  }
  for (let i = 0; i <= count; i++) {
    const x = centre(i), top = topOf(i), end = i === 0 || i === count, corners = [-1, 1].flatMap((u) => [-1, 1].map((v) => land(x + (u * thick) / 2, v * half))), low = Math.min(...corners), high = Math.max(...corners), foot = Math.min(low, top) - 1.2, lean = rubble ? 1 / 34 : 1 / 45;
    piers.push({ s: x, high: deck(x) - land(x, 0), top, foot: low });
    // An abutment runs back into its bank.
    const back = 3.4, a = (y: number) => (i === 0 ? -thick / 2 - back : -thick / 2 - (top - y) * lean), c = (y: number) => (i === count ? thick / 2 + back : thick / 2 + (top - y) * lean), w = (y: number) => half + (top - y) * lean;
    const levels = spread(foot, top, 2.4), S = b.span.wall, shade = (px: number, y: number, z: number): Tint => { const damp = Math.max(0, 1 - Math.max(0, y - low) / 2.2) * 0.2, q = weather(px, y, z, seed, top - y) - damp; return [q - damp * 0.15, q, q * 0.95 - damp * 0.2]; };
    for (let k = 0; k + 1 < levels.length; k++) {
      const y = levels[k], t = levels[k + 1], cuts = [0, 0.5, 1];
      for (let j = 0; j < 2; j++) for (const side of [1, -1] as const) {
        const mix = (v: number, u: number) => x + a(v) + (c(v) - a(v)) * u, loop: V3[] = [[mix(y, cuts[j]), y, side * w(y)], [mix(y, cuts[j + 1]), y, side * w(y)], [mix(t, cuts[j + 1]), t, side * w(t)], [mix(t, cuts[j]), t, side * w(t)]];
        if (side < 0) loop.reverse();
        b.face("wall", loop, loop.map(([px, py]): P2 => [px / S, py / S]), loop.map((p) => shade(...p)));
        if (end && (side > 0 ? i === count : i === 0)) continue;
        const px = (v: number) => x + (side > 0 ? c(v) : a(v)), across: V3[] = [[px(y), y, w(y) * (1 - 2 * cuts[j])], [px(y), y, w(y) * (1 - 2 * cuts[j + 1])], [px(t), t, w(t) * (1 - 2 * cuts[j + 1])], [px(t), t, w(t) * (1 - 2 * cuts[j])]];
        if (side < 0) across.reverse();
        b.face("wall", across, across.map(([, py, pz]): P2 => [pz / S + 0.37, py / S]), across.map((p) => shade(...p)));
      }
    }
    // Above an abutment's pier the solid wall goes on up to the deck.
    if (end) for (const side of [1, -1] as const) wall(site, "wall", i === 0 ? [x - thick / 2 - back, x - thick / 2, x] : [x, x + thick / 2, x + thick / 2 + back], () => top, deck, side * half, side);
    if (top - high > 0.8) {
      // The impost carried the centring while the arch was laid.
      const xa = i === 0 ? x : x - thick / 2 - 0.14, xb = i === count ? x : x + thick / 2 + 0.14;
      for (const zs of [spread(-half - 0.16, half + 0.16, 0.95)]) for (let k = 0; k + 1 < zs.length; k++) { const tone = 0.86 + 0.22 * b.random(); b.box("dressed", [(xa + xb) / 2, top - 0.13, (zs[k] + zs[k + 1]) / 2], [xb - xa, 0.3, zs[k + 1] - zs[k] - 0.01], { bevel: 0.03, tint: [tone, tone * 0.985, tone * 0.95] }); }
    }
    if (!rubble && small && !end) {
      // Corner stones, long and short by turns.
      let y = top - 0.3;
      for (let k = 0; y > low - 0.4; k++, y -= 0.44) for (const u of [-1, 1]) for (const v of [-1, 1]) {
        const long = k % 2 === 0, lx = long ? 0.62 : 0.36, lz = long ? 0.36 : 0.62, tone = 0.84 + 0.26 * b.random(), cx = x + (u > 0 ? c(y - 0.22) : a(y - 0.22)) + u * 0.03, cz = v * (w(y - 0.22) + 0.03);
        b.box("dressed", [cx - (u * lx) / 2, y - 0.215, cz - (v * lz) / 2], [lx, 0.425, lz], { bevel: 0.018, tint: [tone, tone * 0.985, tone * 0.95] });
      }
    }
    if (!end && deck(x) - high > 7) {
      const y = high + 0.7, p = 0.3, tw = c(y) - a(y) + p * 2, tz = w(y) * 2 + p * 2;
      b.box("wall", [x, (y + foot) / 2, 0], [tw, y - foot, tz], { bevel: 0.05, tint: [0.78, 0.8, 0.74], skip: small ? "" : "y-" });
      b.box("dressed", [x, y + 0.06, 0], [tw + 0.08, 0.2, tz + 0.08], { bevel: 0.07, tint: [0.9, 0.89, 0.85] });
    }
  }
  // The deck, its string course, and what keeps people from falling off.
  const first = from - 3.4, last = to + 3.4, xs = spread(first, last, 1.15), up = formationDepth(s);
  for (let i = 0; i + 1 < xs.length; i++) b.face("wall", [[xs[i], deck(xs[i]) - 0.01, half], [xs[i + 1], deck(xs[i + 1]) - 0.01, half], [xs[i + 1], deck(xs[i + 1]) - 0.01, -half], [xs[i], deck(xs[i]) - 0.01, -half]], undefined, [0.5, 0.5, 0.48]);
  for (const side of [1, -1] as const) {
    if (rubble) {
      // The bed lies between low kerbs. Slabs on corbels carry a light railing.
      wall(site, "wall", xs, deck, (x) => deck(x) + up - 0.28, side * (half - 0.02), side);
      wall(site, "wall", xs, deck, (x) => deck(x) + up - 0.28, side * (half - 0.38), -side as 1 | -1);
      course(site, xs, (x) => deck(x) + up - 0.2, side * (half - 0.02), 0.18, 0.86, 0.025);
      if (small) for (const x of spread(first, last, 0.62).slice(0, -1)) { const y = deck(x + 0.31) + up - 0.29, z0 = side * (half - 0.02); b.within(new THREE.Matrix4().makeBasis(V(0, 0, side), V(0, 1, 0), V(-side, 0, 0)).setPosition(x + 0.31, y, z0), () => b.plate("dressed", [[0, -0.3], [0.1, -0.26], [0.3, -0.08], [0.32, 0], [0, 0]], 0.2, { bevel: 0.015, tint: [0.88, 0.87, 0.83] })); }
      const post = spread(first + 0.3, last - 0.3, 2.1), rail = (x: number) => deck(x) + up - 0.11, z = side * (half + 0.26);
      for (const x of post) { b.box("iron", [x, rail(x) + 0.5, z], [0.045, 1, 0.045], { bevel: 0.004 }); if (small) { b.box("iron", [x, rail(x) + 0.015, z], [0.16, 0.03, 0.14], { bevel: 0.004 }); b.latheTo("iron", [x, rail(x) + 0.99, z], [x, rail(x) + 2, z], [[0.02, 0], [0.036, 0.03], [0.03, 0.06], [0, 0.075]], { sides: 8 }); } }
      for (let i = 0; i + 1 < post.length; i++) for (const y of [0.42, 0.98]) b.rod("iron", [post[i], rail(post[i]) + y, z], [post[i + 1], rail(post[i + 1]) + y, z], y > 0.9 ? 0.021 : 0.014, { sides: 6, open: true });
    } else {
      const high = up + 0.62, thickness = 0.42, z = side * (half - thickness / 2 + 0.04);
      course(site, xs, (x) => deck(x) + 0.02, side * (half - 0.08), 0.26, 0.6, 0.05);
      if (small) for (const x of spread(first, last, 0.5).slice(0, -1)) b.box("dressed", [x + 0.25, deck(x) - 0.2, side * (half + 0.07)], [0.24, 0.19, 0.2], { bevel: 0.02, tint: [0.86, 0.85, 0.81] });
      wall(site, "wall", xs, (x) => deck(x) + 0.1, (x) => deck(x) + high, z + (side * thickness) / 2, side);
      wall(site, "wall", xs, deck, (x) => deck(x) + high, z - (side * thickness) / 2, -side as 1 | -1);
      course(site, xs, (x) => deck(x) + high + 0.09, z, 0.2, thickness + 0.2, 0.045);
      for (const p of piers) {
        const pw = thick * 0.72, low = p.top + 0.02, top = deck(p.s) + high + 0.16;
        b.box("wall", [p.s, (low + top) / 2, side * (half + 0.02)], [pw, top - low, 0.56], { bevel: 0.03, tint: [0.93, 0.92, 0.88] });
        b.box("dressed", [p.s, top + 0.1, side * (half - 0.02)], [pw + 0.22, 0.24, 0.86], { bevel: 0.06, tint: [0.97, 0.96, 0.92] });
        b.box("dressed", [p.s, top + 0.27, side * (half - 0.02)], [pw - 0.05, 0.16, 0.62], { bevel: 0.07, tint: [0.94, 0.93, 0.89] });
      }
    }
  }
  return { piers, clear, room: rubble ? half - 0.4 : half - 0.42 };
}

/** Bents of round-edged timber, braced each way, storey upon storey. */
function trestle(site: Site, options: BridgeOptions): { piers: Pier[]; clear: number; room: number } {
  const { b, s, from, to, deck, land } = site, total = to - from, pitch0 = options.clear ?? 4.7, count = Math.max(1, Math.round(total / pitch0)), pitch = total / count, half = s.limits.gauge / 2, storey = 5.2, piers: Pier[] = [], rough = 0.009, small = b.detail > 1, r = b.random;
  // Sleepers of the open deck rest on stringers, stringers on caps.
  const tie = s.rail.high + s.sleeper.deep, string = 0.42, rail = (x: number) => deck(x) + formationDepth(s), capTop = (x: number) => rail(x) - tie - string, tone = (): Tint => { const k = 0.78 + 0.34 * r(); return [k, k * (0.95 + 0.05 * r()), k * (0.9 + 0.08 * r())]; };
  const beam = (role: Role, a: V3, c: V3, w: number, d: number, up?: V3) => b.beam(role, a, c, w, d, { rough: small ? rough : 0, tint: tone(), up });
  const bolt = (at: V3, way: V3) => { if (small) b.nut("rust", at, way, 0.03, 0.03); };
  const bents = Array.from({ length: count + 1 }, (_, i) => {
    const x = from + i * pitch, top = capTop(x) - 0.34, corners = [-3, -1.5, 0, 1.5, 3].map((z) => land(x, z)), low = Math.min(...corners), base = Math.max(...corners) + 0.12, high = Math.max(0.4, top - base), floors = Math.max(1, Math.round(high / storey)), lean = 1 / 5.5;
    piers.push({ s: x, high: deck(x) - land(x, 0), top, foot: low });
    const legs = [{ z: 1.42, k: lean }, { z: 0.5, k: 0.03 }, { z: -0.5, k: -0.03 }, { z: -1.42, k: -lean }], at = (l: { z: number; k: number }, y: number): V3 => [x, y, l.z + l.k * (top - y)], ys = Array.from({ length: floors + 1 }, (_, f) => top - (high * f) / floors);
    beam("timber", [x, top + 0.17, -1.95], [x, top + 0.17, 1.95], 0.34, 0.34);
    for (let f = 0; f < floors; f++) {
      const yt = ys[f] - (f ? 0.15 : 0), yb = ys[f + 1] + 0.15;
      for (const l of legs) beam("timber", at(l, yb), at(l, yt), 0.3, 0.3, [1, 0, 0]);
      const wide = Math.abs(at(legs[0], ys[f + 1])[2]) + 0.45;
      beam("timber", [x, ys[f + 1], -wide], [x, ys[f + 1], wide], 0.3, 0.3);
      // Crossed planks, one on each face of the bent.
      if (yt - yb > 1.2) for (const [d, e] of [[0.19, 1], [-0.19, -1]] as const) {
        const a = at(legs[0], yt - 0.18)[2] + 0.1, c = at(legs[0], yb + 0.12)[2] + 0.12;
        beam("plank", [x + d, yt - 0.15, e * a], [x + d, yb + 0.1, -e * c], 0.075, 0.24, [0, 1, 0]);
        for (const l of legs) { const t = (e * a - l.z) / (e * (a + c)), y = yt - 0.15 + (yb + 0.1 - yt + 0.15) * Math.min(0.96, Math.max(0.04, t)); bolt([x + d * 1.22, y, e * a + (-e * c - e * a) * ((yt - 0.15 - y) / (yt - yb - 0.25))], [Math.sign(d), 0, 0]); }
      }
    }
    // Every bent stands on blocks of stone.
    for (const l of legs) { const [, , z] = at(l, base), g = Math.min(land(x, z), base); b.box("dressed", [x, (base - 0.16 + g - 0.5) / 2, z], [0.85, Math.max(0.3, base - 0.16 - g + 0.5), 0.75], { bevel: 0.05, loose: 0.05, tint: [0.8, 0.8, 0.76] }); }
    return { x, top, ys, legs, at, floors, base };
  });
  for (let i = 0; i < count; i++) {
    const a = bents[i], c = bents[i + 1];
    for (const side of [1, -1]) {
      for (const [k, dz] of [-0.23, 0, 0.23].entries()) { const z = side * (half + 0.03) + dz; beam("timber", [a.x - (k % 2 ? 0.3 : 0), capTop(a.x) + string / 2, z], [c.x + (k % 2 ? 0.3 : 0), capTop(c.x) + string / 2, z], 0.21, string); }
      // Girts at each storey, and long braces in every other bay.
      const n = Math.min(a.floors, c.floors);
      for (let f = 1; f <= n; f++) {
        const p = a.at(a.legs[0], a.ys[f] + 0.27), q = c.at(c.legs[0], c.ys[f] + 0.27);
        if (f < n || Math.max(a.floors, c.floors) > n) beam("timber", [p[0], p[1], side * (p[2] - 0.26)], [q[0], q[1], side * (q[2] - 0.26)], 0.2, 0.22);
        if (i % 2 === 0 && a.ys[f - 1] - a.ys[f] > 1.6) { const u = a.at(a.legs[0], a.ys[f - 1] - 0.35), d = c.at(c.legs[0], c.ys[f] + 0.42); beam("plank", [u[0], u[1], side * (u[2] + 0.2)], [d[0], d[1], side * (d[2] + 0.2)], 0.075, 0.24, [0, 1, 0]); beam("plank", [c.x, c.at(c.legs[0], c.ys[f - 1] - 0.35)[1], side * (c.at(c.legs[0], c.ys[f - 1] - 0.35)[2] + 0.28)], [a.x, a.at(a.legs[0], a.ys[f] + 0.42)[1], side * (a.at(a.legs[0], a.ys[f] + 0.42)[2] + 0.28)], 0.075, 0.24, [0, 1, 0]); }
      }
    }
  }
  // Long ties, guard timbers outside the rails, and at each end a wall of planks that holds the bank.
  const ties = Math.round(total / 0.42);
  for (let i = 0; i <= ties; i++) { const x = from + (total * i) / ties, y = rail(x) - s.rail.high - s.sleeper.deep / 2, w = 1.62 + r() * 0.12; b.beam("timber", [x, y, -w], [x, y, w], 0.22, s.sleeper.deep, { rough: small ? 0.012 : 0, tint: tone(), up: [0, 1, 0] }); }
  const run = spread(from - 0.4, to + 0.4, 5.5);
  for (const side of [1, -1]) for (let i = 0; i + 1 < run.length; i++) { const y = (x: number) => rail(x) - s.rail.high + 0.08; beam("timber", [run[i], y(run[i]), side * 1.38], [run[i + 1] - 0.02, y(run[i + 1]), side * 1.38], 0.19, 0.18); bolt([run[i] + 0.3, y(run[i]) + 0.1, side * 1.38], [0, 1, 0]); }
  for (const [x, e] of [[from, -1], [to, 1]] as const) for (let k = 0; k < 6; k++) { const y = rail(x) - tie - 0.14 - k * 0.26; beam("plank", [x + e * 0.34, y, -2.5], [x + e * 0.34, y, 2.5], 0.1, 0.25); }
  return { piers, clear: pitch - 0.3, room: 1.6 };
}

/** A continuous concrete girder on slim piers with round ends. */
function girder(site: Site, options: BridgeOptions): { piers: Pier[]; clear: number; room: number } {
  const { b, s, from, to, deck, land, seed } = site, total = to - from, wish = options.clear ?? 27, count = Math.max(1, Math.round(total / wish)), pitch = total / count, half = s.formation + 0.65, piers: Pier[] = [], deep = (x: number) => { const t = ((x - from) / pitch) % 1, h = Math.cos(t * Math.PI * 2) * 0.5 + 0.5; return pitch * (0.05 + 0.034 * h ** 1.6); };
  const row = (x: number) => ({ p: V(x, deck(x), 0), right: V(0, 0, 1), up: V(0, 1, 0) }), xs = spread(from - 0.6, to + 0.6, b.detail > 1 ? 1.4 : 4), shade = (i: number, k: number): Tint => { const q = 0.84 + 0.2 * fbm(xs[i] * 0.4, k * 0.7, 3, seed, 3) - (k > 3 && k < 8 ? 0.1 : 0); return [q, q, q * 0.985]; };
  // Seen along the way: up the left side, over the deck, down the right, and back below.
  b.sweep("wall", xs.map(row), (i) => { const d = -deep(xs[i]), w = 1.7, e = half; return [[-w, d], [-w - 0.35, -0.62], [-e, -0.34], [-e, -0.02], [e, -0.02], [e, -0.34], [w + 0.35, -0.62], [w, d]]; }, { tint: shade });
  const up = formationDepth(s);
  for (const side of [1, -1] as const) {
    // Edge beams hold the bed. Outside them runs a walkway with a railing.
    const kerb: P2[] = side > 0 ? [[half - 0.86, -0.02], [half - 0.86, up - 0.18], [half - 0.64, up - 0.18], [half - 0.64, -0.02]] : [[-half + 0.64, -0.02], [-half + 0.64, up - 0.18], [-half + 0.86, up - 0.18], [-half + 0.86, -0.02]];
    b.sweep("dressed", xs.map(row), kerb, { tint: [0.96, 0.96, 0.94] });
    const edge: P2[] = side > 0 ? [[half - 0.04, -0.42], [half - 0.04, 0.22], [half + 0.16, 0.18], [half + 0.16, -0.46]] : [[-half - 0.16, -0.46], [-half - 0.16, 0.18], [-half + 0.04, 0.22], [-half + 0.04, -0.42]];
    b.sweep("dressed", xs.map(row), edge, { tint: [1.04, 1.04, 1.02] });
    const post = spread(from - 0.4, to + 0.4, 2), z = side * (half + 0.06);
    for (const x of post) b.box("rust", [x, deck(x) + 0.72, z], [0.05, 1.06, 0.035], { bevel: 0.004, tint: [0.9, 1.3, 1.6] });
    for (let i = 0; i + 1 < post.length; i++) for (const y of [0.5, 0.78, 1.24]) b.rod("rod", [post[i], deck(post[i]) + y, z], [post[i + 1], deck(post[i + 1]) + y, z], y > 1 ? 0.024 : 0.013, { sides: 6, open: true, tint: [0.8, 0.82, 0.84] });
  }
  for (let i = 0; i <= count; i++) {
    const x = from + i * pitch, end = i === 0 || i === count, top = deck(x) - deep(x), corners = [-2, 0, 2].map((z) => land(x, z)), low = Math.min(...corners);
    piers.push({ s: x, high: deck(x) - land(x, 0), top, foot: low });
    if (end) {
      const out = i ? 1 : -1;
      b.box("wall", [x + out * 1.1, (deck(x) + low - 1.5) / 2 - 0.02, 0], [2.4, deck(x) - low + 1.46, half * 2 - 0.3], { bevel: 0.05, tint: [0.95, 0.95, 0.93] });
      for (const side of [1, -1]) b.box("wall", [x + out * 3.4, (deck(x) + 0.2 + low - 1.5) / 2, side * (half - 0.1)], [5, deck(x) + 1.7 - low, 0.4], { bevel: 0.04, tint: [0.93, 0.93, 0.91] });
      continue;
    }
    const foot = low - 1.2, seat = top - 0.16, levels = [foot, ...spread(low, seat - 1.7, 3.5), seat - 1.1, seat - 0.45, seat], shape = (y: number): P2[] => { const near = Math.max(0, 1 - (seat - y) / 1.7), w = 1.5 + 0.55 * near * near + (seat - y) / 70, t = 0.52 + 0.12 * near * near + (seat - y) / 90, n = b.detail > 1 ? 7 : 3, out: P2[] = []; for (let k = 0; k <= n; k++) { const a = Math.PI / 2 - (Math.PI * k) / n; out.push([Math.sin(a) * t, w - t + Math.cos(a) * t]); } for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + (Math.PI * k) / n; out.push([Math.sin(a) * t, -w + t - Math.cos(a) * t]); } return out; };
    // The way of this sweep is up, with X to the right and Z as its up.
    b.sweep("wall", levels.map((y) => ({ p: V(x, y, 0), right: V(1, 0, 0), up: V(0, 0, 1) })), (k) => shape(levels[k]), { tint: (k, j) => { const q = 0.9 + 0.18 * fbm(j * 0.6, levels[k] * 0.15, x, seed + 3, 3) - 0.12 * Math.max(0, 1 - (levels[k] - low) / 1.5); return [q, q, q * 0.985]; }, turned: true });
    for (const z of [-1.2, 1.2]) { b.box("dressed", [x, seat + 0.03, z], [0.7, 0.06, 0.7], { bevel: 0.01 }); b.box("iron", [x, seat + 0.11, z], [0.5, 0.1, 0.5], { bevel: 0.01 }); }
  }
  return { piers, clear: pitch - 1.1, room: half - 0.86 };
}

/** Build a bridge under a stretch of a way. */
export function bridge(way: Way, from: number, to: number, ground: Ground, s: Style, finish: Finish, options: BridgeOptions = {}): Bridge {
  const seed = options.seed ?? 1, b = new Batch(s.span, `bridge/${seed}/${Math.round(from)}`, options.detail ?? 2), depth = formationDepth(s), site: Site = { b, s, from, to, seed, deck: (x) => way.at(x).p.y - depth, land: landOf(way, ground) };
  const made = (s.crossing === "masonry" ? masonry : s.crossing === "trestle" ? trestle : girder)(site, options), triangles = b.triangles;
  bend(b, way);
  return { object: b.build(finish, "bridge"), ...made, triangles, open: s.crossing === "trestle" };
}
