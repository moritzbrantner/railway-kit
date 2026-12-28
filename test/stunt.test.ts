import { expect, test } from "bun:test";
import * as THREE from "three";
import { GRAVITY } from "../src/line.ts";
import { course, leastSpeed, load, pieces, ride } from "../src/stunt.ts";

const start = { p: new THREE.Vector3(0, 1, 0), ahead: new THREE.Vector3(1, 0, 0) };
const round = course([pieces.straight(10), pieces.loop(12, 1), pieces.straight(10)], start), tall = course([pieces.straight(10), pieces.loop(12, 2.3), pieces.straight(10)], start), top = (c: typeof round) => { let y = 0, at = 0; for (let s = 0; s < c.length; s += 0.05) { const p = c.at(s).p.y; if (p > y) { y = p; at = s; } } return { y, at }; };

test("a loop is as high as it was asked to be, and ends level and upright", () => {
  for (const c of [round, tall]) { expect(top(c).y - 1).toBeCloseTo(12, 1); const f = c.at(c.length); expect(f.up.y).toBeGreaterThan(0.99999); expect(f.ahead.x).toBeGreaterThan(0.99999); expect(f.p.y).toBeCloseTo(1, 1); expect(c.at(top(c).at).up.y).toBeLessThan(-0.999); }
});
test("a circle needs the speed that the textbook gives: the square is five times g times the radius", () => {
  expect(leastSpeed(round, 5, round.length - 5)).toBeCloseTo(Math.sqrt(5 * GRAVITY * 6), 1);
});
test("a loop that tightens towards its top needs less speed and presses the rider less", () => {
  // At the top the weight alone has to bend the path: v² = g r there, and 2 g h more at the foot.
  const at = top(tall).at, bend = Math.acos(tall.at(at - 0.5).ahead.dot(tall.at(at + 0.5).ahead)), tight = 1 / bend;
  expect(tight).toBeLessThan(5);
  expect(leastSpeed(tall, 5, tall.length - 5)).toBeCloseTo(Math.sqrt(2 * GRAVITY * 12 + GRAVITY * tight), 1);
  expect(leastSpeed(tall, 5, tall.length - 5)).toBeLessThan(leastSpeed(round, 5, round.length - 5));
  const worst = (c: typeof round) => { const v0 = leastSpeed(c, 5, c.length - 5) * 1.08, y = 1; let m = 0; for (let s = 5; s < c.length - 5; s += 0.2) m = Math.max(m, load(c, s, Math.sqrt(Math.max(0, v0 ** 2 + 2 * GRAVITY * (y - c.at(s).p.y)))).press); return m; };
  expect(worst(tall)).toBeLessThan(worst(round) - 0.8);
});
test("a rider who is a little too slow comes off near the top, flies and lands", () => {
  const need = leastSpeed(round, 5, round.length - 5), go = (v: number, held = false) => ride(round, { start: 5, speed: v, seconds: 8, rolling: 0, air: 0, held });
  expect(go(need + 0.05).left).toBeUndefined();
  const slow = go(need - 0.8);
  expect(slow.left).toBeDefined();
  expect(round.at(slow.left!).p.y).toBeGreaterThan(9);
  const end = slow.moments.at(-1)!; expect(end.flying?.landed).toBe(true);
  // It flies on from where the track let go of it, without a jump.
  const i = slow.moments.findIndex((m) => m.flying); expect(slow.moments[i].flying!.p.distanceTo(round.at(slow.moments[i - 1].s).p)).toBeLessThan(0.35);
  expect(go(need - 0.8, true).left).toBeUndefined();
});
test("height is paid for with speed and comes back", () => {
  const o = ride(tall, { start: 2, speed: 18, seconds: 6, rolling: 0, air: 0 }), e = (m: (typeof o.moments)[number]) => m.speed ** 2 / 2 + GRAVITY * tall.at(m.s).p.y;
  for (const m of o.moments) if (m.s < tall.length - 0.5 && m.speed) expect(e(m) / e(o.moments[0])).toBeCloseTo(1, 3);
});
test("in a turn at its own speed nothing pushes sideways", () => {
  const lean = 0.7, radius = 20, c = course([pieces.straight(5), pieces.turn(Math.PI, radius, lean), pieces.straight(5)], start), v = Math.sqrt(GRAVITY * radius * Math.tan(lean)), m = c.marks.find((q) => q.name === "turn")!, at = (m.from + m.to) / 2;
  expect(Math.abs(load(c, at, v).side)).toBeLessThan(0.02);
  expect(load(c, at, v).press).toBeCloseTo(1 / Math.cos(lean), 1);
  expect(Math.abs(load(c, at, v * 1.4).side)).toBeGreaterThan(0.4);
  // The turn stays level and brings the track round to the other way.
  expect(c.at(at).p.y).toBeCloseTo(1, 0);
  expect(c.at(c.length).ahead.x).toBeLessThan(-0.98);
  expect(c.at(c.length).up.y).toBeGreaterThan(0.995);
});
test("a closed course joins its end to its beginning without a kink", () => {
  const c = course([pieces.straight(14), pieces.loop(11, 2.2, 5), pieces.straight(6), pieces.turn(Math.PI, 13, 0.9), pieces.straight(20)], start, { close: true });
  for (let s = 0; s < c.length + 1; s += 0.1) { const a = c.at(s), b = c.at(s + 0.1); expect(a.p.distanceTo(b.p)).toBeGreaterThan(0.09); expect(a.p.distanceTo(b.p)).toBeLessThan(0.105); expect(a.ahead.dot(b.ahead)).toBeGreaterThan(0.999); expect(a.up.dot(b.up)).toBeGreaterThan(0.995); }
});
test("a loop leaves as straight and as upright as it came, moved aside by as much as was asked for", () => {
  for (const [high, sharp, aside] of [[11, 2.2, 2.6], [6, 1, -2], [16, 3, 4]]) { const c = course([pieces.straight(4), pieces.loop(high, sharp, aside), pieces.straight(4)], start), f = c.at(c.length - 0.01); expect(f.ahead.x).toBeGreaterThan(0.99999); expect(f.up.y).toBeGreaterThan(0.99999); expect(f.p.z).toBeCloseTo(aside, 1); expect(f.p.y).toBeCloseTo(1, 1); }
});
test("a full roll leaves level, and a fast car keeps contact all through it", () => {
  for (const hand of [1, -1] as const) { const c = course([pieces.straight(4), pieces.corkscrew(32, hand), pieces.straight(4)], start), f = c.at(c.length - 0.01); expect(f.ahead.x).toBeGreaterThan(0.99999); expect(f.up.y).toBeGreaterThan(0.99999); expect(f.p.y).toBeCloseTo(1, 1); expect(Math.min(...Array.from({ length: 200 }, (_, i) => c.at((c.length * i) / 200).up.y))).toBeLessThan(-0.99); expect(ride(c, { start: 0, speed: 17, seconds: 2 }).left).toBeUndefined(); expect(ride(c, { start: 0, speed: 10, seconds: 4 }).left).toBeDefined(); }
});
