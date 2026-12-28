// Interlocking. A track plan says which sections meet, where points lie and where signals stand. The routes follow from the
// plan, and so does which of them conflict. A signal can only clear when its route is locked, its points have been felt to
// lie right, every section ahead is empty and any road across it is closed. Sections come free again behind the train.
// The state is plain data and each step returns a new one, so every state of a station can be walked through in a test.

/** An end of a section, written `section.end`. Plain sections have the ends `a` and `b`, points have `t` (toe), `n` (straight) and `r` (branch). */
export type End = string;
export type Plan = {
  sections: Record<string, { length: number; points?: true; /** Length of the branch, for points. */ branch?: number; /** A road goes over it here. */ crossing?: true }>;
  joints: [End, End][];
  /** A signal stands at the end of a section and rules who may leave it there. */
  signals: Record<string, End>;
};
export type Leg = { section: string; enter: string; leave: string };
export type Route = { id: string; from: string; /** The next signal, or the end where the plan stops. */ to: string; legs: Leg[]; sections: string[]; points: Record<string, "n" | "r">; crossings: string[] };

const split = (end: End) => { const i = end.lastIndexOf("."); return [end.slice(0, i), end.slice(i + 1)] as const; };
/** Every way that can be set, from each signal to the next one that faces the same way. */
export function routesOf(plan: Plan): Route[] {
  const next = new Map<End, End>();
  for (const [a, b] of plan.joints) { next.set(a, b); next.set(b, a); }
  const signalAt = new Map(Object.entries(plan.signals).map(([id, end]) => [end, id])), out: Route[] = [];
  for (const [id, end] of Object.entries(plan.signals)) {
    const walk = (at: End, legs: Leg[], points: Route["points"]) => {
      const on = next.get(at);
      if (!on) { if (legs.length) out.push(make(id, at, legs, points)); return; }
      const [section, enter] = split(on), { points: moves } = plan.sections[section] ?? (() => { throw new Error(`No section ${section}`); })();
      if (legs.some((l) => l.section === section)) return;
      for (const leave of moves ? (enter === "t" ? ["n", "r"] : ["t"]) : [enter === "a" ? "b" : "a"]) {
        const l = [...legs, { section, enter, leave }], p = moves ? { ...points, [section]: (enter === "t" ? leave : enter) as "n" | "r" } : points, out2 = `${section}.${leave}`, stop = signalAt.get(out2);
        if (stop) out.push(make(id, stop, l, p)); else walk(out2, l, p);
      }
    };
    walk(end, [], {});
  }
  function make(from: string, to: string, legs: Leg[], points: Route["points"]): Route { const sections = legs.map((l) => l.section); return { id: `${from}>${to}${out.some((r) => r.from === from && r.to === to) ? `/${legs.map((l) => l.section).join("-")}` : ""}`, from, to, legs, sections, points, crossings: sections.filter((s) => plan.sections[s].crossing) }; }
  return out;
}
/** Two routes conflict if any piece of track belongs to both. */
export const conflict = (a: Route, b: Route) => a.sections.some((s) => b.sections.includes(s));

export type State = {
  /** The route that holds each locked section. */
  locked: Record<string, string>;
  /** Sections with a train on them, as the track circuits report. */
  busy: Record<string, true>;
  /** Where each set of points is asked to lie, and whether its blades have been felt there. */
  points: Record<string, { want: "n" | "r"; there: boolean }>;
  /** Barriers: asked to be down, and felt to be down. */
  roads: Record<string, { want: boolean; there: boolean }>;
  /** Signals that show clear, with the route that each was cleared for. */
  clear: Record<string, string>;
  /** Routes that are locked and not yet passed. */
  set: string[];
};
export type Event =
  | { do: "ask"; route: string } | { do: "cancel"; route: string }
  /** The blades or the barriers have come to where they were asked to be. */
  | { do: "detect"; what: string }
  | { do: "enter"; section: string } | { do: "leave"; section: string };
