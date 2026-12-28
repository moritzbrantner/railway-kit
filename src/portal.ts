// Tunnel mouths and linings. The wall of a portal has the outline of the cutting that leads to it, so it closes the end of
// the cutting whatever its depth is.
import * as THREE from "three";
import { Batch, type Finish, type P2, times, type Tint, V, type V3 } from "./mesh.ts";
import { fbm } from "./noise.ts";
import type { Role, Style } from "./styles.ts";
import { rowsOf } from "./track.ts";
import { formationDepth, portalTop, REST } from "./works.ts";
import type { Way } from "./way.ts";

/** The clear opening over the rails, from the left foot over the crown to the right foot. */
export function bore(s: Style, detail = 2): P2[] {
  const { half, high } = s.tunnel, foot = -formationDepth(s) - 0.05;
  if (s.portal === "timber") return [[-half, foot], [-half + 0.18, high - 1.15], [-half * 0.45, high], [half * 0.45, high], [half - 0.18, high - 1.15], [half, foot]];
  const n = detail > 1 ? 18 : 8;
  return [[-half, foot], ...Array.from({ length: n + 1 }, (_, i): P2 => { const a = Math.PI * (1 - i / n); return [Math.cos(a) * half, high - half + Math.sin(a) * half]; }), [half, foot]];
}
const tone = (b: Batch, low = 0.84, more = 0.24): Tint => { const t = low + more * b.random(); return [t, t * 0.985, t * 0.95]; };

