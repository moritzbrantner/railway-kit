// What carries a line through its land. The height of the line over the ground picks a bank, a bridge, a cutting or a
// tunnel for each stretch, and the ground is then shaped to fit: slopes at their angle of rest, cones round the ends of
// bridges, and room in front of a portal.
import type { Ground, Line } from "./line.ts";
import { seatOf, type Style } from "./styles.ts";
import { Nearest } from "./way.ts";

export type Kind = "level" | "bank" | "bridge" | "cutting" | "tunnel";
export type Span = { kind: Kind; from: number; to: number; /** The greatest height over the ground, or depth below it. */ most: number };
export type Works = {
  line: Line; style: Style; spans: Span[];
  /** The land with its banks and cuttings. */
  ground: Ground; natural: Ground;
  kindAt(s: number): Span;
  /** Where the line goes in under a hill, and which way that is: 1 along the line, -1 against it. The ground steps up there, so a mesh of it has to break along the portal. */
  mouths: { s: number; dir: 1 | -1 }[];
  nearest: Nearest;
  /** Cubic metres dug and filled. */
  volume: { cut: number; fill: number };
  /** Depth of the formation below the rails' tops. */
  depth: number;
};
/** Rise over run of earth and of cut rock. */
export const REST = { fill: 1 / 1.5, cut: 1 / 0.8 };

/** Height of the rails' tops over the formation. */
export const formationDepth = (s: Style) => seatOf(s) + s.sleeper.deep + s.ballast.deep * 0.6;

/** Height of a portal's wall over the rails. */
export const portalTop = (s: Style) => s.tunnel.high + (s.portal === "timber" ? 0.9 : 1.7);

/** Stretches where a height passes `start`, grown to where it falls below `stop`. */
function reaches(over: number[], start: number, stop: number): [number, number][] {
  const found: [number, number][] = [];
  for (let i = 0; i < over.length; i++) {
    if (over[i] < start) continue;
    let a = i, b = i;
    while (a > 0 && over[a - 1] > stop) a--;
    while (b < over.length - 1 && over[b + 1] > stop) b++;
    const last = found.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else found.push([a, b]);
    i = b;
  }
  return found;
}

export type WorksOptions = { /** Heights from which to bridge and to bore, instead of the style's own. */ bridge?: number; bore?: number; /** Force a kind on a stretch. */ fixed?: { from: number; to: number; kind: Kind }[]; reach?: number };
export function works(line: Line, natural: Ground, style: Style, options: WorksOptions = {}): Works {
  const { bridge = style.bridge, bore = style.bore, fixed = [], reach = 60 } = options, STEP = 1, n = Math.floor(line.length / STEP), depth = formationDepth(style);
  const over = Array.from({ length: n + 1 }, (_, i) => { const { p } = line.at(i * STEP); return p.y - depth - natural(p.x, p.z); });
  const kind = over.map((o): Kind => (o > 0.4 ? "bank" : o < -0.4 ? "cutting" : "level"));
  // A bridge runs on until its bank is low, a tunnel until its cover is thin. What is too short for either stays earthwork.
  for (const [a, b] of reaches(over, bridge, Math.min(2.2, bridge * 0.4))) if (b - a >= 14 / STEP) kind.fill("bridge", a, b + 1);
  for (const [a, b] of reaches(over.map((o) => -o), bore, bore * 0.62)) if (b - a >= 18 / STEP) kind.fill("tunnel", a, b + 1);
  for (const f of fixed) kind.fill(f.kind, Math.max(0, Math.round(f.from / STEP)), Math.min(n, Math.round(f.to / STEP)) + 1);
  const spans: Span[] = [];
  kind.forEach((k, i) => { const last = spans.at(-1), most = Math.abs(over[i]); if (last?.kind === k) { last.to = i * STEP; last.most = Math.max(last.most, most); } else { if (last) last.to = i * STEP; spans.push({ kind: k, from: i * STEP, to: i * STEP, most }); } });
  spans.at(-1)!.to = line.length;
  // A few metres of level line between two banks are part of them.
  for (let i = 1; i + 1 < spans.length; i++) if (spans[i].to - spans[i].from < 6 && !["bridge", "tunnel"].includes(spans[i].kind)) { spans[i - 1].to = spans[i].to; spans.splice(i--, 1); }
  for (let i = 1; i < spans.length; i++) if (spans[i].kind === spans[i - 1].kind) { spans[i - 1].to = spans[i].to; spans[i - 1].most = Math.max(spans[i - 1].most, spans[i].most); spans.splice(i--, 1); }

  const kindAt = (s: number) => { let lo = 0, hi = spans.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (spans[m].from <= s) lo = m; else hi = m - 1; } return spans[lo]; };
  const nearest = new Nearest(line, 2, reach), half = style.formation;
  // The part of the line that rests on earth decides the ground. Metres past the end of a bank count like metres beside it.
  const earth = (s: number) => { const k = kindAt(s).kind; return k !== "bridge" && k !== "tunnel"; };
  const ground: Ground = (x, z) => {
    const y = natural(x, z), near = nearest.find(x, z);
    if (!near) return y;
    let { s, off } = near, past = 0, base = near.y;
    if (!earth(s)) {
      const span = kindAt(s), tunnel = span.kind === "tunnel", toStart = s - span.from, toEnd = span.to - s;
      past = Math.min(span.from > 0 ? toStart : Infinity, span.to < line.length ? toEnd : Infinity);
      if (past === Infinity) return y;
      s = toStart < toEnd ? span.from : span.to;
      base = line.at(s).p.y;
      // Over a tunnel the hill stays whole, except that it is cut back above the wall of the portal.
      if (tunnel) return Math.min(y, Math.max(base + portalTop(style) - 0.35, base - depth + Math.max(0, Math.abs(off) - half - 1.2) * REST.cut) + Math.max(0, past - 1) * REST.cut);
      past += 0.5;
    }
    const level = base - depth, side = Math.hypot(Math.max(0, Math.abs(off) - half), past);
    if (y < level) return Math.max(y, level - side * REST.fill);
    // A ditch runs along the foot of a cutting.
    const ditch = past ? 0 : 0.35 * Math.max(0, 1 - Math.abs(side - 0.6) / 0.6);
    return Math.min(y, level - ditch + Math.max(0, side - 1.2) * REST.cut);
  };
  const mouths = spans.flatMap((k) => (k.kind === "tunnel" ? [...(k.from > 0 ? [{ s: k.from, dir: 1 as const }] : []), ...(k.to < line.length ? [{ s: k.to, dir: -1 as const }] : [])] : []));
  const volume = { cut: 0, fill: 0 };
  for (let s = 0; s < line.length; s += 4) if (earth(s)) {
    const { p, right } = line.at(s), l = Math.hypot(right.x, right.z);
    for (let off = -30; off <= 30; off += 1) { const x = p.x + (right.x / l) * off, z = p.z + (right.z / l) * off, d = ground(x, z) - natural(x, z); if (d > 0) volume.fill += d * 4; else volume.cut -= d * 4; }
  }
  return { line, style, spans, ground, natural, kindAt, mouths, nearest, volume, depth };
}
