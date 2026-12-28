import { expect, test } from "bun:test";
import * as THREE from "three";
import { line } from "../src/line.ts";
import { styles } from "../src/styles.ts";
import { drawn, place, run, type VehicleSpec } from "../src/train.ts";

const wagon: VehicleSpec = { length: 9, tonnes: 20, trucks: [{ at: 2.8, axles: [0.8, -0.8], radius: 0.42 }, { at: -2.8, axles: [0.8, -0.8], radius: 0.42 }], carries: [0, 1] }, engine: VehicleSpec = { ...wagon, tonnes: 60 };
const s = styles[0], l = line([{ x: 0, z: 0 }, { x: 220, z: 0, radius: 100 }, { x: 260, z: 200 }], s.limits, { profile: [{ s: 0, y: 0 }, { s: 380, y: 8 }] });

test("every axle of a bogie stands on the track, also in a tight curve", () => {
  for (let at = 20; at < l.length - 20; at += 3.7) {
    const p = place(l, wagon, at);
    p.trucks.forEach((f, i) => wagon.trucks[i].axles.forEach((a) => {
      const q = f.p.clone().addScaledVector(f.ahead, a); let near = Infinity;
      for (let u = at - 6; u < at + 6; u += 0.02) near = Math.min(near, l.at(u).p.distanceTo(q));
      expect(near).toBeLessThan(0.0125);
    }));
    // The body rests on both pivots.
    for (const [i, t] of wagon.trucks.entries()) expect(p.body.p.clone().addScaledVector(p.body.ahead, t.at).distanceTo(p.trucks[i].p)).toBeLessThan(0.004);
  }
});
test("bogies turn into a curve further than the body does", () => {
  const at = l.length / 2, p = place(l, wagon, at), turn = (a: THREE.Vector3, b: THREE.Vector3) => Math.asin(a.x * b.z - a.z * b.x);
  expect(Math.abs(l.curvature(at))).toBeCloseTo(0.01, 4);
  expect(turn(p.trucks[1].ahead, p.trucks[0].ahead)).toBeCloseTo(5.6 * l.curvature(at), 3);
});
test("a wheel rolls without slipping: the mark that touches the rail stands still", () => {
  const r = 0.42, e = 1e-4, mark = (rolled: number, at: number) => { const f = l.at(rolled), a = (rolled - at) / r; return f.p.addScaledVector(f.up, r).addScaledVector(f.ahead, -Math.sin(a) * r).addScaledVector(f.up, -Math.cos(a) * r); };
  for (const at of [30, 120, 200]) expect(mark(at + e, at).distanceTo(mark(at - e, at)) / (2 * e)).toBeLessThan(0.005);
});
const specs = [engine, ...Array.from({ length: 7 }, () => wagon)];
test("a train starts wagon by wagon and closes up when it brakes", () => {
  const slack = 0.08, o = run({ specs, slack, start: 0, pull: (t) => (t < 14 ? 60000 : 0), brake: (t) => (t > 16 ? 700 : 0), seconds: 30 });
  const starts = specs.map((_, i) => { let t = 0; while (t < 14 && o.speeds(t)[i] < 0.02) t += 0.01; return t; });
  for (let i = 1; i < starts.length; i++) expect(starts[i]).toBeGreaterThan(starts[i - 1]);
  // Under way all couplings are drawn tight, and each pulls no more than the one before it.
  const f = o.forces(13), g = o.gaps(13);
  for (let i = 0; i < f.length; i++) { expect(g[i]).toBeGreaterThan(slack - 1e-3); expect(f[i]).toBeGreaterThan(0); if (i) expect(f[i]).toBeLessThan(f[i - 1]); }
  for (let t = 0; t < 30; t += 0.05) for (const q of o.gaps(t)) { expect(q).toBeGreaterThan(-0.05); expect(q).toBeLessThan(slack + 0.05); }
  expect(Math.max(...o.speeds(30).map(Math.abs))).toBe(0);
});
test("couplings neither make nor lose momentum", () => {
  const o = run({ specs, slack: 0.1, start: 0, pull: (t) => (t < 4 ? 80000 : 0), resistance: 0, seconds: 12 }), momentum = (t: number) => o.speeds(t).reduce((n, v, i) => n + v * specs[i].tonnes * 1000, 0);
  expect(momentum(4.1) / (80000 * 4)).toBeCloseTo(1, 2);
  expect(momentum(12) / momentum(4.1)).toBeCloseTo(1, 6);
});
test("the same time gives the same train, in any order of asking", () => {
  const make = () => run({ specs, slack: 0.08, start: 0, pull: () => 50000, seconds: 10 }), a = make(), b = make();
  const late = a.at(9.3), early = a.at(1.2);
  expect(b.at(1.2)).toEqual(early);
  expect(b.at(9.3)).toEqual(late);
  expect(drawn(specs, 0.08, 0)).toHaveLength(8);
});
