// Room for the trains, and feet on the ground.
import { expect, test } from "bun:test";
import * as THREE from "three";
import { bridge } from "../src/bridge.ts";
import { engineOf } from "../src/engines.ts";
import { flatWay } from "../src/points.ts";
import { lining, portal } from "../src/portal.ts";
import { levelCrossing, signal } from "../src/signals.ts";
import { coach } from "../src/stock.ts";
import { plain, type Style, styles } from "../src/styles.ts";
import { sleeperPlaces } from "../src/track.ts";
import { Nearest, type Way } from "../src/way.ts";
import { wires } from "../src/wires.ts";

/** Every corner of a model, instances and all. */
function corners(o: THREE.Object3D): THREE.Vector3[] {
  const out: THREE.Vector3[] = [], m = new THREE.Matrix4(); o.updateMatrixWorld(true);
  o.traverse((x) => { const i = x as THREE.InstancedMesh; if (!i.isMesh) return; const p = i.geometry.attributes.position; for (let k = 0; k < (i.isInstancedMesh ? i.count : 1); k++) { m.identity(); if (i.isInstancedMesh) i.getMatrixAt(k, m); m.premultiply(i.matrixWorld); for (let j = 0; j < p.count; j++) out.push(new THREE.Vector3().fromBufferAttribute(p, j).applyMatrix4(m)); } });
  return out;
}
/** What a style's own trains take up: half their width in each slice of 10 cm, from the rails up. */
const gauge = new Map(styles.map((s) => { const wide: number[] = new Array(80).fill(0); for (const v of [engineOf(s, plain(), { detail: 1 }), coach(s, plain(), { detail: 1 })]) v.object.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.attributes.position, x = m.geometry.index, q = [0, 1, 2].map(() => new THREE.Vector3()); v.object.updateMatrixWorld(true); for (let i = 0; i < (x?.count ?? p.count); i += 3) { q.forEach((c, k) => c.fromBufferAttribute(p, x ? x.getX(i + k) : i + k).applyMatrix4(m.matrixWorld)); const y0 = Math.min(...q.map((c) => c.y)), y1 = Math.max(...q.map((c) => c.y)), z = Math.max(...q.map((c) => Math.abs(c.z))); for (let k = Math.max(0, Math.floor(y0 * 10)); k <= Math.floor(y1 * 10); k++) wide[k] = Math.max(wide[k], z); } }); return [s.id, wide]; }));
function room(s: Style, way: Way, o: THREE.Object3D, spare: number) {
  const near = new Nearest(way), wide = gauge.get(s.id)!, bad: string[] = [];
  for (const p of corners(o)) { const at = near.find(p.x, p.z); if (!at) continue; const y = p.y - way.at(Math.max(0, Math.min(way.length - 1e-6, at.s))).p.y; const k = Math.floor((y - spare / 2) * 10); if (y > 0.35 && k < 80 && wide[k] && Math.abs(at.off) < wide[k] + spare / 2) bad.push(`${y.toFixed(2)} up, ${at.off.toFixed(2)} aside`); }
  return bad.slice(0, 3);
}
for (const s of styles) {
  const bend = flatWay([{ length: 20, k: 0 }, { length: 70, k: 1 / Math.max(150, s.limits.radius) }]), land = (x: number) => -14 + 13 * Math.abs(x / 45 - 1) ** 3;
  test(`${s.id}: trains have room on a bridge and in a tunnel, also on a curve`, () => {
    expect(room(s, bend, bridge(bend, 5, 85, land, s, plain(), {}).object, 0.15)).toEqual([]);
    expect(room(s, bend, lining(bend, 0, 90, s, plain()), 0.12)).toEqual([]);
    for (const dir of [1, -1] as const) expect(room(s, bend, portal(bend, 40, dir, s, plain()), 0.12)).toEqual([]);
  });
  test(`${s.id}: every pier of a bridge goes down to the land`, () => {
    const made = bridge(bend, 5, 85, land, s, plain(), {}), all = corners(made.object);
    expect(made.piers.length).toBeGreaterThan(2);
    for (const pier of made.piers) { const { p } = bend.at(pier.s); const under = all.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 4.5); expect(Math.min(...under.map((q) => q.y)), `pier at ${pier.s}`).toBeLessThan(land(p.x) + 0.05); }
  });
  test(`${s.id}: whole sleepers lie at an even distance over any length`, () => {
    for (let length = 6; length < 75; length += 1.7) { const at = sleeperPlaces(length, s), gaps = at.slice(1).map((x, i) => x - at[i]); expect(at[0]).toBeGreaterThan(0); expect(at.at(-1)!).toBeLessThan(length); expect(Math.max(...gaps)).toBeLessThan(s.sleeper.spacing * 1.2); expect(Math.min(...gaps)).toBeGreaterThan(s.sleeper.wide + 0.1); }
  });
  test(`${s.id}: a signal moves as its data says, and barriers bar the road when down and clear it when up`, () => {
    const g = signal(s, plain());
    for (const share of [0, 0.5, 1]) { g.set(share); for (const d of g.data) expect(g.object.getObjectByName(d.node)!.rotation[d.axis]).toBeCloseTo(d.radians * share, 6); }
    const c = levelCrossing(s, plain(), { wide: 5 }), poles = () => c.data.map((d) => corners(c.object.getObjectByName(d.node)!));
    c.set(1); for (const list of poles()) { const long = list.filter((p) => Math.abs(p.y - 0.98) < 0.4).map((p) => p.x); expect(Math.min(...long)).toBeLessThan(-2.4); expect(Math.max(...long)).toBeGreaterThan(2.4); }
    c.set(0); for (const list of poles()) expect(list.filter((p) => p.y > 0.2 && p.y < 4.2 && Math.abs(p.x) < 2.2).length).toBe(0);
    // Neither is ever in the way of a train.
    for (const share of [0, 0.3, 1]) { c.set(share); for (const list of poles()) for (const p of list) expect(Math.abs(p.z)).toBeGreaterThan(Math.max(...gauge.get(s.id)!) + 0.2); }
  });
}
test("the wire hangs over the track within the reach of a pantograph, and its masts stand clear", () => {
  const s = styles.find((q) => q.wires)!, way = flatWay([{ length: 160, k: 1 / 900 }]), made = wires(way, s, plain(), 2, 158, {});
  // The pantograph alone may touch the wire.
  expect(room(s, way, made.object, 0.1).filter((x) => Number.parseFloat(x) < 5.3)).toEqual([]);
});
