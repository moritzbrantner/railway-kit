import { expect, test } from "bun:test";
import * as THREE from "three";
import { engineOf } from "../src/engines.ts";
import { flatWay } from "../src/points.ts";
import { coach, type Vehicle, wagon } from "../src/stock.ts";
import { plain, styles } from "../src/styles.ts";

const straight = flatWay([{ length: 200, k: 0 }]), box = (o: THREE.Object3D) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o, true); };
const find = (v: Vehicle, name: string) => { let hit: THREE.Object3D | undefined; v.object.traverse((o) => { if (o.name === name) hit = o; }); if (!hit) throw new Error(`No ${name}`); return hit; };
for (const s of styles) {
  const e = engineOf(s, plain()), rest: Vehicle[] = [...(e.tender ? [e.tender] : []), coach(s, plain()), wagon(s, plain(), "coal"), wagon(s, plain(), "van"), wagon(s, plain(), "flat")];
  test(`${s.id}: every vehicle stands with its treads on the rails and keeps to the loading gauge`, () => {
    for (const v of [e, ...rest]) {
      v.put(straight, 100);
      const b = box(v.object), high = s.wires ? 5.52 : s.tunnel.high;
      // The flange is the lowest thing, three centimetres under the rail's top.
      expect(b.min.y).toBeGreaterThan(-0.035);
      expect(b.min.y).toBeLessThan(-0.02);
      expect(b.max.y).toBeLessThan(high);
      expect(Math.max(b.max.z, -b.min.z)).toBeLessThan(s.tunnel.half - 0.15);
      // Its couplers reach just as far as its length says, so that a train closes up.
      // The hanging link alone may stand out, because it hooks into the next vehicle.
      expect(Math.abs(b.max.x - 100 - v.spec.length / 2)).toBeLessThan(0.08);
      if (v !== e || !e.tender) expect(Math.abs(100 - b.min.x - v.spec.length / 2)).toBeLessThan(0.08);
      expect(v.triangles).toBeGreaterThan(4000);
    }
  });
  if (!s.wires) test(`${s.id}: rods, pins and wheels stay together at every place`, () => {
    const gear = e.gear!, R = gear.spec.wheel, driven = e.nodes.axles.map((n) => find(e, n)), pin = new THREE.Vector3(), at = new THREE.Vector3();
    for (let m = 0; m < 7; m += 0.37) {
      e.put(straight, 60 + m, { from: 60 });
      e.object.updateMatrixWorld(true);
      for (const [side, z] of [["right", 1], ["left", -1]] as const) {
        const rod = find(e, `coupling-rod-${side}`), main = find(e, `main-rod-${side}`), cross = find(e, `crosshead-${side}`), phase = z > 0 ? 0 : Math.PI / 2;
        rod.getWorldPosition(at);
        // Some coupled wheel carries its pin exactly where the rod begins.
        let near = Infinity;
        for (const w of driven) { pin.set(Math.cos(phase) * gear.spec.crank, Math.sin(phase) * gear.spec.crank, 0).applyMatrix4(w.matrixWorld); near = Math.min(near, Math.hypot(pin.x - at.x, pin.y - at.y)); }
        expect(near).toBeLessThan(1e-4);
        const far = new THREE.Vector3(gear.spec.rod, 0, 0).applyMatrix4(main.matrixWorld), c = cross.getWorldPosition(new THREE.Vector3());
        expect(Math.hypot(far.x - c.x, far.y - c.y)).toBeLessThan(1e-4);
      }
    }
    expect(R).toBeGreaterThan(0.4);
  });
}
