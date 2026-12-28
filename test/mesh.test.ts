import { expect, test } from "bun:test";
import * as THREE from "three";
import { Batch, circle, plain as _plain, V } from "./tools.ts";
import { styles } from "../src/styles.ts";

const shapes: Record<string, (b: Batch) => void> = {
  box: (b) => b.box("iron", [1, 2, 3], [1, 0.5, 2]),
  beam: (b) => b.beam("timber", [0, 0, 0], [1, 2, 1], 0.2, 0.3, { rough: 0.01 }),
  lathe: (b) => b.lathe("brass", [[0, 0], [0.4, 0], [0.5, 0.1], [0.5, 0.8], [0.2, 1], [0, 1]]),
  rod: (b) => b.rod("rod", [0, 0, 0], [1, 1, 0], 0.05),
  plate: (b) => b.plate("paint", [[0, 0], [2, 0], [2, 1], [0, 1]], 0.1, { holes: [circle(0.2, 12, [1, 0.5])] }),
  sweep: (b) => b.sweep("rail", [0, 1, 2].map((x) => ({ p: V(x, 0, 0), right: V(0, 0, 1), up: V(0, 1, 0) })), [[-0.5, 0], [-0.5, 1], [0.5, 1], [0.5, 0]]),
  mirrored: (b) => b.within(new THREE.Matrix4().makeScale(1, 1, -1), () => b.box("iron", [0, 0, 1], [1, 1, 1])),
};
test("every shape is closed, faces outwards and is shaded the way it faces", () => {
  for (const [name, make] of Object.entries(shapes)) {
    const b = new Batch(styles[0].span);
    make(b);
    const g = b.geometry([...b.parts.keys()][0]), p = g.attributes.position, n = g.attributes.normal, index = g.index!;
    const [u, v, w] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], edges = new Map<string, number>(), key = (q: THREE.Vector3) => q.toArray().map((c) => Math.round(c * 1e4)).join();
    let volume = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [a, c, d] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      u.fromBufferAttribute(p, a); v.fromBufferAttribute(p, c); w.fromBufferAttribute(p, d);
      volume += u.dot(v.clone().cross(w)) / 6;
      const out = v.clone().sub(u).cross(w.clone().sub(u));
      if (out.length() > 1e-9) expect(out.normalize().dot(V(0, 0, 0).fromBufferAttribute(n, a)), name).toBeGreaterThan(0.2);
      const k = [key(u), key(v), key(w)];
      for (let e = 0; e < 3; e++) { const [f, t] = [k[e], k[(e + 1) % 3]]; if (f === t) continue; edges.set(`${f}>${t}`, (edges.get(`${f}>${t}`) ?? 0) + 1); edges.set(`${t}>${f}`, (edges.get(`${t}>${f}`) ?? 0) - 1); }
    }
    expect(volume, name).toBeGreaterThan(0);
    expect([...edges.values()].filter((e) => e !== 0).length, `${name} has open edges`).toBe(0);
  }
});
