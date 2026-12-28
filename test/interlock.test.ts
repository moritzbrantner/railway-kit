import { expect, test } from "bun:test";
import { conflict, type Event, Interlocking, passingStation, type Plan, playStation, type State } from "../src/interlock.ts";

const plan = passingStation({ line: 150, road: 8, points: 25, branch: 25.2, loop: 90, platform: 90 }), lock = new Interlocking(plan);

test("the routes of a station follow from its plan", () => {
  expect([...lock.routes.keys()].sort()).toEqual(["home-east>one-west", "home-east>two-west", "home-west>one-east", "home-west>two-east", "one-east>east.b", "one-west>west.a", "two-east>east.b", "two-west>west.a"].sort());
  const r = lock.routes.get("home-west>two-east")!;
  expect(r.sections).toEqual(["road", "pw", "two"]);
  expect(r.points).toEqual({ pw: "r" });
  expect(r.crossings).toEqual(["road"]);
});

type Train = { section: string; toward: string; /** The section that its tail still stands on. */ tail?: string };
type World = { state: State; trains: Train[] };
/** Walk through everything that signalmen, motors and trains could do, in any order. */
function explore(p: Plan, start: Train[], guard: (w: World, broken: string) => void) {
  const l = new Interlocking(p), routes = [...l.routes.values()], signals = new Map(Object.entries(p.signals).map(([id, e]) => [e, id])), seen = new Set<string>();
  let first = l.start();
  for (const t of start) first = l.step(first, { do: "enter", section: t.section });
  const queue: World[] = [{ state: first, trains: start }], key = (w: World) => JSON.stringify([Object.entries(w.state.locked).sort(), Object.keys(w.state.busy).sort(), w.state.points, w.state.roads, Object.entries(w.state.clear).sort(), [...w.state.set].sort(), w.trains]);
  const push = (w: World) => { const k = key(w); if (!seen.has(k)) { seen.add(k); queue.push(w); } };
  seen.add(key(queue[0]));
  while (queue.length) {
    const w = queue.pop()!, { state } = w;
    // What has to be true in every state.
    const open = Object.values(state.clear).map((id) => l.routes.get(id)!);
    for (const [i, a] of open.entries()) {
      for (const b of open.slice(i + 1)) if (conflict(a, b)) guard(w, `${a.id} and ${b.id} are clear together`);
      for (const s of a.sections) if (state.busy[s]) guard(w, `${a.id} is clear into a train on ${s}`);
      for (const [q, want] of Object.entries(a.points)) if (state.points[q].want !== want || !state.points[q].there) guard(w, `${a.id} is clear over loose points ${q}`);
      for (const c of a.crossings) if (!state.roads[c].want || !state.roads[c].there) guard(w, `${a.id} is clear over an open road`);
    }
    const on = w.trains.flatMap((t) => [t.section, ...(t.tail ? [t.tail] : [])]);
    if (new Set(on).size !== on.length) guard(w, `two trains on one section: ${on}`);
    for (const s of on) { if (state.points[s] && !state.points[s].there) guard(w, `points ${s} move under a train`); if (state.roads[s] && !(state.roads[s].want && state.roads[s].there)) guard(w, `the road is open under a train on ${s}`); }

    const events: Event[] = [...routes.flatMap((r): Event[] => [{ do: "ask", route: r.id }, { do: "cancel", route: r.id }]), ...Object.keys(state.points).concat(Object.keys(state.roads)).map((what): Event => ({ do: "detect", what }))];
    for (const e of events) { const next = l.step(state, e); if (next !== state) push({ state: next, trains: w.trains }); }
    w.trains.forEach((t, i) => {
      const swap = (n: Train | undefined, s: State) => push({ state: s, trains: w.trains.flatMap((x, k) => (k === i ? (n ? [n] : []) : [x])) });
      if (t.tail) { swap({ section: t.section, toward: t.toward }, l.step(state, { do: "leave", section: t.tail })); return; }
      const end = `${t.section}.${t.toward}`, signal = signals.get(end);
      if (signal && !state.clear[signal]) return;
      const leg = l.onward(state, end);
      if (leg) swap({ section: leg.section, toward: leg.leave, tail: t.section }, l.step(state, { do: "enter", section: leg.section }));
      else if (p.joints.some((j) => j.includes(end))) guard(w, `a train is sent against the blades at ${end}`);
    });
  }
  return seen.size;
}
test("in every state that the station can reach, no conflicting way is shown and no two trains meet", () => {
  const n = explore(plan, [{ section: "west", toward: "b" }, { section: "east", toward: "a" }], (_, broken) => { throw new Error(broken); });
  expect(n).toBeGreaterThan(1000);
}, 60000);
test("the search does find a fault when there is one", () => {
  // The same station, but its western points are missing from the plan's knowledge of points, so nobody locks them.
  const step = Interlocking.prototype.step, found: string[] = [];
  Interlocking.prototype.step = function (state, e) { if (e.do === "ask" && this.refusal(state, e.route)?.includes("locked")) { const s = structuredClone(state); s.clear[this.routes.get(e.route)!.from] = e.route; return s; } return step.call(this, state, e); };
  try { explore(plan, [{ section: "west", toward: "b" }], (_, broken) => { found.push(broken); throw new Error("found"); }); } catch { /* It stops at the first. */ } finally { Interlocking.prototype.step = step; }
  expect(found).toHaveLength(1);
});
test("a refused route says why, and a set one can be taken back until a train has begun it", () => {
  let s = lock.step(lock.start(), { do: "ask", route: "home-west>one-east" });
  expect(lock.refusal(s, "two-west>west.a")).toContain("locked for home-west>one-east");
  expect(s.clear).toEqual({});
  s = lock.step(s, { do: "detect", what: "road" });
  expect(s.clear).toEqual({ "home-west": "home-west>one-east" });
  expect(lock.step(s, { do: "cancel", route: "home-west>one-east" }).locked).toEqual({});
  s = lock.step(s, { do: "enter", section: "road" });
  expect(s.clear).toEqual({});
  expect(lock.step(s, { do: "cancel", route: "home-west>one-east" })).toBe(s);
  // The road opens as soon as the last axle is over it, while the platform is still locked.
  s = lock.step(lock.step(s, { do: "enter", section: "pw" }), { do: "leave", section: "road" });
  expect(s.roads.road.want).toBe(false);
  expect(s.locked.one).toBe("home-west>one-east");
});
test("two trains pass each other in the station and both go on", () => {
  const play = playStation(lock, [
    { train: "up", start: { section: "west", toward: "b" }, routes: ["home-west>one-east", "one-east>east.b"], length: 50, speed: 11, waits: [0, 12], from: 0 },
    { train: "down", start: { section: "east", toward: "a" }, routes: ["home-east>two-west", "two-west>west.a"], length: 40, speed: 11, waits: [0, 9], from: 6 },
  ], 170), last = play.moments.at(-1)!;
  expect(last.trains.up.out).toBe(true);
  expect(last.trains.down.out).toBe(true);
  expect(last.state.busy).toEqual({});
  expect(last.state.locked).toEqual({});
  for (const m of play.moments) for (const [id, t] of Object.entries(m.trains)) { if (t.out) continue; const others = Object.entries(m.trains).filter(([k, o]) => k !== id && !o.out); expect(others.length).toBeLessThan(2); }
  // Reading out of order changes nothing.
  const late = play.at(80); play.at(3);
  expect(play.at(80)).toEqual(late);
});
