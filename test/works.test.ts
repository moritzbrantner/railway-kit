import { expect, test } from "bun:test";
import { line } from "../src/line.ts";
import { styles } from "../src/styles.ts";
import { works } from "../src/works.ts";

const land = (x: number, z: number) => -22 * Math.exp(-(((x - 160) / 45) ** 2)) + 34 * Math.exp(-(((x - 420) / 60) ** 2)) + 3 * Math.sin(x / 40 + z / 60);
for (const style of styles) test(`${style.id}: a valley gets a bridge and a hill a tunnel, and the ground fits the track`, () => {
  const l = line([{ x: 0, z: 0 }, { x: 620, z: 0 }], style.limits, { profile: [{ s: 0, y: 3 }, { s: 620, y: 3 }] }), w = works(l, land, style), kinds = w.spans.map((s) => s.kind);
  expect(kinds.filter((k) => k === "bridge")).toHaveLength(1);
  expect(kinds.filter((k) => k === "tunnel")).toHaveLength(1);
  expect(w.spans[0].from).toBe(0);
  for (let i = 1; i < w.spans.length; i++) expect(w.spans[i].from).toBe(w.spans[i - 1].to);
  for (let s = 1; s < l.length; s += 3) {
    const { p } = l.at(s), { kind, from, to } = w.kindAt(s), g = w.ground(p.x, p.z);
    if (kind === "bridge") expect(p.y - g).toBeGreaterThan(w.depth - 0.01);
    else if (kind === "tunnel") { if (s - from > 3 && to - s > 3) expect(land(p.x, p.z) - p.y).toBeGreaterThan(style.tunnel.high + 0.4); }
    // Everywhere else the formation lies right under the ballast, over its whole width.
    else for (const off of [-style.formation + 0.1, 0, style.formation - 0.1]) expect(Math.abs(w.ground(p.x, p.z + off) - (p.y - w.depth))).toBeLessThan(0.41);
  }
  expect(w.volume.cut).toBeGreaterThan(0);
  expect(w.volume.fill).toBeGreaterThan(0);
});
test("banks and cuttings never stand steeper than their material can", () => {
  const style = styles[1], l = line([{ x: 0, z: 0 }, { x: 620, z: 0 }], style.limits, { profile: [{ s: 0, y: 3 }, { s: 620, y: 3 }] }), w = works(l, land, style);
  for (let x = 5; x < 300; x += 7) for (let z = -40; z < 40; z += 1.7) {
    const a = w.ground(x, z), b = w.ground(x, z + 0.1);
    if (Math.abs(a - land(x, z)) > 0.05 && Math.abs(b - land(x, z + 0.1)) > 0.05) expect(Math.abs(a - b) / 0.1).toBeLessThan(1.3);
  }
});
