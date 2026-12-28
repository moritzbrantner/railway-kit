// A railway line from a few waypoints: straights, circular arcs and the clothoids between them, a profile of even
// gradients joined by vertical curves, and cant that grows along the clothoids as the curve does.
import * as THREE from "three";
import { frameOf, Row, type Way } from "./way.ts";

export const GRAVITY = 9.81;
export type Ground = (x: number, z: number) => number;
export type Corner = { x: number; z: number; /** Radius of the arc at this corner, in metres. */ radius?: number; /** Length of the clothoid on each side. */ ease?: number };
/** What a kind of railway allows. */
export type Limits = {
  gauge: number;
  /** Speed the line is laid out for, in metres per second. */
  speed: number;
  radius: number;
  /** Rise over run. */
  grade: number;
  /** Radius of the curve between two gradients. */
  sag: number;
  /** Height of the outer rail over the inner one, and how much of it a train may miss, in metres. */
  cant: number; deficiency: number;
  /** How fast cant may grow, in metres for each metre of line. */
  twist: number;
};
export type Fault = { rule: "radius" | "grade" | "deficiency" | "twist" | "overlap" | "sag"; from: number; to: number; value: number; limit: number; text: string };

/** One stretch whose curvature changes evenly from `k0` to `k1`. Positive curves turn right. */
export type Stretch = { from: number; length: number; k0: number; k1: number };
export type Slope = { s: number; y: number };

export type Line = Way & {
  limits: Limits;
  plan: Stretch[];
  profile: Slope[];
  faults: Fault[];
  curvature(s: number): number;
  grade(s: number): number;
  /** Height of the outer rail over the inner one, positive when the track leans to the right. */
  cant(s: number): number;
};

/** Gauss-Legendre with five points: exact far beyond what a clothoid of a metre needs. */
const nodes = [[0, 0.5688888888888889], [0.5384693101056831, 0.47862867049936647], [-0.5384693101056831, 0.47862867049936647], [0.9061798459386640, 0.23692688505618908], [-0.9061798459386640, 0.23692688505618908]];

