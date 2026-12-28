import { expect, test } from "bun:test";
import { GRAVITY, type Limits, line, priceOf } from "../src/line.ts";
import { styles } from "../src/styles.ts";
import { Nearest } from "../src/way.ts";

const limits: Limits = { gauge: 1.435, speed: 25, radius: 300, grade: 0.02, sag: 2000, cant: 0.15, deficiency: 0.1, twist: 0.0025 };
const loop = line([{ x: 0, z: 0 }, { x: 1600, z: 0, radius: 400 }, { x: 1700, z: 1200, radius: 350 }, { x: 200, z: 1400, radius: 420 }], limits, { closed: true });

test("a closed line comes back to where it began, in place and direction", () => {
  const a = loop.at(0), b = loop.at(loop.length - 1e-9);
  expect(a.p.distanceTo(b.p)).toBeLessThan(1e-3);
  expect(a.ahead.dot(b.ahead)).toBeGreaterThan(1 - 1e-9);
});

test("curvature never jumps, and the track bends exactly as its curvature says", () => {
  for (let i = 1; i < loop.plan.length; i++) expect(loop.plan[i].k0).toBeCloseTo(loop.plan[i - 1].k1, 9);
  for (let s = 5; s < loop.length - 5; s += 7.3) {
    const a = loop.at(s - 0.5), b = loop.at(s + 0.5), turn = Math.asin(Math.max(-1, Math.min(1, a.ahead.x * b.ahead.z - a.ahead.z * b.ahead.x)));
    expect(Math.abs(turn - loop.curvature(s))).toBeLessThan(2e-5);
  }
});

test("the outer rail rises with the curve and only as far as it may", () => {
  for (let s = 0; s < loop.length; s += 11) {
    const k = loop.curvature(s), need = (1.435 * 25 ** 2 * Math.abs(k)) / GRAVITY;
    expect(Math.abs(loop.cant(s))).toBeCloseTo(Math.min(0.15, need), 6);
    // A right-hand curve lifts the left rail.
    const { right } = loop.at(s);
    if (Math.abs(k) > 1e-4) expect(Math.sign(right.y)).toBe(-Math.sign(k));
    expect(Math.abs(right.y) * 1.435).toBeCloseTo(Math.abs(loop.cant(s)), 3);
  }
});

test("the profile finds its own way over hills and keeps to the gradient", () => {
  const ground = (x: number, z: number) => 14 * Math.sin(x / 210) + 9 * Math.sin(z / 130 + 1) + 6 * Math.sin((x + z) / 77);
  const l = line([{ x: 0, z: 0 }, { x: 900, z: 80, radius: 500 }, { x: 1500, z: 700 }], limits, { ground });
  expect(l.faults.filter((f) => f.rule !== "deficiency")).toEqual([]);
  let level = 0, laid = 0;
  for (let s = 0; s < l.length; s += 4) {
    expect(Math.abs(l.grade(s))).toBeLessThanOrEqual(limits.grade + 1e-6);
    const { p } = l.at(s), y = ground(p.x, p.z);
    laid += priceOf(p.y - y); level += priceOf(ground(0, 0) - y);
  }
  // It is cheaper to build than a level line.
  expect(laid).toBeLessThan(level * 0.8);
});

test("what the railway does not allow is reported with the place and the number", () => {
  const tight = line([{ x: 0, z: 0 }, { x: 500, z: 0, radius: 150 }, { x: 500, z: 500 }], limits, { profile: [{ s: 0, y: 0 }, { s: 200, y: 8 }, { s: 700, y: 8 }] });
  const rules = tight.faults.map((f) => f.rule);
  expect(rules).toContain("radius");
  expect(rules).toContain("grade");
  expect(rules).toContain("deficiency");
  expect(tight.faults.find((f) => f.rule === "radius")!.value).toBeCloseTo(150, 0);
  expect(tight.faults.find((f) => f.rule === "grade")!.value).toBeCloseTo(0.04, 3);
  const crowded = line([{ x: 0, z: 0 }, { x: 200, z: 0, radius: 400 }, { x: 200, z: 200 }], limits);
  expect(crowded.faults.map((f) => f.rule)).toContain("overlap");
});

test("the nearest point of the line is found from any place beside it", () => {
  const near = new Nearest(loop, 2, 40);
  for (let s = 3; s < loop.length; s += 37) for (const off of [-25, -3, 0, 8, 30]) {
    const { p, right } = loop.at(s), l = Math.hypot(right.x, right.z), found = near.find(p.x + (right.x / l) * off, p.z + (right.z / l) * off)!;
    expect(Math.abs(found.s - s)).toBeLessThan(0.3);
    expect(Math.abs(found.off - off)).toBeLessThan(0.1);
  }
});
test("a profile keeps its limits however closely its places are asked for", () => {
  const ground = (x: number, z: number) => 9 * Math.sin(x / 45) + 5 * Math.cos(z / 30 + x / 70);
  for (const s of styles) for (const step of [2, 6, 20, 60]) { const l = line([{ x: -300, z: 0 }, { x: 300, z: 0 }], s.limits, { ground, step }); expect(l.faults, `${s.id} ${step}`).toEqual([]); }
});
