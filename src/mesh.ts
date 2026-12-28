// What a railway is cut from: blocks, beams, turned and bent stock, plates and long swept sections. Everything is collected
// by role into one mesh each. Texture coordinates are in metres with the grain along U, so a finish has the same scale on a
// bolt and on a bridge, and each corner carries a colour that multiplies the finish.
import { random, type Random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import type { Role } from "./styles.ts";

export type V3 = [number, number, number];
export type P2 = [number, number];
export type Tint = readonly [number, number, number];
export type Finish = (role: Role) => THREE.Material;
export const white: Tint = [1, 1, 1];
export const times = (a: Tint, k: number | Tint): Tint => (typeof k === "number" ? [a[0] * k, a[1] * k, a[2] * k] : [a[0] * k[0], a[1] * k[1], a[2] * k[2]]);
export const blend = (a: Tint, b: Tint, t: number): Tint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A colour for paint, whose finish is a light grey that this brings to the full value. */
export const paint = (hex: string): Tint => { const c = new THREE.Color(hex); return [c.r / 0.74, c.g / 0.74, c.b / 0.73]; };
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

class Part {
  position = new Float32Array(3 * 1024); normal = new Float32Array(3 * 1024); uv = new Float32Array(2 * 1024); color = new Uint16Array(4 * 1024); index: number[] = []; count = 0;
  room(extra: number) {
    const need = this.count + extra;
    if (need * 3 <= this.position.length) return;
    const size = Math.max(need, (this.position.length / 3) * 2), grow = <T extends Float32Array | Uint16Array>(a: T, b: T) => { b.set(a); return b; };
    this.position = grow(this.position, new Float32Array(size * 3)); this.normal = grow(this.normal, new Float32Array(size * 3)); this.uv = grow(this.uv, new Float32Array(size * 2)); this.color = grow(this.color, new Uint16Array(size * 4));
  }
}
const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), flat = new THREE.Vector3(), q = new THREE.Vector3(), qn = new THREE.Vector3();
export type BoxOptions = { bevel?: number; tint?: Tint; /** Leave a side out: x-, x+, y-, y+, z-, z+. */ skip?: string; loose?: number };
export type SweepOptions = { tint?: Tint | ((i: number, k: number) => Tint); /** Close the section to a loop. */ closed?: boolean; caps?: boolean; smooth?: boolean; /** Metres along the texture where the sweep begins. */ from?: number; /** The section's length runs along U and the way along V. */ turned?: boolean };

export class Batch {
  readonly parts = new Map<Role, Part>();
  readonly random: Random;
  /** Moves what is added. `within` nests. */
  matrix = new THREE.Matrix4();
  private normals = new THREE.Matrix3();
  private mirrored = false;
  tint: Tint = white;
  /** 2 draws every bevel and bolt, 1 leaves out what is small, 0 is for the distance. */
  constructor(readonly span: Record<Role, number>, seed: number | string = 1, readonly detail = 2) { this.random = random(`${seed}/batch`); }

  within(m: THREE.Matrix4, make: () => void) {
    const before = this.matrix;
    this.set(before.clone().multiply(m));
    make();
    this.set(before);
  }
  private set(m: THREE.Matrix4) { this.matrix = m; this.normals.getNormalMatrix(m); this.mirrored = m.determinant() < 0; }
  move(x: number, y: number, z: number, make: () => void) { this.within(new THREE.Matrix4().makeTranslation(x, y, z), make); }
  /** Turned about an axis and then moved. */
  turn(axis: "x" | "y" | "z", angle: number, at: V3, make: () => void) { const m = axis === "x" ? new THREE.Matrix4().makeRotationX(angle) : axis === "y" ? new THREE.Matrix4().makeRotationY(angle) : new THREE.Matrix4().makeRotationZ(angle); this.within(m.setPosition(...at), make); }
  /** The same thing on both sides of the track. */
  both(make: (side: 1 | -1) => void) { make(1); this.within(new THREE.Matrix4().makeScale(1, 1, -1), () => make(-1)); }

