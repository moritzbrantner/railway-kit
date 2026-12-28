import { expect, test } from "bun:test";
import { CHECK, diamond, FLANGEWAY, heads, pass, turnout } from "../src/points.ts";

const kinds = [[190, 1 / 9], [100, 1 / 6], [300, 1 / 12], [60, 1 / 5], [500, 1 / 14]] as const;
for (const gauge of [1.435, 1]) for (const [radius, slope] of kinds) for (const hand of ["left", "right"] as const) test(`gauge ${gauge}, radius ${radius}, 1 in ${1 / slope}, ${hand}: a wheelset gets through both ways, forwards and backwards`, () => {
  const j = turnout({ gauge, head: 0.07, radius, angle: Math.atan(slope), hand });
  expect(j.frogs).toHaveLength(1);
  for (const route of [0, 1]) for (const back of [false, true]) {
    const p = pass(j, route, heads(j, route), { back });
    expect(p.struck).toBeUndefined();
    expect(p.through).toBe(true);
    // A wheel is never without a rail for longer than the gap it can roll over.
    expect(p.hanging).toBeLessThan(0.06);
  }
});
test("the blades decide where it goes", () => {
  const j = turnout({ gauge: 1.435, head: 0.07, radius: 190, angle: Math.atan(1 / 9) });
  for (const route of [0, 1]) expect(pass(j, route, heads(j, 1 - route)).through).toBe(false);
});
test("a blade that does not close lets a flange in behind it", () => {
  const j = turnout({ gauge: 1.435, head: 0.07, radius: 190, angle: Math.atan(1 / 9) });
  expect(pass(j, 1, heads(j, 1, { slack: 0.05 })).through).toBe(false);
});
test("without its check rail the wheelset can take the wrong side of the nose", () => {
  const j = turnout({ gauge: 1.435, head: 0.07, radius: 190, angle: Math.atan(1 / 9) });
  const held = pass(j, 0, heads(j, 0)), loose = pass(j, 0, heads(j, 0, { guards: false }));
  expect(held.through).toBe(true);
  const nose = j.frogs[0].at[0], most = (p: typeof held) => Math.max(...p.free.filter((f) => Math.abs(f.s - nose - 0.3) < 0.2).map((f) => f.max));
  expect(most(held)).toBeLessThan(CHECK - 0.0375 + 0.0005);
  expect(most(loose)).toBeGreaterThan(most(held) + 0.003);
});
test("an open blade leaves room for a flange along its whole length", () => {
  for (const [radius, slope] of kinds) {
    const j = turnout({ gauge: 1.435, head: 0.07, radius, angle: Math.atan(slope) });
    for (const b of j.blades) for (let s = b.from; s < b.to; s += 0.1) expect(b.open(s) + 0.13).toBeGreaterThan(FLANGEWAY);
    expect(j.blades[0].wide(j.blades[0].from)).toBeLessThan(1e-3);
    expect(j.blades[0].wide(j.blades[0].to)).toBeCloseTo(0.07, 3);
  }
});
for (const degrees of [15, 30, 45, 60, 90]) test(`tracks that cross at ${degrees} degrees carry a wheelset on both`, () => {
  const j = diamond({ gauge: 1.435, head: 0.07, angle: (degrees * Math.PI) / 180 });
  expect(j.frogs).toHaveLength(4);
  for (const route of [0, 1]) {
    const p = pass(j, route, heads(j));
    expect(p.struck).toBeUndefined();
    expect(p.through).toBe(true);
    expect(p.hanging).toBeLessThan(degrees < 40 ? 0.2 : 0.075);
  }
});
