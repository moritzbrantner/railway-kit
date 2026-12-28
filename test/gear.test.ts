import { expect, test } from "bun:test";
import { Gear, gearFor, type P } from "../src/gear.ts";

const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y), kinds = { tank: gearFor(0.5, 0.25, 1.55), express: gearFor(0.95, 0.33, 2.9), climbing: gearFor(0.45, 0.225, 1.4, 0.06) };
for (const [name, spec] of Object.entries(kinds)) {
  const g = new Gear(spec);
  test(`${name}: no rod changes its length in a whole turn, in any notch`, () => {
    for (const notch of [-1, -0.5, 0, 0.3, 1]) for (let i = 0; i < 360; i += 3) {
      const p = g.pose((i * Math.PI) / 180, notch);
      expect(d(p.crank, p.crosshead)).toBeCloseTo(spec.rod, 9);
      expect(d(p.eccentric, p.foot)).toBeCloseTo(g.eccentricRod, 9);
      expect(d(p.foot, spec.link)).toBeCloseTo(Math.hypot(spec.foot.x, spec.foot.y), 9);
      expect(d(p.die, p.radius)).toBeCloseTo(g.radiusRod, 7);
      expect(d(p.radius, p.union)).toBeCloseTo(spec.above + spec.below, 9);
      expect(d(p.union, p.arm)).toBeCloseTo(spec.union, 7);
    }
  });
  test(`${name}: nothing jumps between two moments`, () => {
    let last = g.pose(0);
    for (let i = 1; i <= 720; i++) { const p = g.pose((i * Math.PI) / 360); for (const k of ["crosshead", "foot", "die", "radius", "valve", "union"] as const) expect(d(p[k], last[k])).toBeLessThan(0.02); last = p; }
  });
  test(`${name}: the lead stays the same in every notch`, () => {
    for (const at of [0, Math.PI]) { const full = g.pose(at, 1).valve.x; for (const notch of [-1, -0.5, 0, 0.5]) expect(Math.abs(g.pose(at, notch).valve.x - full)).toBeLessThan(0.0015); }
    // The port is already a little open when the piston turns round.
    expect(g.steam(0)).toBeGreaterThan(0.001);
    expect(g.steam(Math.PI)).toBeLessThan(-0.001);
  });
  test(`${name}: steam drives ahead in forward gear and back in reverse`, () => {
    const work = (notch: number) => { let sum = 0; for (let i = 0; i < 720; i++) { const a = -(i * Math.PI) / 360, v = g.pose(a - 1e-4, notch).crosshead.x - g.pose(a, notch).crosshead.x; sum += -Math.sign(g.steam(a, notch)) * v; } return sum; };
    expect(work(1)).toBeGreaterThan(0);
    expect(work(-1)).toBeLessThan(0);
    // Notching up shortens the time that steam goes in.
    const share = (notch: number) => { let n = 0; for (let i = 0; i < 720; i++) if (g.steam((i * Math.PI) / 360, notch)) n++; return n / 720; };
    expect(share(0.4)).toBeLessThan(share(1) - 0.1);
  });
}
