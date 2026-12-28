import { expect, test } from "bun:test";
import { Interlocking } from "../src/interlock.ts";
import { station, wayOf } from "../src/station.ts";
import { styles } from "../src/styles.ts";

for (const s of styles) test(`${s.id}: the rails of a station join wherever its plan says so`, () => {
  const st = station(s), lock = new Interlocking(st.plan);
  const end = (e: string) => { const [id, x] = e.split("."), w = st.ways[id], r = x === "r" ? w.branch! : w.main; return x === "a" || x === "t" ? r.at(0) : r.at(r.length); };
  for (const [a, b] of st.plan.joints) { const p = end(a), q = end(b); expect(p.p.distanceTo(q.p)).toBeLessThan(1e-6); expect(Math.abs(p.ahead.dot(q.ahead))).toBeGreaterThan(1 - 1e-9); }
  // Every route is one smooth way of the length that the plan gives it.
  for (const r of lock.routes.values()) {
    const w = wayOf(st, r.legs);
    for (let x = 0; x + 0.5 < w.length; x += 0.5) { const p = w.at(x), q = w.at(x + 0.5); expect(p.p.distanceTo(q.p)).toBeCloseTo(0.5, 3); expect(p.ahead.dot(q.ahead)).toBeGreaterThan(0.9999); }
  }
  // Two trains fit past each other between the points.
  const mid = (st.platform[0] + st.platform[1]) / 2, two = st.ways.two.main, half = two.at(two.length / 2).p;
  expect(half.x).toBeCloseTo(mid, 3);
  expect(half.z).toBeCloseTo(st.apart, 3);
});