/** A portal about its own mouth: X runs into the hill, Y is zero at the rails' tops. */
function face(b: Batch, s: Style, seed: number) {
  const { half, high } = s.tunnel, depth = formationDepth(s), top = portalTop(s), foot = -depth - 1, hole = bore(s, b.detail), side = (y: number) => s.formation + 1.2 + Math.max(0, y + depth) / REST.cut + 0.7, small = b.detail > 1, wide = side(top), role: Role = "wall", S = b.span[role];
  // The wall, in upright strips that leave the opening out.
  const arch = (z: number) => { const a = Math.abs(z); if (a >= half) return foot; for (let i = 0; i + 1 < hole.length; i++) { const [p, q] = [hole[i], hole[i + 1]]; if (q[0] - p[0] > 1e-6 && z >= p[0] - 1e-9 && z <= q[0] + 1e-9) return p[1] + ((q[1] - p[1]) * (z - p[0])) / (q[0] - p[0]); } return high; };
  const low = (z: number) => (Math.abs(z) < half ? arch(z) : Math.max(foot, Math.min(top - 0.05, -depth + (Math.abs(z) - s.formation - 1.9) * REST.cut - 0.6)));
  if (s.portal !== "timber") {
    const zs = [...new Set([...hole.slice(1, -1).map((p) => p[0]), ...[1, -1].flatMap((e) => Array.from({ length: 9 }, (_, i) => e * (half + ((wide - half) * i) / 8)))])].sort((a, c) => a - c);
    for (let i = 0; i + 1 < zs.length; i++) {
      const [z0, z1] = [zs[i], zs[i + 1]], m = (z0 + z1) / 2, inner = Math.abs(m) < half, l0 = inner ? arch(z0) : Math.min(low(z0 === Math.sign(z0) * half ? z0 * 1.0001 : z0), top), l1 = inner ? arch(z1) : Math.min(low(z1 === Math.sign(z1) * half ? z1 * 1.0001 : z1), top), n = 5;
      for (let k = 0; k < n; k++) { const at = (z: number, l: number, t: number): V3 => [0, l + (top - l) * t, z], loop = [at(z0, l0, k / n), at(z1, l1, k / n), at(z1, l1, (k + 1) / n), at(z0, l0, (k + 1) / n)]; b.face(role, loop, loop.map(([, y, z]): P2 => [z / S, y / S]), loop.map(([, y, z]): Tint => { const soot = Math.exp(-((z / 1.2) ** 2)) * Math.max(0, 1 - (y - high) / 1.8) * 0.45 * (s.wires ? 0.2 : 1), q = 0.74 + 0.34 * fbm(z * 0.35, y * 0.3, 1, seed, 3) + 0.12 * fbm(z * 1.8, y * 0.1, 4, seed, 2) - soot; return [q, q * 0.99, q * 0.96]; })); }
    }
    // Stones of the arch and of its jambs.
    const R = half, y0 = high - half, ring = s.portal === "concrete" ? 0.45 : 0.62, N = Math.max(11, Math.round((Math.PI * R) / 0.52) | 1), out = -0.1;
    const wedge = (outline: P2[], thick: number, proud: number) => b.within(new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)).setPosition(-proud, 0, 0), () => b.plate("dressed", outline, thick, { back: false, bevel: 0.025, tint: s.portal === "concrete" ? [0.98, 0.98, 0.96] : tone(b) }));
    if (s.portal === "concrete") {
      // A smooth collar that stands out of the wall and leans back at the top.
      const rows = [{ x: 0.2, k: 0 }, { x: -1.9, k: 1 }];
      const ringOf = (r: number): P2[] => [[-r, -depth], ...Array.from({ length: 25 }, (_, i): P2 => { const a = Math.PI * (1 - i / 24); return [Math.cos(a) * r, y0 + Math.sin(a) * r]; }), [r, -depth]], inner = ringOf(R), outer = ringOf(R + ring);
      const lean = (y: number, x: number) => (x < 0 ? x + Math.max(0, y + depth) * 0.16 : x), role2: Role = "dressed", w = b.span[role2];
      for (let i = 0; i + 1 < inner.length; i++) for (const [list, flip] of [[outer, false], [inner, true]] as const) { const [p, q] = [list[i], list[i + 1]], loop: V3[] = [[lean(p[1], rows[1].x), p[1], p[0]], [lean(q[1], rows[1].x), q[1], q[0]], [rows[0].x, q[1], q[0]], [rows[0].x, p[1], p[0]]]; if (!flip) loop.reverse(); b.face(role2, loop, loop.map(([x, y, z]): P2 => [x / w, (Math.abs(y) > y0 ? z : y) / w]), flip ? [0.6, 0.6, 0.59] : [1, 1, 0.98]); }
      for (let i = 0; i + 1 < inner.length; i++) { const loop: V3[] = [inner[i], inner[i + 1], outer[i + 1], outer[i]].map(([z, y]): V3 => [lean(y, rows[1].x), y, z]); b.face(role2, loop, undefined, [1.06, 1.06, 1.04]); }
    } else {
      for (let k = 0; k < N; k++) { const a0 = Math.PI * (1 - k / N) - 0.003, a1 = Math.PI * (1 - (k + 1) / N) + 0.003, key = k === (N - 1) / 2, r = R + ring * (key ? 1.35 : k % 2 ? 1 : 1.14), at = (d: number, a: number): P2 => [Math.cos(a) * d, y0 + Math.sin(a) * d]; wedge([at(R, a0), at(r, a0), at(r, a1), at(R, a1)], 0.5, key ? -0.02 : out + 0.2 - 0.12); }
      for (const e of [-1, 1]) for (let y = -depth - 0.3, k = 0; y < y0 - 0.05; y += 0.42, k++) { const w = k % 2 ? ring : ring * 1.45, h = Math.min(0.41, y0 - y); b.box("dressed", [0.12, y + h / 2, e * (R + w / 2)], [0.44, h - 0.01, w], { bevel: 0.025, tint: tone(b) }); }
      if (s.portal === "stone") for (const e of [-1, 1]) {
        const z = e * (R + 1.75);
        b.box("wall", [0.02, (top - depth - 1.2) / 2 - 0.3, z], [0.7, top + depth - 0.1, 0.95], { bevel: 0.03 });
        b.box("dressed", [0.02, -depth + 0.35, z], [0.9, 0.8, 1.2], { bevel: 0.06, tint: tone(b) });
        b.box("dressed", [0.02, top - 0.42, z], [0.95, 0.3, 1.25], { bevel: 0.06, tint: tone(b) });
      } else for (const e of [-1, 1]) b.within(new THREE.Matrix4().makeTranslation(0, 0, e * (R + 1.7)), () => b.plate(role, [[0.1, -depth - 0.6], [0.1, top - 1.1], [-0.12, top - 1.25], [-0.75, -depth - 0.6]], 0.9, { bevel: 0.04, tint: [0.92, 0.91, 0.87] }));
    }
    // A moulding, and a coping of heavy stones that the hill lies against.
    const stones = Math.round((wide * 2) / 1.1), band = s.portal === "concrete" ? 0.12 : 0.24;
    for (let i = 0; i < stones; i++) {
      const z = -wide + (wide * 2 * (i + 0.5)) / stones, w = (wide * 2) / stones - 0.012;
      if (s.portal !== "concrete") b.box("dressed", [0, top - 0.95, z], [0.36, band, w], { bevel: 0.05, tint: tone(b) });
      b.box("dressed", [0.4, top + 0.1, z], [1.25, 0.24, w], { bevel: 0.05, tint: tone(b) });
      if (small && s.portal === "stone") b.box("dressed", [-0.12, top - 1.14, z], [0.2, 0.16, 0.24], { bevel: 0.02, tint: tone(b) });
    }
    for (const e of [-1, 1]) b.box("dressed", [0.35, top + 0.2, e * wide], [1.35, 0.45, 0.9], { bevel: 0.06, tint: tone(b) });
  } else {
    // Sets of round-edged timber, and a crib of logs that keeps the hill back.
    for (const x of [-1.5, -0.35, 0.8]) frame(b, s, x);
    const logs = Math.ceil((top + depth) / 0.33);
    for (let k = 0; k < logs; k++) { const y = -depth + 0.1 + k * 0.33, w = side(y) - 0.1, r = 0.155 + 0.02 * b.random(), at = Math.abs(y) < 99 ? half + 0.24 : 0; const t = tone(b, 0.75, 0.35); if (y < high + 0.35) for (const e of [-1, 1]) b.rod("timber", [0.25, y, e * at], [0.25, y, e * w], r, { sides: 9, tint: t }); else b.rod("timber", [0.25, y, -w], [0.25, y, w], r, { sides: 9, tint: t }); }
    for (let i = 0; i < 9; i++) { const u = i / 8, z = (u * 2 - 1) * (half + 0.15), y = high + 0.32 - Math.max(0, Math.abs(z) - half * 0.45) * 0.9; b.beam("plank", [-1.75, y + 0.04, z], [1, y + 0.04, z], 0.5, 0.07, { rough: 0.006, tint: tone(b, 0.7, 0.3), up: [0, 1, 0] }); }
  }
}
/** One set of timber: two posts that lean in, and three pieces over them. */
function frame(b: Batch, s: Style, x: number) {
  const line = bore(s, 1).map(([z, y]): V3 => [x, y, z]), push = (p: V3): V3 => { const l = Math.hypot(p[2], Math.max(0, p[1] - 1.5)) || 1; return [x, p[1] + (Math.max(0, p[1] - 1.5) / l) * 0.16, p[2] + (p[2] / l) * 0.16]; }, pts = line.map(push);
  for (let i = 0; i + 1 < pts.length; i++) b.beam("timber", pts[i], pts[i + 1], 0.3, 0.3, { rough: b.detail > 1 ? 0.012 : 0, tint: tone(b, 0.78, 0.3), up: [1, 0, 0] });
}

