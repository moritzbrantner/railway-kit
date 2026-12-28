import { expect, test } from "bun:test";
import * as THREE from "three";
import { piecesOf } from "../src/pieces.ts";
import { plain, styles } from "../src/styles.ts";

for (const s of styles) {
  const all = [...piecesOf(s, plain())], by = (k: string) => all.find((p) => p.key === `${s.id}-${k}`)!;
  test(`${s.id}: every clip moves nodes that are in its piece and that a game may move`, () => {
    for (const p of all) for (const c of p.clips ?? []) {
      expect(c.tracks.length).toBeGreaterThan(0);
      for (const t of c.tracks) { const name = t.name.replace(/\.\w+$/, ""); expect(p.model.getObjectByName(name), `${p.key} ${name}`).toBeDefined(); expect(p.keep ?? []).toContain(name); for (const x of t.values) expect(Number.isFinite(x)).toBe(true); }
    }
  });
  test(`${s.id}: a running clip ends as it began, and the driven wheels turn once in it`, () => {
    for (const p of all.filter((q) => q.family === "Trains")) {
      const clip = p.clips![0], d = p.data as { clipRunMetres: number; wheels: { node: string; radiusMetres: number }[] }, mixer = new THREE.AnimationMixer(p.model), large = d.wheels.filter((w) => Math.abs(2 * Math.PI * w.radiusMetres - d.clipRunMetres) < 1e-3);
      expect(large.length).toBeGreaterThan(0);
      for (const w of large) { const t = clip.tracks.find((q) => q.name === `${w.node}.quaternion`)!, q = (i: number) => new THREE.Quaternion().fromArray(t.values, i * 4); let turned = 0; for (let i = 1; i < t.times.length; i++) turned += q(i - 1).angleTo(q(i)); expect(turned).toBeCloseTo(Math.PI * 2, 2); }
      mixer.clipAction(clip).play(); mixer.setTime(0.5); expect(Math.abs(p.model.getObjectByName(large[0].node)!.quaternion.angleTo(new THREE.Quaternion()))).toBeCloseTo(Math.PI / 2, 1); mixer.stopAllAction();
    }
  });
  test(`${s.id}: wheels stand on the rails and the vehicle is as long as its data says`, () => {
    for (const p of all.filter((q) => q.family === "Trains" && !q.key.endsWith("car"))) {
      const d = p.data as { lengthMetres: number; middleMetres: number; wheels: { atMetres: number; radiusMetres: number }[] }, size = new THREE.Box3().setFromObject(p.model);
      // Only the flanges reach below the rails' tops.
      expect(size.min.y).toBeLessThan(0); expect(size.min.y).toBeGreaterThan(-0.045);
      expect(size.max.x).toBeLessThan(d.middleMetres + d.lengthMetres / 2 + 0.5); expect(size.min.x).toBeGreaterThan(d.middleMetres - d.lengthMetres / 2 - 0.5);
    }
  });
  test(`${s.id}: pieces of track join, and stunt pieces end where their data says`, () => {
    type Join = { start: { at: number[] }; end: { at: number[]; ahead: number[] }; lengthMetres: number };
    const curve = by("track-curve").data as Join & { radiusMetres: number };
    expect(Math.atan2(curve.end.ahead[2], curve.end.ahead[0])).toBeCloseTo(12 / curve.radiusMetres, 4);
    const loop = by("stunt-loop").data as Join & { leastSpeedMetresPerSecond: number; path: { at: number[] }[] };
    expect(Math.max(...loop.path.map((q) => q.at[1]))).toBeGreaterThan(11.8);
    expect(loop.end.ahead[0]).toBeCloseTo(1, 4); expect(loop.leastSpeedMetresPerSecond).toBeGreaterThan(12); expect(loop.leastSpeedMetresPerSecond).toBeLessThan(17.2);
  });
}

test("courses of stone and brick lie flat on every upright wall", () => {
  const p = [0, 1, 2].map(() => new THREE.Vector3());
  for (const s of styles) for (const piece of piecesOf(s, plain())) {
    let all = 0, turned = 0; piece.model.updateMatrixWorld(true);
    piece.model.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || !/^(wall|brick)$/.test((m.material as THREE.Material).name)) return;
      const { position, uv } = m.geometry.attributes, index = m.geometry.index!;
      for (let i = 0; i < index.count; i += 3) {
        const k = [0, 1, 2].map((j) => index.getX(i + j)); k.forEach((q, j) => p[j].fromBufferAttribute(position, q).applyMatrix4(m.matrixWorld));
        const a = p[1].clone().sub(p[0]), b = p[2].clone().sub(p[0]), n = a.clone().cross(b), area = n.length() / 2;
        if (area < 1e-3 || Math.abs(n.y) > area) continue;
        // The direction in which the picture's height runs has to climb the wall.
        const up = b.multiplyScalar(uv.getX(k[1]) - uv.getX(k[0])).sub(a.multiplyScalar(uv.getX(k[2]) - uv.getX(k[0])));
        all += area; if (Math.abs(up.y) < 0.6 * up.length()) turned += area;
      }
    });
    expect(turned, piece.key).toBeLessThanOrEqual(all * 0.03);
  }
});
