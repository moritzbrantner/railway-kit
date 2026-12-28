// Trains on a way. Each vehicle hangs on the places where its wheels are, so bogies steer and bodies cut the corners as real
// ones do. Couplings have slack: a train starts wagon by wagon and closes up when it brakes.
import * as THREE from "three";
import { chordBack, type Frame, frameOf, type Way } from "./way.ts";

/** One set of wheels that steers as a whole: a bogie, a pony truck or the coupled wheels of an engine. X counts from the middle of the vehicle. */
export type Truck = { at: number; axles: number[]; radius: number };
export type VehicleSpec = {
  /** Between the faces of its couplers. */
  length: number; tonnes: number;
  trucks: Truck[];
  /** The two trucks that carry the body. Others follow the track under it. */
  carries: [number, number];
};
export type Placed = { body: Frame; trucks: Frame[]; /** Metres that each truck has rolled. */ rolled: number[] };
/** The frame of something that stands on two points of the way, `ahead` and `behind` metres from its middle. */
function between(way: Way, front: number, chord: number, share: number): Frame {
  const a = way.at(front), b = way.at(chordBack(way, front, chord));
  return frameOf(b.p.clone().lerp(a.p, share), a.p.clone().sub(b.p), a.up.clone().add(b.up));
}
/** Put a vehicle on the way with its middle near `s`. */
export function place(way: Way, spec: VehicleSpec, s: number): Placed {
  const trucks = spec.trucks.map((t) => { const front = Math.max(...t.axles), chord = front - Math.min(...t.axles); return chord < 1e-6 ? way.at(s + t.at) : between(way, s + t.at + front, chord, -Math.min(...t.axles) / chord); }), [i, j] = spec.carries, single = i === j;
  let body: Frame;
  if (single) { const t = spec.trucks[i], f = trucks[i]; body = { ...f, p: f.p.clone().addScaledVector(f.ahead, -t.at) }; }
  else { const [a, b] = [trucks[i], trucks[j]], way2 = a.p.clone().sub(b.p); body = frameOf(b.p.clone().addScaledVector(way2.clone().normalize(), -spec.trucks[j].at), way2, a.up.clone().add(b.up)); }
  return { body, trucks, rolled: spec.trucks.map((t) => s + t.at) };
}
/** Set an object to a frame: X ahead, Y up, Z to the right. */
export function pose(object: THREE.Object3D, f: Frame, m = new THREE.Matrix4()) { m.makeBasis(f.ahead, f.up, f.right).setPosition(f.p); m.decompose(object.position, object.quaternion, object.scale); }

export type RunOptions = {
  specs: VehicleSpec[]; /** Play in each coupling, in metres. */ slack: number;
  /** Where the middle of the first vehicle begins. The rest stand behind it with half of the slack taken up. */ start: number;
  /** Pull of the engine and force of the brakes on each tonne, in newtons, at a time and a speed. */
  pull(time: number, speed: number): number; brake?(time: number): number;
  /** Grade under a place, rise over run. */ grade?(s: number): number;
  seconds: number; step?: number; stiffness?: number; damping?: number; resistance?: number;
};
export type Run = { seconds: number; /** Place of each vehicle's middle at a time. */ at(time: number): number[]; speeds(time: number): number[]; /** Force in each coupling: above zero it pulls, below zero it is pushed together. */ forces(time: number): number[]; /** Gap in each coupling, 0 to the slack when no force acts. */ gaps(time: number): number[] };
/** Let a train run. The motion is worked out once in small even steps and then read back at any time, forwards or backwards. */
export function run(o: RunOptions): Run {
  const n = o.specs.length, step = o.step ?? 1 / 400, keep = 8, count = Math.ceil(o.seconds / step), rows = Math.floor(count / keep) + 1, x = new Float64Array(n), v = new Float64Array(n), f = new Float64Array(n), { stiffness = 9e6, damping = 2.2e5, resistance = 22 } = o, grade = o.grade ?? (() => 0), mass = o.specs.map((s) => s.tonnes * 1000);
  const placed = new Float64Array(rows * n), speed = new Float64Array(rows * n), force = new Float64Array(rows * n), rest = o.specs.map((s, i) => (i ? (o.specs[i - 1].length + s.length) / 2 : 0));
  for (let i = 0; i < n; i++) x[i] = i ? x[i - 1] - rest[i] - o.slack / 2 : o.start;
  for (let k = 0; k <= count; k++) {
    f.fill(0);
    for (let i = 1; i < n; i++) { const gap = x[i - 1] - x[i] - rest[i], over = gap > o.slack ? gap - o.slack : gap < 0 ? gap : 0; if (over) { const w = stiffness * over + damping * (v[i - 1] - v[i]); f[i] = over > 0 ? Math.max(0, w) : Math.min(0, w); } }
    if (k % keep === 0) { const r = (k / keep) * n; placed.set(x, r); speed.set(v, r); force.set(f, r); }
    const t = k * step;
    for (let i = 0; i < n; i++) {
      const drive = (i ? 0 : o.pull(t, v[0])) + (i ? f[i] : 0) - (i + 1 < n ? f[i + 1] : 0) - mass[i] * 9.81 * grade(x[i]), hold = o.specs[i].tonnes * (resistance + (o.brake?.(t) ?? 0));
      // Friction works against the motion and can hold a wagon, but never push it.
      let next = v[i] + (drive / mass[i]) * step; const slow = (hold / mass[i]) * step;
      next = Math.abs(next) <= slow ? 0 : next - Math.sign(next) * slow;
      v[i] = next; x[i] += next * step;
    }
  }
  const read = (a: Float64Array, time: number) => { const q = Math.max(0, Math.min(rows - 1.000001, time / (step * keep))), i = Math.floor(q), t = q - i; return Array.from({ length: n }, (_, k) => a[i * n + k] * (1 - t) + a[(i + 1) * n + k] * t); };
  const at = (t: number) => read(placed, t);
  return { seconds: o.seconds, at, speeds: (t) => read(speed, t), forces: (t) => read(force, t).slice(1), gaps: (t) => { const p = at(t); return p.slice(1).map((q, i) => p[i] - q - rest[i + 1]); } };
}
/** Places of all vehicles when the train runs evenly and its couplings are tight. */
export function drawn(specs: VehicleSpec[], slack: number, head: number): number[] { const out = [head]; for (let i = 1; i < specs.length; i++) out.push(out[i - 1] - (specs[i - 1].length + specs[i].length) / 2 - slack); return out; }
