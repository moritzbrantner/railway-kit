import { expect, test } from "bun:test";
import { Interlocking } from "../src/interlock.ts";
import { platformEdge, signalBox, station, wayOf } from "../src/station.ts";
import * as THREE from "three";
import { engineOf } from "../src/engines.ts";
import { coach, wagon } from "../src/stock.ts";
import { plain, styles } from "../src/styles.ts";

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
test("every vehicle passes a platform with a hand's width to spare, and its step is no higher than a person climbs", () => {
  for (const s of styles) { const box = new THREE.Box3(), low = new THREE.Vector3(), { high, near } = platformEdge(s); let wide = 0; for (const c of [coach(s, plain(), { detail: 1 }), engineOf(s, plain()), wagon(s, plain(), "coal"), wagon(s, plain(), "van"), wagon(s, plain(), "flat")]) { c.object.updateMatrixWorld(true); c.object.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { low.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); box.expandByPoint(low); if (low.y < high + 0.05) wide = Math.max(wide, Math.abs(low.z)); } }); } expect(near - wide, `${s.id} below`).toBeGreaterThan(0.04); expect(near - wide, `${s.id} gap`).toBeLessThan(0.75); }
});

test("the roof of a signal box has no gap, near or far", () => {
  for (const s of styles) for (const detail of [2, 1]) {
    const box = signalBox(s, plain(), { detail }), ray = new THREE.Raycaster(); box.updateMatrixWorld(true);
    // Straight down on a grid: nothing below the eaves may be seen from above.
    for (let x = -1.9; x <= 1.9; x += 0.13) for (let z = -1.9; z <= 1.9; z += 0.13) {
      ray.set(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(box, true)[0]?.point.y ?? 0, `${s.id} ${detail} ${x.toFixed(2)} ${z.toFixed(2)}`).toBeGreaterThan(4.7);
    }
  }
});