/** The plan of a line: the corners become arcs with a clothoid on either side. A corner without room for its arc gets a smaller one and a fault. */
export function planOf(corners: Corner[], limits: Limits, closed: boolean): { stretches: Stretch[]; start: { x: number; z: number; heading: number }; faults: Fault[]; length: number } {
  const n = corners.length, faults: Fault[] = [];
  if (n < 2) throw new Error("A line needs two places");
  const heading = (i: number) => { const a = corners[i % n], b = corners[(i + 1) % n]; return Math.atan2(b.z - a.z, b.x - a.x); };
  const leg = (i: number) => { const a = corners[i % n], b = corners[(i + 1) % n]; return Math.hypot(b.x - a.x, b.z - a.z); };
  type Bend = { turn: number; radius: number; ease: number; reach: number; arc: number };
  const bend = (turn: number, radius: number, ease: number): Bend => {
    const angle = Math.abs(turn);
    // Two clothoids turn by ease / radius together. A shallow corner has no arc left and gets shorter ones.
    if (ease / radius > angle) ease = angle * radius;
    // How far a clothoid carries the arc off the straight, and along it.
    let x = 0, y = 0;
    const steps = 32, h = ease / steps;
    for (let i = 0; i < steps; i++) for (const [u, w] of nodes) { const s = (i + 0.5 + u / 2) * h, a = (s * s) / (2 * radius * (ease || 1)); x += (Math.cos(a) * w * h) / 2; y += (Math.sin(a) * w * h) / 2; }
    const end = ease / (2 * radius), q = x - radius * Math.sin(end), p = y - radius * (1 - Math.cos(end));
    return { turn, radius, ease, reach: q + (radius + p) * Math.tan(angle / 2), arc: angle * radius - ease };
  };
  const bends: (Bend | undefined)[] = corners.map((c, i) => {
    if (!closed && (i === 0 || i === n - 1)) return;
    let turn = heading(i) - heading(i + n - 1);
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (Math.abs(turn) < 1e-6) return;
    const radius = c.radius ?? Math.max(limits.radius, 300), cant = Math.min(limits.cant, (limits.gauge * limits.speed ** 2) / (GRAVITY * radius));
    return bend(turn, radius, c.ease ?? Math.max(12, cant / limits.twist));
  });
  // Two corners share the straight between them. If their curves need more than there is, both shrink by the same share.
  for (let round = 0; round < 40; round++) {
    let worst = 1, at = -1;
    for (let i = 0; i < (closed ? n : n - 1); i++) { const need = (bends[i]?.reach ?? 0) + (bends[(i + 1) % n]?.reach ?? 0), share = leg(i) / (need || 1e-9); if (share < worst - 1e-9) { worst = share; at = i; } }
    if (at < 0) break;
    for (const i of [at, (at + 1) % n]) { const b = bends[i]; if (b) bends[i] = bend(b.turn, b.radius * worst * 0.999, b.ease * worst * 0.999); }
  }
  const stretches: Stretch[] = [];
  let s = 0;
  const add = (length: number, k0: number, k1: number) => { if (length > 1e-6) { stretches.push({ from: s, length, k0, k1 }); s += length; } };
  const turned = (b: Bend) => { const k = Math.sign(b.turn) / b.radius; add(b.ease, 0, k); add(b.arc, k, k); add(b.ease, k, 0); };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    if (closed && i === 0 && bends[0]) { /* the first corner comes last, so that a closed line begins on a straight */ }
    add(leg(i) - (bends[i]?.reach ?? 0) - (bends[(i + 1) % n]?.reach ?? 0), 0, 0);
    const next = bends[(i + 1) % n], first = s;
    if (next) {
      turned(next);
      const asked = corners[(i + 1) % n].radius;
      if (asked && next.radius < asked * 0.995) faults.push({ rule: "overlap", from: first, to: s, value: next.radius, limit: asked, text: `No room for a radius of ${Math.round(asked)} m, laid with ${Math.round(next.radius)} m` });
    }
  }
  const h = heading(0), back = bends[0]?.reach ?? 0;
  return { stretches, start: { x: corners[0].x + Math.cos(h) * back, z: corners[0].z + Math.sin(h) * back, heading: h }, faults, length: s };
}

const curvatureOf = (plan: Stretch[], s: number) => {
  let lo = 0, hi = plan.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (plan[m].from <= s) lo = m; else hi = m - 1; }
  const p = plan[lo], t = Math.max(0, Math.min(1, (s - p.from) / p.length));
  return p.k0 + (p.k1 - p.k0) * t;
};

/** Height and gradient along a row of slopes whose corners are rounded with parabolas of radius `sag`. */
export function profileOf(points: Slope[], sag: number, closed = false, length = points.at(-1)!.s): { height(s: number): number; grade(s: number): number } {
  const n = points.length, g = (i: number) => { const a = points[i], b = points[(i + 1) % n], run = closed && i === n - 1 ? length - a.s + b.s : b.s - a.s; return (b.y - a.y) / run; };
  const legs = closed ? n : n - 1, run = (i: number) => (closed && i === n - 1 ? length - points[i].s + points[0].s : points[i + 1].s - points[i].s);
  const half = points.map((_, i) => { if (!closed && (i === 0 || i === n - 1)) return 0; const before = (i + legs - 1) % legs; return Math.min((sag * Math.abs(g(i) - g(before))) / 2, run(before) / 2, run(i) / 2); });
  const read = (s: number): [number, number] => {
    if (closed) s = ((s % length) + length) % length;
    let i = 0;
    while (i < legs - 1 && points[i + 1].s <= s) i++;
    if (closed && s < points[0].s) { i = n - 1; s += length; }
    const p = points[i], u = s - p.s, line = p.y + g(i) * u, slope = g(i), j = (i + 1) % n, left = run(i) - u;
    if (half[i] > 0 && u < half[i]) { const change = slope - g((i + legs - 1) % legs), w = half[i] - u; return [line + (change * w * w) / (4 * half[i]), slope - (change * w) / (2 * half[i])]; }
    if (half[j] > 0 && left < half[j]) { const change = g(j % legs) - slope, w = half[j] - left; return [line + (change * w * w) / (4 * half[j]), slope + (change * w) / (2 * half[j])]; }
    return [line, slope];
  };
  return { height: (s) => read(s)[0], grade: (s) => read(s)[1] };
}