export class Interlocking {
  readonly routes: Map<string, Route>;
  constructor(readonly plan: Plan) { this.routes = new Map(routesOf(plan).map((r) => [r.id, r])); }
  start(): State {
    const s: State = { locked: {}, busy: {}, points: {}, roads: {}, clear: {}, set: [] };
    for (const [id, x] of Object.entries(this.plan.sections)) { if (x.points) s.points[id] = { want: "n", there: true }; if (x.crossing) s.roads[id] = { want: false, there: true }; }
    return s;
  }
  /** Why a route cannot be set now, or nothing. */
  refusal(state: State, id: string): string | undefined {
    const r = this.routes.get(id);
    if (!r) return "no such route";
    if (state.set.includes(id)) return "already set";
    for (const s of r.sections) { if (state.locked[s]) return `${s} is locked for ${state.locked[s]}`; if (state.busy[s]) return `${s} is occupied`; }
    return;
  }
  step(state: State, e: Event): State {
    const s: State = structuredClone(state);
    if (e.do === "ask") {
      if (this.refusal(s, e.route)) return state;
      const r = this.routes.get(e.route)!;
      for (const x of r.sections) s.locked[x] = r.id;
      for (const [p, want] of Object.entries(r.points)) if (s.points[p].want !== want) s.points[p] = { want, there: false };
      for (const c of r.crossings) if (!s.roads[c].want) s.roads[c] = { want: true, there: false };
      s.set.push(r.id);
    } else if (e.do === "cancel") {
      // Only a route that no train has begun can be taken back.
      const r = this.routes.get(e.route);
      if (!r || !s.set.includes(r.id) || r.sections.some((x) => s.busy[x])) return state;
      s.set = s.set.filter((x) => x !== r.id);
      for (const x of r.sections) this.free(s, x);
      delete s.clear[r.from];
    } else if (e.do === "detect") { const d = s.points[e.what] ?? s.roads[e.what]; if (!d || d.there) return state; d.there = true; }
    else if (e.do === "enter") {
      if (s.busy[e.section]) return state;
      s.busy[e.section] = true;
      // The first wheel past a signal puts it back to danger.
      const id = s.locked[e.section];
      if (id) { const r = this.routes.get(id)!; if (r.sections[0] === e.section) { delete s.clear[r.from]; s.set = s.set.filter((x) => x !== id); } }
    } else { if (!s.busy[e.section]) return state; delete s.busy[e.section]; if (s.locked[e.section] && !s.set.includes(s.locked[e.section])) this.free(s, e.section); }
    this.settle(s);
    return s;
  }
  private free(s: State, section: string) { delete s.locked[section]; if (s.roads[section]?.want) s.roads[section] = { want: false, there: false }; }
  /** Signals follow from everything else, each time anew. Nothing else can clear one. */
  private settle(s: State) {
    for (const id of s.set) { const r = this.routes.get(id)!, ok = r.sections.every((x) => s.locked[x] === id && !s.busy[x]) && Object.entries(r.points).every(([p, w]) => s.points[p].want === w && s.points[p].there) && r.crossings.every((c) => s.roads[c].want && s.roads[c].there); if (ok) s.clear[r.from] = id; else if (s.clear[r.from] === id) delete s.clear[r.from]; }
  }
  /** Where a train goes on from the end of a section, as the points lie now. Nothing means that it has to stop, or that a trailing blade would be forced. */
  onward(s: State, end: End): Leg | undefined {
    const joint = this.plan.joints.find(([a, b]) => a === end || b === end);
    if (!joint) return;
    const [section, enter] = split(joint[0] === end ? joint[1] : joint[0]), p = s.points[section];
    if (!p) return { section, enter, leave: enter === "a" ? "b" : "a" };
    return enter === "t" ? { section, enter, leave: p.want } : p.want === enter ? { section, enter, leave: "t" } : undefined;
  }
}

/** A station with a passing loop on a single line, and a road that crosses west of it. */
export function passingStation(lengths: { line: number; road: number; points: number; branch: number; loop: number; platform: number }): Plan {
  const { line, road, points, branch, loop, platform } = lengths;
  return {
    sections: { west: { length: line }, road: { length: road, crossing: true }, pw: { length: points, branch, points: true }, one: { length: platform }, two: { length: loop }, pe: { length: points, branch, points: true }, east: { length: line } },
    joints: [["west.b", "road.a"], ["road.b", "pw.t"], ["pw.n", "one.a"], ["pw.r", "two.a"], ["one.b", "pe.n"], ["two.b", "pe.r"], ["pe.t", "east.a"]],
    signals: { "home-west": "west.b", "home-east": "east.a", "one-east": "one.b", "one-west": "one.a", "two-east": "two.b", "two-west": "two.a" },
  };
}

