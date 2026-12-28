// A whole line, laid: track on its bed, bridges under it where the land falls away, portals and linings where it rises, and
// wire over it if its style has any. And the land itself as a mesh.
import * as THREE from "three";
import { type Bridge, bridge } from "./bridge.ts";
import type { Finish } from "./mesh.ts";
import { lining, portal } from "./portal.ts";
import { track } from "./track.ts";
import { wires } from "./wires.ts";
import type { Works } from "./works.ts";

export type LaidLine = { object: THREE.Group; bridges: (Bridge & { from: number; to: number })[]; tunnels: number; /** Places of the wire's supports. */ masts: number[] };
export type LayOptions = { seed?: number; detail?: number; /** Only a part of the line. */ from?: number; to?: number; stones?: number; /** Leave out what stands on the formation, for stretches where points lie. */ gaps?: [number, number][]; wires?: boolean };
export function lay(w: Works, finish: Finish, options: LayOptions = {}): LaidLine {
  const { line, style, spans } = w, { seed = 1, detail = 2, from = 0, to = line.length, gaps = [] } = options, object = new THREE.Group(), bridges: LaidLine["bridges"] = [];
  let tunnels = 0;
  object.name = "line";
  const cuts = (a: number, c: number): [number, number][] => { let list: [number, number][] = [[a, c]]; for (const [g, h] of gaps) list = list.flatMap(([x, y]): [number, number][] => (h <= x || g >= y ? [[x, y]] : [...(g > x ? [[x, g] as [number, number]] : []), ...(h < y ? [[h, y] as [number, number]] : [])])); return list; };
  spans.forEach((span, i) => {
    const a = Math.max(from, span.from), c = Math.min(to, span.to);
    if (c - a < 0.5) return;
    let made: Bridge | undefined;
    if (span.kind === "bridge") { made = bridge(line, a, c, w.ground, style, finish, { seed: seed + i, detail }); bridges.push({ ...made, from: a, to: c }); object.add(made.object); }
    if (span.kind === "tunnel") {
      tunnels++;
      const ends: [boolean, boolean] = [span.from > 0 && a === span.from, span.to < line.length && c === span.to];
      object.add(lining(line, a, c, style, finish, { ends, seed: seed + i, detail }));
      if (ends[0]) object.add(portal(line, span.from, 1, style, finish, { seed: seed + i, detail }));
      if (ends[1]) object.add(portal(line, span.to, -1, style, finish, { seed: seed + i + 50, detail }));
    }
    for (const [x, y] of cuts(a, c)) object.add(track(line, style, finish, { from: x, to: y, seed: seed * 100 + i, detail, caps: false, ...(made ? (made.open ? { ballast: false, sleepers: false } : { walls: true, half: made.room }) : {}), ...(options.stones !== undefined ? { stones: options.stones } : span.kind === "tunnel" ? { stones: 0 } : {}) }));
  });
  const wire = style.wires && options.wires !== false ? wires(line, style, finish, from + 4, to - 4, { seed, detail, hung: (s) => w.kindAt(s).kind === "tunnel" }) : undefined;
  if (wire) object.add(wire.object);
  return { object, bridges, tunnels, masts: wire?.places ?? [] };
}

/** The land about a line as one mesh, broken cleanly along the wall of each portal. `mix` receives how much a corner was dug (below 0) or filled (above 0), in metres, and its slope. */
export function land(w: Works, area: { x0: number; x1: number; z0: number; z1: number }, cell: number, mix?: (x: number, z: number, moved: number, y: number) => [number, number, number]): THREE.BufferGeometry {
  const nx = Math.round((area.x1 - area.x0) / cell), nz = Math.round((area.z1 - area.z0) / cell), dx = (area.x1 - area.x0) / nx, dz = (area.z1 - area.z0) / nz, position: number[] = [], color: number[] = [], index: number[] = [], span = 14;
  const put = (x: number, y: number, z: number) => { position.push(x, y, z); if (mix) color.push(...mix(x, z, y - w.natural(x, z), y)); return position.length / 3 - 1; };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = area.x0 + i * dx, z = area.z0 + j * dz; put(x, w.ground(x, z), z); }
  const mouths = w.mouths.map(({ s, dir }) => { const { p, ahead } = w.line.at(s), l = Math.hypot(ahead.x, ahead.z); return { x: p.x, z: p.z, ax: (ahead.x / l) * dir, az: (ahead.z / l) * dir }; });
  const add = (tri: number[]) => {
    for (const m of mouths) {
      const at = tri.map((v) => { const x = position[v * 3] - m.x, z = position[v * 3 + 2] - m.z; return { x: position[v * 3], z: position[v * 3 + 2], d: x * m.ax + z * m.az, off: Math.abs(z * m.ax - x * m.az) }; });
      if (at.some((a) => a.off > span) || at.every((a) => a.d > 0) || at.every((a) => a.d <= 0)) continue;
      // Cut the triangle along the wall and read each half from its own side.
      for (const side of [-1, 1]) {
        const poly: { x: number; z: number; cut: boolean }[] = [];
        at.forEach((a, i) => { const b = at[(i + 1) % 3], ina = a.d * side > 0 || (side < 0 && a.d === 0), inb = b.d * side > 0 || (side < 0 && b.d === 0); if (ina) poly.push({ x: a.x, z: a.z, cut: false }); if (ina !== inb) { const t = a.d / (a.d - b.d); poly.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, cut: true }); } });
        const ids = poly.map(({ x, z, cut }) => put(x, w.ground(x + (cut ? m.ax * side * 0.03 : 0), z + (cut ? m.az * side * 0.03 : 0)), z));
        for (let i = 1; i + 1 < ids.length; i++) index.push(ids[0], ids[i], ids[i + 1]);
      }
      return;
    }
    index.push(...tri);
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1, y = (v: number) => position[v * 3 + 1];
    // The shorter diagonal keeps the edges of banks straight.
    if (Math.abs(y(a) - y(d)) < Math.abs(y(b) - y(c))) { add([a, c, d]); add([a, d, b]); } else { add([a, c, b]); add([b, c, d]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  if (mix) g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