/** Cost for each metre of line of a height above (or below) the ground. Digging deep turns into boring, filling high turns into building. */
export type Prices = { cut: number; fill: number; bridge: number; bore: number };
export const usual: Prices = { cut: 1.1, fill: 0.9, bridge: 46, bore: 85 };
export const priceOf = (over: number, p: Prices = usual) => (over < 0 ? Math.min(p.cut * over * over, p.bore) : Math.min(p.fill * over * over, p.bridge + over * 0.6));

/** The cheapest profile that keeps to the gradient: a search over heights at even distances, the way a surveyor slides a string over the section. */
export function levels(ground: (s: number) => number, length: number, limits: Pick<Limits, "grade" | "sag">, options: { start?: number; end?: number; step?: number; prices?: Prices; closed?: boolean } = {}): Slope[] {
  // Two places must lie so far apart that one tick of height is a change that the grade and the rounding allow.
  const tick = 0.25, least0 = Math.max(Math.sqrt((limits.sag * tick) / 0.9), tick / (limits.grade * 0.98)) * 1.001, count = Math.max(2, Math.min(Math.round(length / (options.step ?? 40)), Math.floor(length / least0))), step = length / count, grade = limits.grade * 0.98, prices = options.prices ?? usual;
  const deep = Array.from({ length: count + 1 }, (_, i) => ground(i * step)), start = options.start ?? deep[0] + 0.6, low = start - Math.ceil((start - Math.min(...deep) + 4) / tick) * tick, high = Math.max(...deep) + 4, rows = Math.ceil((high - low) / tick) + 1;
  const end = options.closed ? start : options.end, reach = Math.max(1, Math.floor((grade * step) / tick)), most = Math.max(1, Math.floor((step * 0.9 / limits.sag) * step / tick));
  // The state is a height and the last step up or down, because a gradient may only change slowly.
  const kinds = 2 * reach + 1, cost = new Float64Array(rows * kinds).fill(Infinity), prior: Int32Array[] = [];
  const first = Math.max(0, Math.min(rows - 1, Math.round((start - low) / tick)));
  for (let g = 0; g < kinds; g++) cost[first * kinds + g] = 0;
  let now = cost;
  for (let i = 1; i <= count; i++) {
    const next = new Float64Array(rows * kinds).fill(Infinity), from = new Int32Array(rows * kinds).fill(-1);
    // What lies between two places counts as well.
    const between = [0.25, 0.5, 0.75, 1].map((t) => ground((i - 1 + t) * step));
    for (let r = 0; r < rows; r++) for (let g = 0; g < kinds; g++) {
      const c = now[r * kinds + g];
      if (c === Infinity) continue;
      for (let h = Math.max(0, g - most); h <= Math.min(kinds - 1, g + most); h++) {
        const q = r + h - reach;
        if (q < 0 || q >= rows) continue;
        let price = c + Math.abs(h - g) * 1.5 + Math.abs(h - reach) * 0.12;
        between.forEach((y, k) => { price += (priceOf(low + (r + (h - reach) * (k + 1) / 4) * tick - y, prices) * step) / 4 / 10; });
        const to = q * kinds + h;
        if (price < next[to]) { next[to] = price; from[to] = r * kinds + g; }
      }
    }
    prior.push(from);
    now = next;
  }
  let best = -1, least = Infinity;
  for (let r = 0; r < rows; r++) for (let g = 0; g < kinds; g++) { const c = now[r * kinds + g] + (end === undefined ? 0 : 1e4 * Math.abs(low + r * tick - end)); if (c < least) { least = c; best = r * kinds + g; } }
  const slopes: Slope[] = [];
  for (let i = count; i >= 0; i--) { slopes.push({ s: i * step, y: low + Math.floor(best / kinds) * tick }); if (i) best = prior[i - 1][best]; }
  slopes.reverse();
  // Heights were searched in ticks. What is left at the far end is less than one, and the whole line shares it.
  if (end !== undefined && !options.closed) { const miss = end - slopes.at(-1)!.y; if (Math.abs(miss) < tick) for (const p of slopes) p.y += (miss * p.s) / length; }
  if (options.closed) slopes.pop();
  return slopes;
}

