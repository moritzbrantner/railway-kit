// Overhead wire: masts beside the track, a contact wire that swings from side to side so that it wears a pantograph evenly,
// and a carrying wire above it that hangs in a parabola and holds it level with droppers.
import * as THREE from "three";
import { Batch, type Finish, V, type V3 } from "./mesh.ts";
import { matrixOf } from "./track.ts";
import type { Style } from "./styles.ts";
import type { Way } from "./way.ts";

export const WIRE = { height: 5.5, system: 1.4, stagger: 0.22 };
export type WireOptions = { /** Metres between masts. */ pitch?: number; side?: 1 | -1; /** No mast here, because a roof or a wall is in the way. */ hung?: (s: number) => boolean; seed?: number; detail?: number; /** Metres from the middle of the track to a mast. */ away?: number };
/** Contact wire at a place: metres above the rails, and to the right of the middle. */
export function contact(places: number[], s: number) { let i = 0; while (i < places.length - 2 && s > places[i + 1]) i++; const t = Math.max(0, Math.min(1, (s - places[i]) / (places[i + 1] - places[i]))), z = (k: number) => (k % 2 ? 1 : -1) * WIRE.stagger; return { y: WIRE.height, z: z(i) + (z(i + 1) - z(i)) * t }; }
export function wires(way: Way, s: Style, finish: Finish, from: number, to: number, options: WireOptions = {}): { object: THREE.Group; places: number[] } {
  const { pitch = 42, side = 1, hung = () => false, away = s.formation - 0.1 } = options, b = new Batch(s.span, `wires/${options.seed ?? 1}`, options.detail ?? 2), n = Math.max(1, Math.round((to - from) / pitch)), places = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n), top = WIRE.height + WIRE.system, tint = [0.62, 0.66, 0.66] as const;
  places.forEach((at, i) => {
    const f = way.at(at), z = (i % 2 ? 1 : -1) * WIRE.stagger;
    b.within(matrixOf(f), () => {
      if (hung(at)) { b.rod("rust", [0, top - 0.1, 0.5], [0, s.tunnel.high + 0.1, 0.5], 0.04, { tint }); b.rod("rust", [0, WIRE.height + 0.35, 0.5], [0, WIRE.height + 0.02, z], 0.018, { tint }); b.rod("rust", [0, top - 0.1, 0.5], [0, top, z], 0.02, { tint }); return; }
      const m = side * away, foot = -1.1, high = top + 0.75;
      // A rolled mast: two flanges and a web, on a block of concrete.
      b.box("dressed", [0, foot - 0.2, m], [0.7, 0.9, 0.7], { bevel: 0.04 });
      for (const x of [-0.1, 0.1]) b.box("paint", [x, (high + foot) / 2, m], [0.014, high - foot, 0.2], { bevel: 0, tint: s.colours.post });
      b.box("paint", [0, (high + foot) / 2, m], [0.2, high - foot, 0.012], { bevel: 0, tint: s.colours.post });
      b.box("paint", [0, high + 0.01, m], [0.24, 0.02, 0.24], { bevel: 0.004, tint: s.colours.post });
      const root = m - side * 0.12, knee: V3 = [0, top - 0.02, z], low: V3 = [0, WIRE.height + 0.32, root - side * 0.45];
      const insulator = (a: V3, c: V3) => b.latheTo("enamel", a, c, [[0.02, 0], [0.02, 0.03], ...Array.from({ length: 6 }, (_, k) => [[0.028, 0.045 + k * 0.05], [0.062, 0.06 + k * 0.05], [0.03, 0.08 + k * 0.05]] as [number, number][]).flat(), [0.022, 0.36], [0.022, 0.42]], { sides: 12, tint: [0.55, 0.25, 0.16] });
      const upper: V3 = [0, top + 0.12, root], strut: V3 = [0, WIRE.height + 0.18, root];
      insulator(upper, knee); insulator(strut, knee);
      b.rod("rod", [0, upper[1] + ((knee[1] - upper[1]) * 0.4) / Math.abs(z - root), root - side * 0.4], knee, 0.022);
      const l = Math.hypot(knee[1] - strut[1], z - root); b.rod("rod", [0, strut[1] + ((knee[1] - strut[1]) * 0.4) / l, root + ((z - root) * 0.4) / l], knee, 0.03);
      // The registration arm pulls the contact wire to its side.
      b.rod("rod", [0, strut[1] + (knee[1] - strut[1]) * 0.2, low[2]], [0, WIRE.height + 0.3, z - side * 0.75], 0.02);
      b.tube("rod", [[0, WIRE.height + 0.3, z - side * 0.7], [0, WIRE.height + 0.16, z - side * 0.55], [0, WIRE.height + 0.02, z]], 0.012, { bend: 0.15 });
      b.box("rust", [0, top - 0.01, z], [0.09, 0.07, 0.05], { bevel: 0.01 });
    });
  });
  for (let i = 0; i < n; i++) {
    const a = places[i], c = places[i + 1], steps = 14, at = (t: number, y: number, ) => { const f = way.at(a + (c - a) * t), z = contact(places, a + (c - a) * t).z; return f.p.addScaledVector(f.up, y).addScaledVector(f.right, z).toArray() as V3; }, sag = (t: number) => top - WIRE.system * 0.62 * 4 * t * (1 - t);
    // Wires hang straight between masts, not along the curve.
    const p0 = V(...at(0, 0)), p1 = V(...at(1, 0)), up0 = way.at(a).up, up1 = way.at(c).up, on = (t: number, y: number): V3 => { const p = p0.clone().lerp(p1, t), u = up0.clone().lerp(up1, t).normalize(); p.y = V(...at(t, 0)).y; return p.addScaledVector(u, y).toArray() as V3; };
    b.tube("copper", Array.from({ length: steps + 1 }, (_, k) => on(k / steps, WIRE.height)), 0.0085, { sides: 5, tint: [0.75, 0.7, 0.65] });
    b.tube("rust", Array.from({ length: steps + 1 }, (_, k) => on(k / steps, sag(k / steps))), 0.0085, { sides: 5, tint: [0.7, 0.8, 0.8] });
    for (let k = 1; k < steps - 1; k += 1) { const t = (k + 0.5) / steps; b.tube("rust", [on(t, WIRE.height), on(t, sag(t))], 0.0045, { sides: 4, tint: [0.7, 0.8, 0.8] }); }
  }
  return { object: b.build(finish, "wires"), places };
}