/** A portal at one mouth of a tunnel. */
export function portal(way: Way, at: number, dir: 1 | -1, s: Style, finish: Finish, options: { seed?: number; detail?: number } = {}): THREE.Group {
  const seed = options.seed ?? 1, b = new Batch(s.span, `portal/${seed}/${Math.round(at)}`, options.detail ?? 2), { p, ahead } = way.at(at), a = V(ahead.x, 0, ahead.z).normalize().multiplyScalar(dir);
  b.within(new THREE.Matrix4().makeBasis(a, V(0, 1, 0), V(-a.z, 0, a.x)).setPosition(p), () => face(b, s, seed));
  return b.build(finish, "portal");
}
/** The inside of a tunnel. It grows dark away from its mouths. `ends` says which of them are open. */
export function lining(way: Way, from: number, to: number, s: Style, finish: Finish, options: { ends?: [boolean, boolean]; detail?: number; seed?: number } = {}): THREE.Group {
  const { ends = [true, true], detail = 2, seed = 1 } = options, b = new Batch(s.span, `lining/${seed}/${from}`, detail), rows = rowsOf(way, () => 0, from, to, 2).map(({ p, right }) => { const l = Math.hypot(right.x, right.z); return { p, right: V(right.x / l, 0, right.z / l), up: V(0, 1, 0) }; }), hole = bore(s, detail), run = (to - from) / (rows.length - 1);
  const light = (i: number) => { const d = Math.min(ends[0] ? i * run : 999, ends[1] ? to - from - i * run : 999); return 0.05 + 0.75 * Math.exp(-d / 7); };
  // Read from right to left the section faces inwards.
  b.sweep(s.portal === "timber" ? "plank" : s.portal === "stone" ? "brick" : "wall", rows, [...hole].reverse(), { closed: false, turned: true, tint: (i, k) => { const q = light(i) * (0.8 + 0.4 * fbm(i * 0.5, k * 0.5, 2, seed, 3)); return [q, q * 0.98, q * 0.95]; } });
  if (s.portal === "timber") rows.forEach((r, i) => { if (i % 1 === 0 && i > 0 && i * run < 30) { const m = new THREE.Matrix4().makeBasis(V(r.right.z, 0, -r.right.x), V(0, 1, 0), r.right).setPosition(r.p); const before = b.tint; b.tint = times([1, 1, 1], Math.min(1, light(i) + 0.05)); b.within(m, () => frame(b, s, 0)); b.tint = before; } });
  return b.build(finish, "lining");
}