export type LineOptions = { closed?: boolean; /** Heights along the line. Left out, they are found from the ground. */ profile?: Slope[]; ground?: Ground; start?: number; end?: number; prices?: Prices; step?: number };
export function line(corners: Corner[], limits: Limits, options: LineOptions = {}): Line {
  const { closed = false } = options, { stretches, start, faults, length } = planOf(corners, limits, closed);
  const STEP = 0.5, count = Math.max(2, Math.round(length / STEP)), step = length / count;
  // Walk the plan once. Each step is exact, so a closed line comes back to where it began.
  const xs = new Float64Array(count + 1), zs = new Float64Array(count + 1), hs = new Float64Array(count + 1), marks: { x: number; z: number; h: number }[] = [];
  let x = start.x, z = start.z, h = start.heading, i = 0;
  const walk = (st: Stretch, from: number, to: number) => {
    const span = to - from, dk = (st.k1 - st.k0) / st.length, turn = (u: number) => h + (st.k0 + dk * from) * u + (dk * u * u) / 2;
    let dx = 0, dz = 0;
    for (const [n, w] of nodes) { const u = ((n + 1) / 2) * span, a = turn(u); dx += (Math.cos(a) * w * span) / 2; dz += (Math.sin(a) * w * span) / 2; }
    x += dx; z += dz; h = turn(span);
  };
  for (const st of stretches) {
    let u = 0;
    marks.push({ x, z, h });
    while (i <= count && i * step < st.from + st.length - 1e-9) { const to = i * step - st.from; if (to > u) { walk(st, u, to); u = to; } xs[i] = x; zs[i] = z; hs[i] = h; i++; }
    if (u < st.length) walk(st, u, st.length);
  }
  for (; i <= count; i++) { xs[i] = x; zs[i] = z; hs[i] = h; }

  const flat = (s: number): [number, number] => { const f = Math.max(0, Math.min(count, s / step)), k = Math.min(count - 1, Math.floor(f)), t = f - k; return [xs[k] + (xs[k + 1] - xs[k]) * t, zs[k] + (zs[k + 1] - zs[k]) * t]; };
  const profile = options.profile ?? (options.ground ? levels((s) => options.ground!(...flat(s)), length, limits, { start: options.start, end: options.end, prices: options.prices, step: options.step, closed }) : [{ s: 0, y: options.start ?? 0 }, ...(closed ? [] : [{ s: length, y: options.end ?? options.start ?? 0 }])]);
  const rise = profile.length < 2 ? { height: () => profile[0].y, grade: () => 0 } : profileOf(profile, limits.sag, closed, length);
  const curvature = (s: number) => curvatureOf(stretches, closed ? ((s % length) + length) % length : Math.max(0, Math.min(length, s)));
  const cant = (s: number) => { const k = curvature(s); return Math.sign(k) * Math.min(limits.cant, (limits.gauge * limits.speed ** 2 * Math.abs(k)) / GRAVITY); };

  const row = new Row(closed ? count : count + 1, step, (s) => {
    const k = Math.min(count, Math.round(s / step)), g = rise.grade(s), a = hs[k], lean = Math.asin(Math.max(-0.5, Math.min(0.5, cant(s) / limits.gauge))), ahead = new THREE.Vector3(Math.cos(a), g, Math.sin(a)).normalize();
    const right = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
    // Cant lifts the outer rail and leaves the inner one where it is. Leaning right means a curve to the right.
    const up = new THREE.Vector3(0, 1, 0).multiplyScalar(Math.cos(lean)).addScaledVector(right, Math.sin(lean));
    return frameOf(new THREE.Vector3(xs[k], rise.height(s) + Math.abs(Math.sin(lean)) * limits.gauge / 2, zs[k]), ahead, up);
  }, closed);
  const result: Line = { length, closed, at: (s) => row.at(s), limits, plan: stretches, profile, faults, curvature, grade: rise.grade, cant };
  faults.push(...inspect(result));
  return result;
}