  part(role: Role) { let p = this.parts.get(role); if (!p) this.parts.set(role, p = new Part()); return p; }
  vertex(p: Part, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, tint: Tint) {
    p.room(1);
    const i = p.count++, t = this.tint;
    q.set(x, y, z).applyMatrix4(this.matrix); qn.set(nx, ny, nz).applyMatrix3(this.normals).normalize();
    p.position[i * 3] = q.x; p.position[i * 3 + 1] = q.y; p.position[i * 3 + 2] = q.z;
    p.normal[i * 3] = qn.x; p.normal[i * 3 + 1] = qn.y; p.normal[i * 3 + 2] = qn.z;
    p.uv[i * 2] = u; p.uv[i * 2 + 1] = v;
    for (let k = 0; k < 3; k++) p.color[i * 4 + k] = Math.round(Math.max(0, Math.min(1, tint[k] * t[k])) * 65535);
    p.color[i * 4 + 3] = 65535;
    return i;
  }
  tri(p: Part, a: number, b: number, c: number) { if (this.mirrored) p.index.push(a, c, b); else p.index.push(a, b, c); }
  /** A flat convex face, counterclockwise from outside. Without coordinates it takes them from its own plane, in metres. */
  face(role: Role, points: readonly V3[], uv?: readonly P2[], tint: Tint | readonly Tint[] = white, normal?: V3 | readonly V3[]) {
    flat.set(0, 0, 0);
    const [o] = points;
    for (let i = 1; i + 1 < points.length; i++) flat.add(e1.set(points[i][0] - o[0], points[i][1] - o[1], points[i][2] - o[2]).cross(e2.set(points[i + 1][0] - o[0], points[i + 1][1] - o[1], points[i + 1][2] - o[2])));
    if (flat.lengthSq() < 1e-18) return;
    flat.normalize();
    const p = this.part(role), s = this.span[role], [ax, ay, az] = [Math.abs(flat.x), Math.abs(flat.y), Math.abs(flat.z)], many = Array.isArray(tint[0]), each = Array.isArray(normal?.[0]), { x: fx, y: fy, z: fz } = flat;
    const at = points.map((c, i) => {
      const [u, v] = uv ? uv[i] : ay >= ax && ay >= az ? [c[0] / s, c[2] / s] : ax > az ? [c[2] / s, c[1] / s] : [c[0] / s, c[1] / s], n = each ? (normal as V3[])[i] : (normal as V3 | undefined) ?? [fx, fy, fz];
      return this.vertex(p, c[0], c[1], c[2], n[0], n[1], n[2], u, v, many ? (tint as Tint[])[i] : tint as Tint);
    });
    for (let i = 1; i + 1 < at.length; i++) this.tri(p, at[0], at[i], at[i + 1]);
  }

