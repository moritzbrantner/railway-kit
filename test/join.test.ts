import { expect, test } from "bun:test";
import * as THREE from "three";
import { join } from "../src/join.ts";
import { layStation, station } from "../src/station.ts";
import { plain, styles } from "../src/styles.ts";

const count = (o: THREE.Object3D) => { let draws = 0, area = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), box = new THREE.Box3(); o.updateMatrixWorld(true); o.traverse((x) => { const mesh = x as THREE.InstancedMesh; if (!mesh.isMesh) return; draws++; const g = mesh.geometry, p = g.attributes.position, n = g.index?.count ?? p.count; for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) { m.identity(); if (mesh.isInstancedMesh) mesh.getMatrixAt(k, m); m.premultiply(mesh.matrixWorld); for (let i = 0; i < n; i += 3) { const at = (v: THREE.Vector3, j: number) => v.fromBufferAttribute(p, g.index ? g.index.getX(j) : j).applyMatrix4(m); at(a, i); at(b, i + 1); at(c, i + 2); box.expandByPoint(a); area += b.sub(a).cross(c.sub(a)).length() / 2; } } }); return { draws, area, box }; };
test("a joined station looks the same with far fewer draws, and its blades still move", () => {
  const s = styles[0], laid = layStation(station(s, { line: 20, platform: 20 }), s, plain(), { detail: 1, stones: 1 }), before = count(laid.object), blades = Object.values(laid.points).flatMap((p) => p.blades), one = join(laid.object, [...blades, "stretcher"]), after = count(one);
  expect(after.area / before.area).toBeCloseTo(1, 4);
  expect(after.box.min.distanceTo(before.box.min)).toBeLessThan(1e-3); expect(after.box.max.distanceTo(before.box.max)).toBeLessThan(1e-3);
  expect(after.draws).toBeLessThan(before.draws * 0.5);
  laid.points.pw.set(1); expect(count(one).area / before.area).toBeCloseTo(1, 4);
});
