// A way is anything that rails can follow: a place, a direction and an up for each metre along it.
// Main lines, sidings, the routes through a set of points and stunt tracks are all ways, so one track layer, one train
// and one bridge builder serve them all.
import * as THREE from "three";

export type Frame = {
  /** Middle of the track at the height of the rails' tops. */
  p: THREE.Vector3;
  /** The way ahead, up out of the track, and to the right. Unit vectors, square to each other. */
  ahead: THREE.Vector3; up: THREE.Vector3; right: THREE.Vector3;
};
export interface Way {
  readonly length: number;
  /** The end meets the beginning. */
  readonly closed: boolean;
  at(s: number): Frame;
}

const wrap = (s: number, length: number) => ((s % length) + length) % length;

/** Square a frame up from a direction and a rough idea of where up is. */
export function frameOf(p: THREE.Vector3, ahead: THREE.Vector3, up: THREE.Vector3): Frame {
  const a = ahead.clone().normalize(), right = new THREE.Vector3().crossVectors(a, up).normalize();
  return { p: p.clone(), ahead: a, right, up: new THREE.Vector3().crossVectors(right, a) };
}

/** A row of frames at even distances, read back with a curve through them. Reading is fast and the same every time. */
export class Row implements Way {
  readonly length: number;
  private readonly data: Float64Array;
  constructor(readonly count: number, readonly step: number, make: (s: number) => Frame, readonly closed = false) {
    this.length = (count - (closed ? 0 : 1)) * step;
    this.data = new Float64Array(count * 9);
    for (let i = 0; i < count; i++) {
      const { p, ahead, up } = make(i * step);
      this.data.set([p.x, p.y, p.z, ahead.x, ahead.y, ahead.z, up.x, up.y, up.z], i * 9);
    }
  }
  at(s: number): Frame {
    const { data, count, step, closed } = this;
    let over = 0;
    if (closed) s = wrap(s, this.length);
    else if (s < 0) { over = s; s = 0; } else if (s > this.length) { over = s - this.length; s = this.length; }
    const f = s / step, i = Math.min(closed ? count - 1 : count - 2, Math.floor(f)), j = (i + 1) % count, t = f - i, a = i * 9, b = j * 9;
    // A cubic between two rows that keeps their directions, so that curves stay round between them.
    const t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 1 - h0, h3 = t3 - t2, d0 = 6 * t2 - 6 * t, d1 = 3 * t2 - 4 * t + 1, d3 = 3 * t2 - 2 * t;
    const p = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3();
    for (let k = 0; k < 3; k++) {
      p.setComponent(k, data[a + k] * h0 + data[a + 3 + k] * h1 * step + data[b + k] * h2 + data[b + 3 + k] * h3 * step);
      w.setComponent(k, (data[a + k] - data[b + k]) * d0 / step + data[a + 3 + k] * d1 + data[b + 3 + k] * d3);
      up.setComponent(k, data[a + 6 + k] * (1 - t) + data[b + 6 + k] * t);
    }
    const frame = frameOf(p, w, up);
    // Beyond its ends a way runs on straight, so that a train can come from outside.
    if (over) frame.p.addScaledVector(frame.ahead, over);
    return frame;
  }
}

/** The same way from its other end. */
export function reversed(way: Way): Way {
  return { length: way.length, closed: way.closed, at(s) { const f = way.at(way.length - s); return { p: f.p, ahead: f.ahead.negate(), right: f.right.negate(), up: f.up }; } };
}
/** A part of a way. */
export const part = (way: Way, from: number, to: number): Way => ({ length: to - from, closed: false, at: (s) => way.at(from + s) });
/** Ways one after the other. Each has to begin where the last one ends. */
export function chain(ways: Way[], closed = false): Way {
  const starts = [0];
  for (const w of ways) starts.push(starts.at(-1)! + w.length);
  const length = starts.at(-1)!;
  return {
    length, closed,
    at(s) {
      if (closed) s = wrap(s, length);
      let i = 0;
      while (i < ways.length - 1 && s >= starts[i + 1]) i++;
      return ways[i].at(s - starts[i]);
    },
  };
}

/** Where the next point of the way lies that is `chord` metres away through the air. Bogies and axles sit on chords, not on arcs. */
export function chordBack(way: Way, s: number, chord: number): number {
  const from = way.at(s).p;
  let back = chord;
  for (let i = 0; i < 6; i++) {
    const d = from.distanceTo(way.at(s - back).p), miss = chord - d;
    back += miss;
    if (Math.abs(miss) < 1e-6) break;
  }
  return s - back;
}

/** The point of a way nearest to a place seen from above. A grid makes it fast enough to ask for every point of a landscape. */
export class Nearest {
  private readonly cells = new Map<number, number[]>();
  private readonly points: { x: number; y: number; z: number; ax: number; az: number }[] = [];
  constructor(readonly way: Way, readonly step = 2, readonly reach = 40) {
    const n = Math.ceil(way.length / step);
    for (let i = 0; i <= n; i++) { const { p, ahead } = way.at(Math.min(way.length, i * step)), l = Math.hypot(ahead.x, ahead.z) || 1; this.points.push({ x: p.x, y: p.y, z: p.z, ax: ahead.x / l, az: ahead.z / l }); }
    this.points.forEach((p, i) => {
      const k = this.key(Math.floor(p.x / reach), Math.floor(p.z / reach));
      const list = this.cells.get(k);
      if (list) list.push(i); else this.cells.set(k, [i]);
    });
  }
  private key(i: number, j: number) { return (i + 4096) * 8192 + j + 4096; }
  /** Metres along the way and to its right, or nothing if the way is out of reach. `accept` leaves parts of the way out. */
  find(x: number, z: number, accept?: (s: number) => boolean): { s: number; off: number; y: number } | undefined {
    const i = Math.floor(x / this.reach), j = Math.floor(z / this.reach);
    let best = Infinity, at = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const k of this.cells.get(this.key(i + a, j + b)) ?? []) {
      const p = this.points[k], d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best && (!accept || accept(k * this.step))) { best = d; at = k; }
    }
    if (at < 0 || best > this.reach ** 2) return;
    const p = this.points[at], dx = x - p.x, dz = z - p.z, along = dx * p.ax + dz * p.az, s = Math.max(0, Math.min(this.way.length, at * this.step + along));
    const q = this.points[Math.max(0, Math.min(this.points.length - 1, at + (along > 0 ? 1 : -1)))], t = Math.min(1, Math.abs(along) / this.step);
    return { s, off: dz * p.ax - dx * p.az, y: p.y + (q.y - p.y) * t };
  }
}