  /** A block with its edges taken off, because no real edge is sharp and the bevel is what catches the light. */
  box(role: Role, [cx, cy, cz]: V3, size: V3, { bevel, tint = white, skip = "", loose = 0 }: BoxOptions = {}) {
    const b = this.detail > 1 ? Math.min(bevel ?? Math.min(Math.min(...size) * 0.12, 0.012), Math.min(...size) * 0.45) : 0, h = size.map((n) => n / 2), r = this.random, off: V3 = [cx, cy, cz], shift: P2 = [r(), r()], s = this.span[role];
    const jig = loose ? Array.from({ length: 8 }, () => [(r() - 0.5) * loose, (r() - 0.5) * loose, (r() - 0.5) * loose] as V3) : undefined;
    const point = (axis: number, sign: V3): V3 => { const j = jig?.[(sign[0] > 0 ? 1 : 0) + (sign[1] > 0 ? 2 : 0) + (sign[2] > 0 ? 4 : 0)]; return [0, 1, 2].map((i) => off[i] + sign[i] * (i === axis ? h[i] : h[i] - b) + (j?.[i] ?? 0)) as V3; };
    // Wood and metal have their grain along the longest side. Courses of stone and brick lie flat, however tall the block is.
    const flat = role === "wall" || role === "brick", long = size[0] >= size[2] && (flat || size[0] >= size[1]) ? 0 : !flat && size[1] >= size[2] ? 1 : 2;
    const show = (points: V3[], way: V3, t: Tint) => {
      const [p0, p1, p2] = points, turn = e1.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).cross(e2.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2])).dot(q.set(...way)), loop = turn > 0 ? points : [...points].reverse();
      const major = [0, 1, 2].reduce((m, i) => (Math.abs(way[i]) > Math.abs(way[m]) + 1e-9 ? i : m), 0), rest = [0, 1, 2].filter((i) => i !== major), [ua, va] = rest[0] === long ? rest : rest[1] === long ? [rest[1], rest[0]] : major === 1 ? [0, 2] : major === 0 ? [2, 1] : [0, 1];
      this.face(role, loop, loop.map((c): P2 => [(c[ua] - off[ua]) / s + shift[0], (c[va] - off[va]) / s + shift[1]]), t);
    };
    for (let axis = 0; axis < 3; axis++) for (const e of [-1, 1]) {
      const m = (axis + 1) % 3, n = (axis + 2) % 3, sign = (x: number, y: number) => { const c: V3 = [0, 0, 0]; c[axis] = e; c[m] = x; c[n] = y; return c; }, way: V3 = [0, 0, 0];
      way[axis] = e;
      if (skip.includes("xyz"[axis] + (e < 0 ? "-" : "+"))) continue;
      show([sign(-1, -1), sign(1, -1), sign(1, 1), sign(-1, 1)].map((c) => point(axis, c)), way, tint);
      if (b) for (const t of [-1, 1]) { const lean: V3 = [...way]; lean[m] = t; show([point(axis, sign(t, -1)), point(axis, sign(t, 1)), point(m, sign(t, 1)), point(m, sign(t, -1))], lean, times(tint, 1.12)); }
    }
    if (b && !skip) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) show([0, 1, 2].map((axis) => point(axis, [x, y, z])), [x, y, z], times(tint, 1.12));
  }

  /** A square timber or bar between two points, `wide` across and `deep` along `up`. `rough` is the unevenness of hewn wood in metres. */
  beam(role: Role, from: V3, to: V3, wide: number, deep: number, options: { up?: V3; tint?: Tint; bevel?: number; rough?: number; caps?: Role } = {}) {
    const a = V(...from), way = V(...to).sub(a), length = way.length();
    if (length < 1e-4) return;
    const x = way.clone().divideScalar(length), hint = options.up ? V(...options.up) : Math.abs(x.y) > 0.92 ? V(1, 0, 0) : V(0, 1, 0), z = new THREE.Vector3().crossVectors(x, hint).normalize(), y = new THREE.Vector3().crossVectors(z, x), { rough = 0, tint = white } = options;
    const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(a);
    this.within(m, () => {
      if (!rough || this.detail < 2) { this.box(role, [length / 2, 0, 0], [length, deep, wide], { bevel: options.bevel ?? Math.min(wide, deep) * 0.08, tint }); return; }
      const r = this.random, n = Math.max(2, Math.min(5, Math.round(length / 0.8))), w = wide / 2, d = deep / 2, c = Math.min(w, d) * 0.16, section: P2[] = [[w, -d + c], [w, d - c], [w - c, d], [-w + c, d], [-w, d - c], [-w, -d + c], [-w + c, -d], [w - c, -d]], s = this.span[role], shift: P2 = [r(), r()];
      const rings = Array.from({ length: n + 1 }, (_, j) => { const oy = (r() - 0.5) * 2 * rough * (j && j < n ? 1 : 0.4), oz = (r() - 0.5) * 2 * rough * (j && j < n ? 1 : 0.4), k = 1 + (r() - 0.5) * 0.07; return section.map(([u, v]): V3 => [(length * j) / n, v * k + oy, u * k + oz]); });
      let round = 0;
      for (let i = 0; i < 8; i++) {
        const k = (i + 1) % 8, side = Math.hypot(section[k][0] - section[i][0], section[k][1] - section[i][1]) / s, t = i % 2 ? times(tint, 1.12) : tint;
        for (let j = 0; j < n; j++) { const u0 = shift[0] + (length * j) / n / s, u1 = shift[0] + (length * (j + 1)) / n / s, v0 = shift[1] + round, v1 = v0 + side; this.face(role, [rings[j][i], rings[j + 1][i], rings[j + 1][k], rings[j][k]], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], t); }
        round += side;
      }
      this.face(options.caps ?? role, rings[0], undefined, times(tint, 0.85));
      this.face(options.caps ?? role, rings[n].slice().reverse(), undefined, times(tint, 0.85));
    });
  }

  /** Turned stock: [radius, height] pairs round the Y axis. Corners sharper than about 30 degrees stay crisp. */
  lathe(role: Role, profile: P2[], options: { sides?: number; tint?: Tint; from?: number; to?: number } = {}) {
    const { sides = 20, tint = white, from = 0, to = Math.PI * 2 } = options, n = Math.max(4, this.detail > 1 ? sides : Math.ceil(sides * (this.detail ? 0.6 : 0.4))), s = this.span[role], p = this.part(role), seg = profile.slice(1).map((b, i) => { const a = profile[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9; return { a, b, l, nr: (b[1] - a[1]) / l, ny: -(b[0] - a[0]) / l }; }).filter((g) => g.l > 1e-7);
    let along = 0;
    seg.forEach((g, i) => {
      const before = seg[i - 1], after = seg[i + 1], soft = (h?: typeof g) => (h && h.nr * g.nr + h.ny * g.ny > 0.86 ? h : undefined), mean = (h?: typeof g): P2 => { if (!h) return [g.nr, g.ny]; const x = g.nr + h.nr, y = g.ny + h.ny, l = Math.hypot(x, y); return [x / l, y / l]; };
      const na = mean(soft(before)), nb = mean(soft(after)), widest = Math.max(g.a[0], g.b[0]), round = Math.max(0.25, Math.round(((to - from) * widest) / s * 4) / 4), first = p.count;
      for (const [[r, y], [nr, ny], v] of [[g.a, na, along], [g.b, nb, along + g.l]] as const) for (let j = 0; j <= n; j++) { const a = from + ((to - from) * j) / n, sn = Math.sin(a), c = Math.cos(a); this.vertex(p, r * sn, y, r * c, nr * sn, ny, nr * c, (j / n) * round, v / s, tint); }
      for (let j = 0; j < n; j++) { const a = first + j, b = a + n + 1; if (g.a[0] > 1e-6) this.tri(p, a, a + 1, b + 1); if (g.b[0] > 1e-6) this.tri(p, a, b + 1, b); }
      along += g.l;
    });
  }
  /** Turned stock whose axis runs from one point towards another. */
  latheTo(role: Role, from: V3, to: V3, profile: P2[], options: { sides?: number; tint?: Tint } = {}) {
    const a = V(...from), way = V(...to).sub(a).normalize();
    this.within(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way)).setPosition(a), () => this.lathe(role, profile, options));
  }
  rod(role: Role, from: V3, to: V3, radius: number, options: { sides?: number; tint?: Tint; end?: number; open?: boolean } = {}) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]), end = options.end ?? radius;
    this.latheTo(role, from, to, options.open ? [[radius, 0], [end, length]] : [[0, 0], [radius, 0], [end, length], [0, length]], { sides: options.sides ?? 10, tint: options.tint });
  }
  /** A pipe or wire bent along points. */
  tube(role: Role, points: V3[], radius: number, options: { sides?: number; tint?: Tint; bend?: number; steps?: number } = {}) {
    if (points.length < 2) return;
    const { sides = 8, tint = white, bend = 0 } = options, line: THREE.Vector3[] = [];
    points.forEach((c, i) => {
      const at = V(...c);
      if (!bend || !i || i === points.length - 1) { line.push(at); return; }
      const a = V(...points[i - 1]).sub(at), b = V(...points[i + 1]).sub(at), reach = Math.min(bend, a.length() * 0.48, b.length() * 0.48), p0 = at.clone().addScaledVector(a.normalize(), reach), p1 = at.clone().addScaledVector(b.normalize(), reach), steps = options.steps ?? 5;
      for (let k = 0; k <= steps; k++) { const t = k / steps; line.push(p0.clone().multiplyScalar((1 - t) ** 2).addScaledVector(at, 2 * t * (1 - t)).addScaledVector(p1, t * t)); }
    });
    const p = this.part(role), s = this.span[role], n = this.detail > 1 ? sides : Math.max(4, Math.ceil(sides * 0.6)), side = new THREE.Vector3(), up = new THREE.Vector3(), way = new THREE.Vector3(), first = p.count;
    let along = 0;
    line.forEach((c, i) => {
      way.subVectors(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)]).normalize();
      if (!i) side.crossVectors(way, Math.abs(way.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(); else side.addScaledVector(way, -side.dot(way)).normalize();
      up.crossVectors(side, way);
      if (i) along += c.distanceTo(line[i - 1]);
      for (let j = 0; j <= n; j++) { const a = (j / n) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), nx = side.x * x + up.x * y, ny = side.y * x + up.y * y, nz = side.z * x + up.z * y; this.vertex(p, c.x + nx * radius, c.y + ny * radius, c.z + nz * radius, nx, ny, nz, along / s, ((j / n) * Math.max(0.15, 2 * Math.PI * radius)) / s, tint); }
    });
    for (let i = 0; i + 1 < line.length; i++) for (let j = 0; j < n; j++) { const a = first + i * (n + 1) + j, b = a + n + 1; this.tri(p, a, a + 1, b + 1); this.tri(p, a, b + 1, b); }
  }

  /** A plate cut along an outline in the XY plane, centred on Z. Corners below about 30 degrees are shaded round. */
  plate(role: Role, outline: P2[], thickness: number, options: { holes?: P2[][]; tint?: Tint; bevel?: number; back?: boolean } = {}) {
    const { tint = white, back = true } = options, area = (l: P2[]) => l.reduce((n, a, i) => { const b = l[(i + 1) % l.length]; return n + a[0] * b[1] - b[0] * a[1]; }, 0), outer = area(outline) > 0 ? outline : [...outline].reverse(), holes = (options.holes ?? []).map((h) => (area(h) < 0 ? h : [...h].reverse()));
    const s = this.span[role], half = thickness / 2, b = this.detail > 1 ? Math.min(options.bevel ?? Math.min(thickness * 0.15, 0.006), half * 0.9) : 0, p = this.part(role);
    const inset = (loop: P2[]): P2[] => (b ? loop.map((c, i) => { const a = loop[(i + loop.length - 1) % loop.length], d = loop[(i + 1) % loop.length], l1 = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, l2 = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1, n1: P2 = [(c[1] - a[1]) / l1, -(c[0] - a[0]) / l1], n2: P2 = [(d[1] - c[1]) / l2, -(d[0] - c[0]) / l2], x = n1[0] + n2[0], y = n1[1] + n2[1], k = 2 / Math.max(0.5, x * x + y * y); return [c[0] - x * k * b, c[1] - y * k * b]; }) : loop);
    const face = [outer, ...holes].map(inset), contour = face[0].map((c) => new THREE.Vector2(...c)), triangles = THREE.ShapeUtils.triangulateShape(contour, face.slice(1).map((h) => h.map((c) => new THREE.Vector2(...c)))), all = face.flat();
    for (const side of back ? [1, -1] : [1]) {
      const first = p.count;
      for (const [x, y] of all) this.vertex(p, x, y, side * half, 0, 0, side, x / s, y / s, tint);
      for (const [i, j, k] of triangles) if (side > 0) this.tri(p, first + i, first + j, first + k); else this.tri(p, first + i, first + k, first + j);
    }
    [outer, ...holes].forEach((loop, which) => {
      const near = face[which], n = loop.length, way = loop.map((a, i) => { const c = loop[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l] as P2; });
      let along = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, w = way[i], soft = (o: P2): P2 => (o[0] * w[0] + o[1] * w[1] > 0.86 ? [(o[0] + w[0]) / 2, (o[1] + w[1]) / 2] : w), na = soft(way[(i + n - 1) % n]), nb = soft(way[j]), l = Math.hypot(loop[j][0] - loop[i][0], loop[j][1] - loop[i][1]), u0 = along / s, u1 = (along + l) / s, upright = (role === "wall" || role === "brick") && Math.abs(w[0]) > 0.7, climb = Math.sign(w[0]) || 1;
        const strip = (p0: P2, z0: number, p1: P2, z1: number, lean: number, t: Tint, v0: number, v1: number) => this.face(role, [[...p0, z0], [...(p0 === near[i] ? near[j] : loop[j]), z0], [...p1, z1] as V3, [...(p1 === near[j] ? near[i] : loop[i]), z1]], upright ? [[v0, u0 * climb], [v0, u1 * climb], [v1, u1 * climb], [v1, u0 * climb]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], t, [[na[0], na[1], lean], [nb[0], nb[1], lean], [nb[0], nb[1], lean], [na[0], na[1], lean]].map((m) => { const k = Math.hypot(...m); return [m[0] / k, m[1] / k, m[2] / k] as V3; }));
        strip(loop[i], -half + b, loop[j], half - b, 0, tint, 0, thickness / s);
        if (b) { strip(loop[i], half - b, near[j], half, 1, times(tint, 1.12), 0, b / s); if (back) strip(near[i], -half, loop[j], -half + b, -1, times(tint, 1.12), 0, b / s); }
        along += l;
      }
    });
  }

  /** A section carried along a row of places. `section(i)` gives [right, up] pairs. Its order runs clockwise seen along the way, so that faces look outwards. */
  sweep(role: Role, rows: { p: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; ahead?: THREE.Vector3 }[], section: P2[] | ((i: number) => P2[]), options: SweepOptions = {}) {
    const { closed = true, caps = closed, smooth = false, from = 0, tint = white } = options, s = this.span[role], p = this.part(role), at = typeof section === "function" ? section : () => section, n = at(0).length, edges = closed ? n : n - 1;
    const places = rows.map((r, i) => at(i).map(([x, y]) => r.p.clone().addScaledVector(r.right, x).addScaledVector(r.up, y))), run = [from];
    for (let i = 1; i < rows.length; i++) run.push(run[i - 1] + rows[i].p.distanceTo(rows[i - 1].p));
    const wide = [0], base = at(0);
    for (let k = 0; k < edges; k++) wide.push(wide[k] + Math.hypot(base[(k + 1) % n][0] - base[k][0], base[(k + 1) % n][1] - base[k][1]));
    const edgeNormal = (i: number, k: number) => { const c = at(i), a = c[k % n], b = c[(k + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] as P2; };
    for (let k = 0; k < edges; k++) {
      const first = p.count, j = (k + 1) % n;
      for (let i = 0; i < rows.length; i++) {
        const own = edgeNormal(i, k), soft = (m: number): P2 => { if (!smooth && !closed && m < 0) return own; const o = closed ? edgeNormal(i, (m + n) % n) : m < 0 || m >= edges ? own : edgeNormal(i, m), limit = smooth ? 0.3 : 0.87; return o[0] * own[0] + o[1] * own[1] > limit ? [o[0] + own[0], o[1] + own[1]] : own; }, na = soft(k - 1), nb = soft(k + 1), { right, up } = rows[i];
        for (const [c, m, w] of [[k, na, wide[k]], [j, nb, wide[k + 1]]] as const) { const v = places[i][c], t = typeof tint === "function" ? tint(i, c) : tint, nx = right.x * m[0] + up.x * m[1], ny = right.y * m[0] + up.y * m[1], nz = right.z * m[0] + up.z * m[1]; if (options.turned) this.vertex(p, v.x, v.y, v.z, nx, ny, nz, w / s, run[i] / s, t); else this.vertex(p, v.x, v.y, v.z, nx, ny, nz, run[i] / s, w / s, t); }
      }
      for (let i = 0; i + 1 < rows.length; i++) { const a = first + i * 2, b = a + 2; this.tri(p, a, b + 1, b); this.tri(p, a, a + 1, b + 1); }
    }
    if (caps) for (const [i, out] of [[0, -1], [rows.length - 1, 1]] as const) {
      const c = at(i), contour = c.map((v) => new THREE.Vector2(...v)), order = THREE.ShapeUtils.isClockWise(contour) ? c.map((_, k) => n - 1 - k) : c.map((_, k) => k), triangles = THREE.ShapeUtils.triangulateShape(order.map((k) => contour[k]), []), first = p.count, r = rows[i], w = new THREE.Vector3().crossVectors(r.up, r.right).multiplyScalar(out);
      for (const k of order) { const v = places[i][k], t = typeof tint === "function" ? tint(i, k) : tint; this.vertex(p, v.x, v.y, v.z, w.x, w.y, w.z, c[k][0] / s, c[k][1] / s, t); }
      // Right and up span the section with the way ahead behind it, so counterclockwise there looks back.
      for (const [a, b, d] of triangles) if (out < 0) this.tri(p, first + a, first + b, first + d); else this.tri(p, first + a, first + d, first + b);
    }
  }
  /** Domed heads of rivets and bolts. */
  rivets(role: Role, points: V3[], radius: number, facing: V3 = [0, 0, 1], tint: Tint = white) {
    if (this.detail < 2) return;
    for (const c of points) this.latheTo(role, c, [c[0] + facing[0], c[1] + facing[1], c[2] + facing[2]], [[radius, 0], [radius * 0.75, radius * 0.5], [0, radius * 0.68]], { sides: 6, tint });
  }
  /** A six-sided nut or bolt head. */
  nut(role: Role, at: V3, facing: V3, radius: number, high = radius * 0.8, tint: Tint = white) {
    if (this.detail < 2) return;
    this.latheTo(role, at, [at[0] + facing[0], at[1] + facing[1], at[2] + facing[2]], [[radius, 0], [radius, high], [0, high * 1.05]], { sides: 6, tint });
  }

  get triangles() { let n = 0; for (const p of this.parts.values()) n += p.index.length / 3; return n; }
  /** One mesh for each role that was used. */
  build(finish: Finish, name = ""): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [role, p] of this.parts) if (p.index.length) group.add(new THREE.Mesh(this.geometry(role), finish(role)));
    for (const mesh of group.children) mesh.name = `${name || "part"}:${((mesh as THREE.Mesh).material as THREE.Material).name}`;
    return group;
  }
  geometry(role: Role) {
    const p = this.part(role), g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p.position.slice(0, p.count * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(p.normal.slice(0, p.count * 3), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(p.uv.slice(0, p.count * 2), 2));
    g.setAttribute("color", new THREE.BufferAttribute(p.color.slice(0, p.count * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(p.count > 65535 ? Uint32Array.from(p.index) : Uint16Array.from(p.index), 1));
    return g;
  }
}
/** Points on a circle or an arc, counterclockwise from +X. */
export const circle = (radius: number, n: number, [x, y]: P2 = [0, 0], from = 0, to = Math.PI * 2): P2[] => Array.from({ length: to - from >= Math.PI * 2 - 1e-9 ? n : n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [x + Math.cos(a) * radius, y + Math.sin(a) * radius]; });
