// Find a line through the land: corners are moved about and each line is laid and priced, and the cheapest that keeps its
// limits is kept. The price is that of the earth moved, the bridges and the bores, and a little for each metre of track.
import { random } from "@moritzbrantner/asset-kit-core";
import { type Corner, type Ground, type Limits, line, type Line, priceOf, type Prices, usual } from "./line.ts";

export type SeekOptions = { seed?: number; /** Lines that are tried. */ tries?: number; /** Corners between the two ends. */ corners?: number; /** How far a corner may leave the straight way, in metres. */ stray?: number; radius?: number; prices?: Prices; metre?: number; start?: number; end?: number; step?: number };
/** What a line costs on a piece of land. Broken limits cost more than any earthwork. */
export function costOf(l: Line, ground: Ground, prices: Prices = usual, metre = 6): number {
  let sum = 0;
  for (let s = 1; s < l.length; s += 2) { const { p } = l.at(s); sum += 2 * (metre + priceOf(p.y - ground(p.x, p.z), prices)); }
  return sum + l.faults.reduce((n, f) => n + 2000 + 200 * (f.to - f.from), 0);
}
export function seek(from: { x: number; z: number }, to: { x: number; z: number }, limits: Limits, ground: Ground, options: SeekOptions = {}): { line: Line; corners: Corner[]; cost: number; tried: number; /** Price of the straight way. */ straight: number } {
  const { seed = 1, tries = 40, corners: count = 2, radius = limits.radius * 1.25, prices = usual, metre = 6, start, end, step } = options, r = random(`seek/${seed}`), dx = to.x - from.x, dz = to.z - from.z, long = Math.hypot(dx, dz), stray = options.stray ?? long * 0.22;
  const make = (off: { u: number; v: number }[]): Corner[] => [from, ...off.map(({ u, v }) => ({ x: from.x + dx * u - (dz / long) * v, z: from.z + dz * u + (dx / long) * v, radius })), to];
  const lay = (c: Corner[]) => { const l = line(c, limits, { ground, prices, start, end, step }); return { line: l, corners: c, cost: costOf(l, ground, prices, metre) }; };
  const even = Array.from({ length: count }, (_, i) => ({ u: (i + 1) / (count + 1), v: 0 })), first = lay([from, to]);
  let best = first, at = even;
  for (let i = 0; i < tries; i++) {
    // Wide throws first, then smaller and smaller steps from the best line so far.
    const share = i / tries, reach = share < 0.4 ? 1 : 0.5 * (1 - share), base = share < 0.4 ? even : at, off = base.map(({ u, v }) => ({ u: Math.max(0.12, Math.min(0.88, u + (r() - 0.5) * 0.25 * reach)), v: Math.max(-stray, Math.min(stray, v + (r() * 2 - 1) * stray * reach)) })).sort((a, b) => a.u - b.u), next = lay(make(off));
    if (next.cost < best.cost) { best = next; at = off; }
  }
  return { ...best, tried: tries + 1, straight: first.cost };
}