/** Everything on a line that its kind of railway does not allow. */
export function inspect(l: Line): Fault[] {
  const found: Fault[] = [], { limits } = l, percent = (n: number) => `${(n * 100).toFixed(1)} %`, mm = (n: number) => `${Math.round(n * 1000)} mm`;
  for (const p of l.plan) {
    const k = Math.max(Math.abs(p.k0), Math.abs(p.k1)), to = p.from + p.length;
    if (p.k0 === p.k1 && k && 1 / k < limits.radius - 0.5) found.push({ rule: "radius", from: p.from, to, value: 1 / k, limit: limits.radius, text: `Radius ${Math.round(1 / k)} m, the least is ${limits.radius} m` });
    const need = (limits.gauge * limits.speed ** 2 * k) / GRAVITY, miss = need - Math.min(limits.cant, need);
    if (p.k0 === p.k1 && miss > limits.deficiency) found.push({ rule: "deficiency", from: p.from, to, value: miss, limit: limits.deficiency, text: `${mm(miss)} of cant missing at line speed, ${mm(limits.deficiency)} is allowed` });
    if (p.k0 !== p.k1) { const twist = Math.abs(l.cant(to - 1e-6) - l.cant(p.from + 1e-6)) / p.length; if (twist > limits.twist * 1.02) found.push({ rule: "twist", from: p.from, to, value: twist, limit: limits.twist, text: `Cant grows ${(twist * 1000).toFixed(1)} mm a metre, ${(limits.twist * 1000).toFixed(1)} is allowed` }); }
  }
  for (let s = 0, open: Fault | undefined; s <= l.length; s += 5) {
    const g = Math.abs(l.grade(s));
    if (g > limits.grade + 1e-4) { if (!open) found.push(open = { rule: "grade", from: s, to: s, value: g, limit: limits.grade, text: "" }); open.to = s; open.value = Math.max(open.value, g); open.text = `Gradient of ${percent(open.value)}, the most is ${percent(limits.grade)}`; } else open = undefined;
  }
  const legs = l.profile;
  for (let i = 1; i + 1 < legs.length; i++) {
    const a = (legs[i].y - legs[i - 1].y) / (legs[i].s - legs[i - 1].s), b = (legs[i + 1].y - legs[i].y) / (legs[i + 1].s - legs[i].s), room = Math.min(legs[i].s - legs[i - 1].s, legs[i + 1].s - legs[i].s), radius = room / Math.max(1e-9, Math.abs(b - a));
    if (radius < limits.sag * 0.98) found.push({ rule: "sag", from: legs[i].s - room / 2, to: legs[i].s + room / 2, value: radius, limit: limits.sag, text: `Vertical curve of ${Math.round(radius)} m, the least is ${limits.sag} m` });
  }
  return found;
}
/** The speed at which a curve with a cant presses straight down on the track. */
export const balanced = (radius: number, cant: number, gauge: number) => Math.sqrt((GRAVITY * radius * cant) / gauge);