export type Call = { /** Sections that the train runs over, in order, by the signals it asks for. */ train: string; start: { section: string; toward: "a" | "b" }; /** Routes in the order in which they are asked for. */ routes: string[]; length: number; speed: number; /** Seconds that it stands before it asks for each route. */ waits: number[]; /** When it appears. */ from: number };
export type Moment = { state: State; /** Head of each train: which section, and metres from the end that it came in by. */ trains: Record<string, { path: Leg[]; head: number; speed: number; asked: number; out: boolean }>; blades: Record<string, number>; roads: Record<string, number>; arms: Record<string, number> };
/** Play a timetable. Trains brake for a signal at danger and go when it clears. The result is recorded and can be read at any time. */
export function playStation(lock: Interlocking, calls: Call[], seconds: number, options: { step?: number; throwing?: number; closing?: number; acceleration?: number } = {}) {
  const { step = 0.05, throwing = 2.6, closing = 7, acceleration = 0.45 } = options, plan = lock.plan, keep = 4, moments: Moment[] = [];
  let state = lock.start();
  const blades: Moment["blades"] = {}, roads: Moment["roads"] = {}, arms: Moment["arms"] = {}, length = (l: Leg) => { const s = plan.sections[l.section]; return s.points && (l.enter === "r" || l.leave === "r") ? s.branch! : s.length; };
  for (const p of Object.keys(state.points)) blades[p] = 0;
  for (const r of Object.keys(state.roads)) roads[r] = 0;
  for (const g of Object.keys(plan.signals)) arms[g] = 0;
  type Train = { call: Call; path: Leg[]; head: number; speed: number; asked: number; still: number; out: boolean; on: Set<string> };
  const trains: Train[] = calls.map((call) => { const enter = call.start.toward === "b" ? "a" : "b"; return { call, path: [{ section: call.start.section, enter, leave: call.start.toward }], head: 0, speed: call.speed, asked: 0, still: 0, out: true, on: new Set() }; });
  const signalOf = new Map(Object.entries(plan.signals).map(([id, e]) => [e, id]));
  for (let i = 0; i <= Math.ceil(seconds / step); i++) {
    const t = i * step;
    for (const tr of trains) {
      if (tr.out) { if (t >= tr.call.from && tr.asked === 0 && tr.head === 0) { tr.out = false; } else continue; }
      const whole = tr.path.reduce((n, l) => n + length(l), 0), left = whole - tr.head, last = tr.path.at(-1)!, end = `${last.section}.${last.leave}`, sign = signalOf.get(end);
      // Ask early enough to run through, or after the stop is over.
      const wait = tr.call.waits[tr.asked] ?? 0;
      if (tr.speed < 0.01) tr.still += step;
      if (tr.asked < tr.call.routes.length && lock.routes.get(tr.call.routes[tr.asked])?.from === sign && tr.still >= wait) { const r = tr.call.routes[tr.asked]; if (!state.set.includes(r)) state = lock.step(state, { do: "ask", route: r }); }
      const go = !sign || state.clear[sign] !== undefined, onward = go ? lock.onward(state, end) : undefined;
      if (go && onward && left < tr.speed ** 2 / (2 * acceleration) + 12) {
        // Take the whole route at once, as far as the next signal.
        if (sign) { for (const l of lock.routes.get(state.clear[sign])!.legs) tr.path.push(l); tr.asked++; tr.still = 0; } else tr.path.push(onward);
      }
      const free = tr.path.reduce((n, l) => n + length(l), 0) - tr.head, nowLast = tr.path.at(-1)!, ends = !signalOf.has(`${nowLast.section}.${nowLast.leave}`) && !plan.joints.some((j) => j.includes(`${nowLast.section}.${nowLast.leave}`));
      const stop = ends ? Infinity : Math.max(0, free - 4), most = Math.min(tr.call.speed, Math.sqrt(2 * acceleration * 0.92 * stop));
      tr.speed = tr.speed < most ? Math.min(most, tr.speed + acceleration * step) : most; if (stop < 0.05) tr.speed = 0;
      tr.head += tr.speed * step;
      // Track circuits see the train from its first to its last axle.
      let from = 0;
      const now = new Set<string>();
      for (const l of tr.path) { const to = from + length(l); if (tr.head > from && tr.head - tr.call.length < to) now.add(l.section); from = to; }
      for (const s of now) if (!tr.on.has(s)) state = lock.step(state, { do: "enter", section: s });
      for (const s of tr.on) if (!now.has(s)) state = lock.step(state, { do: "leave", section: s });
      tr.on = now;
      if (ends && tr.head - tr.call.length > from) { tr.out = true; tr.speed = 0; }
    }
    const move = (x: number, to: number, time: number) => (x < to ? Math.min(to, x + step / time) : Math.max(to, x - step / time));
    for (const p of Object.keys(blades)) { const to = state.points[p].want === "r" ? 1 : 0; blades[p] = move(blades[p], to, throwing); if (blades[p] === to && !state.points[p].there) state = lock.step(state, { do: "detect", what: p }); }
    for (const r of Object.keys(roads)) { const to = state.roads[r].want ? 1 : 0; roads[r] = move(roads[r], to, closing); if (roads[r] === to && !state.roads[r].there) state = lock.step(state, { do: "detect", what: r }); }
    for (const g of Object.keys(arms)) arms[g] = move(arms[g], state.clear[g] ? 1 : 0, 0.7);
    if (i % keep === 0) moments.push({ state, trains: Object.fromEntries(trains.map((q) => [q.call.train, { path: [...q.path], head: q.head, speed: q.speed, asked: q.asked, out: q.out }])), blades: { ...blades }, roads: { ...roads }, arms: { ...arms } });
  }
  /** The station at a time. What moves is read between two records. */
  return { seconds, moments, at(time: number): Moment {
    const q = Math.max(0, Math.min(moments.length - 1.0001, time / (step * keep))), i = Math.floor(q), f = q - i, a = moments[i], b = moments[i + 1] ?? a, mix = (x: Record<string, number>, y: Record<string, number>) => Object.fromEntries(Object.keys(x).map((k) => [k, x[k] + (y[k] - x[k]) * f]));
    return { state: a.state, trains: Object.fromEntries(Object.entries(a.trains).map(([k, x]) => { const y = b.trains[k]; return [k, { ...y, head: x.head + (y.head - x.head) * f, speed: x.speed + (y.speed - x.speed) * f }]; })), blades: mix(a.blades, b.blades), roads: mix(a.roads, b.roads), arms: mix(a.arms, b.arms) };
  } };
}
