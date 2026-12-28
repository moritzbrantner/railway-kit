import { expect, test } from "bun:test";
import { inspect } from "../src/line.ts";
import { seek } from "../src/seek.ts";
import { styles } from "../src/styles.ts";

const s = styles[0], from = { x: -230, z: 0 }, to = { x: 230, z: 0 };
test("a hill on the straight way is passed at its side, and the limits are kept", () => {
  const hill = (x: number, z: number) => 34 * Math.exp(-(x ** 2 + z ** 2) / 70 ** 2), found = seek(from, to, s.limits, hill, { tries: 40 });
  expect(found.cost).toBeLessThan(found.straight * 0.75);
  expect(found.line.faults).toEqual([]);
  expect(inspect(found.line)).toEqual([]);
  expect(Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(found.line.at((found.line.length * i) / 40).p.z)))).toBeGreaterThan(30);
});
test("on flat land the straight way stays, and a seed always finds the same line", () => {
  expect(seek(from, to, s.limits, () => 0, { tries: 12 }).corners.length).toBe(2);
  const wavy = (x: number, z: number) => 9 * Math.sin(x / 40) * Math.cos(z / 50), a = seek(from, to, s.limits, wavy, { tries: 12, seed: 4 }), b = seek(from, to, s.limits, wavy, { tries: 12, seed: 4 });
  expect(a.corners).toEqual(b.corners);
});
