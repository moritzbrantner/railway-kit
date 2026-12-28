// Signals and a level crossing, one construction for each style. A signal takes a share from 0, danger, to 1, clear, and
// everything on it moves or lights by that share. Its middle is the foot of the post, and it faces trains that run along +X.
import * as THREE from "three";
import { Batch, circle, type Finish, times, type Tint, type V3 } from "./mesh.ts";
import { rounded } from "./stock.ts";
import type { Role, Style } from "./styles.ts";

export type Signal = { object: THREE.Group; set(share: number): void; /** Nodes that move, with the turn from danger to clear. */ data: { node: string; axis: "x" | "y" | "z"; radians: number }[] };
const danger: Tint = [0.95, 0.07, 0.03], pale: Tint = [1.28, 1.27, 1.24], dark: Tint = [0.12, 0.12, 0.13];
/** A lamp behind two glasses reads as one that changes its colour, so each glass is a mesh of its own. */
function lights(finish: Finish, s: Style, parts: { name: string; role: Role; at: V3; radius: number; lit: (share: number) => boolean }[]) {
  const group = new THREE.Group(), list = parts.map((p) => {
    const make = (role: Role, tint: Tint) => { const b = new Batch(s.span, p.name); b.latheTo(role, p.at, [p.at[0] - 99, p.at[1], p.at[2]], [[p.radius, 0], [p.radius * 0.7, p.radius * 0.28], [0, p.radius * 0.4]], { sides: 20, tint }); const g = b.build(finish, p.name); g.name = p.name; return g; };
    const on = make(p.role, [1, 1, 1]), off = make("glass", p.role === "red" ? [2.2, 0.5, 0.4] : p.role === "green" ? [0.4, 1.6, 0.9] : [2, 1.4, 0.5]);
    off.name += "-off"; group.add(on, off);
    return { on, off, lit: p.lit };
  });
  return { group, set(share: number) { for (const l of list) { const k = l.lit(share); l.on.visible = k; l.off.visible = !k; } } };
}
function ladder(b: Batch, x: number, z: number, top: number, wide = 0.3) { for (const e of [-1, 1]) b.box("iron", [x, top / 2, z + (e * wide) / 2], [0.045, top, 0.012], { bevel: 0.002 }); const n = Math.floor(top / 0.29); for (let i = 1; i <= n; i++) b.rod("iron", [x, i * 0.29, z - wide / 2], [x, i * 0.29, z + wide / 2], 0.01, { sides: 5 }); }
export function signal(s: Style, finish: Finish, options: { detail?: number; high?: number } = {}): Signal {
  const { detail = 2 } = options, b = new Batch(s.span, `signal/${s.id}`, detail), object = new THREE.Group(), data: Signal["data"] = [], post = times(s.colours.post, 1.05);
  const mover = (name: string, at: V3, axis: "x" | "y" | "z", radians: number, draw: (c: Batch) => void) => { const c = new Batch(s.span, name, detail); draw(c); const g = c.build(finish, name); g.name = name; g.position.set(...at); object.add(g); data.push({ node: name, axis, radians }); return g; };
  const sets: ((k: number) => void)[] = [];
  object.name = `signal-${s.signal}`;
  const turn = (g: THREE.Object3D, axis: "x" | "y" | "z", radians: number) => sets.push((k) => { g.rotation[axis] = radians * k; });
  if (s.signal === "semaphore") {
    const h = options.high ?? 6.6;
    b.box("dressed", [0, 0.02, 0], [0.7, 0.24, 0.7], { bevel: 0.03 });
    // A square post that tapers, with a black foot and a finial.
    for (const [y0, y1, t, role] of [[0.1, 1.3, dark, "paint"], [1.3, h, post, "paint"]] as const) { const w = (y: number) => 0.15 - (y / h) * 0.05, p = (y: number): V3[] => [[-w(y), y, -w(y)], [-w(y), y, w(y)], [w(y), y, w(y)], [w(y), y, -w(y)]], [q, r] = [p(y0), p(y1)]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; b.face(role, [q[i], q[j], r[j], r[i]], undefined, t); } }
    b.move(0, h, 0, () => { b.lathe("paint", [[0.16, 0], [0.18, 0.04], [0.12, 0.08], [0.05, 0.12]], { tint: danger, sides: 16 }); b.lathe("iron", [[0.05, 0.12], [0.03, 0.2], [0.09, 0.3], [0.1, 0.36], [0.06, 0.44], [0.02, 0.5], [0.015, 0.72], [0, 0.76]], { sides: 14 }); });
    ladder(b, 0.42, 0, h - 0.4); for (const y of [2, 4, h - 0.6]) b.box("iron", [0.27, y, 0], [0.32, 0.03, 0.05], {});
    b.box("iron", [0.36, h - 1.15, 0], [0.62, 0.03, 0.62], { bevel: 0.006 }); for (const z of [-0.3, 0.3]) b.rod("iron", [0.64, h - 1.13, z], [0.64, h - 0.2, z], 0.014, { sides: 6 }); b.rod("iron", [0.64, h - 0.2, -0.3], [0.64, h - 0.2, 0.3], 0.014, { sides: 6 });
    // The arm is red with a white bar, and falls away from level when it clears. Its spectacle carries both glasses past the lamp.
    const y = h - 0.42, arm = mover("arm", [-0.17, y, 0], "x", -0.79, (c) => {
      c.within(new THREE.Matrix4().makeRotationY(-Math.PI / 2), () => { c.plate("paint", [[0.12, -0.12], [1.42, -0.15], [1.42, 0.15], [0.12, 0.12]], 0.025, { tint: danger }); c.plate("paint", [[1.08, -0.144], [1.2, -0.147], [1.2, 0.147], [1.08, 0.144]], 0.032, { tint: pale }); c.plate("iron", [[-0.48, -0.42], [-0.3, -0.5], [-0.12, -0.36], [0.16, -0.12], [0.16, 0.13], [-0.1, 0.13], [-0.42, -0.08]], 0.03, { holes: [circle(0.1, 16, [-0.24, -0.09]), circle(0.1, 16, [-0.31, -0.33])] }); c.move(-0.24, -0.09, 0, () => c.plate("red", circle(0.1, 16), 0.008, { bevel: 0 })); c.move(-0.31, -0.33, 0, () => c.plate("green", circle(0.1, 16), 0.008, { bevel: 0 })); }); c.latheTo("iron", [-0.05, 0, 0], [9, 0, 0], [[0, 0], [0.06, 0], [0.06, 0.12], [0, 0.12]], { sides: 14 });
    });
    turn(arm, "x", -0.79);
    b.box("iron", [-0.06, y - 0.12, -0.27], [0.16, 0.26, 0.2], { bevel: 0.02 }); b.box("lamp", [-0.145, y - 0.1, -0.24], [0.012, 0.12, 0.12], { bevel: 0 });
    const weight = mover("weight", [0, 1.55, 0.2], "z", 0.45, (c) => { c.beam("iron", [-0.2, 0.05, 0], [0.55, -0.08, 0], 0.03, 0.05); c.latheTo("iron", [0.5, -0.07, -0.05], [0.5, -0.07, 9], [[0, 0], [0.12, 0], [0.12, 0.1], [0, 0.1]], { sides: 18 }); });
    turn(weight, "z", 0.45);
    const rod = mover("pull-rod", [-0.1, 1.55, 0.18], "x", 0, (c) => c.rod("iron", [0, 0, 0], [0, y - 1.55, 0], 0.011, { sides: 6 })); sets.push((k) => { rod.position.y = 1.55 + 0.1 * k; });
  } else if (s.signal === "disc") {
    // A round board that turns its edge to the train when the way is clear, as mountain lines had it.
    const h = options.high ?? 4.1;
    b.box("dressed", [0, 0, 0], [0.6, 0.3, 0.6], { bevel: 0.04 }); b.lathe("paint", [[0.09, 0.14], [0.09, 0.9], [0.075, 0.92], [0.06, h - 0.9], [0.05, h - 0.9]], { sides: 14, tint: post }); b.lathe("paint", [[0.095, 0.14], [0.095, 0.7], [0.09, 0.72]], { sides: 14, tint: dark });
    ladder(b, 0.24, 0, h - 1.1, 0.26); for (const y of [0.9, 2.4]) b.box("iron", [0.13, y, 0], [0.22, 0.02, 0.04], {});
    const disc = mover("disc", [0, h - 0.9, 0], "y", Math.PI / 2, (c) => {
      c.rod("iron", [0, -0.05, 0], [0, 1.45, 0], 0.022); c.within(new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(-0.03, 0.72, 0), () => { c.plate("paint", circle(0.5, 40), 0.02, { tint: pale }); c.move(0, 0, 0.004, () => c.plate("paint", circle(0.43, 40), 0.02, { tint: danger })); c.move(0, 0, 0.0, () => { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; c.nut("iron", [Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.014], [0, 0, 1], 0.016); } }); }); c.latheTo("iron", [0, 1.42, 0], [0, 9, 0], [[0.03, 0], [0.05, 0.05], [0.02, 0.1], [0, 0.18]], { sides: 12 });
    });
    turn(disc, "y", Math.PI / 2);
    b.box("iron", [0.02, h - 0.55, 0.3], [0.2, 0.3, 0.2], { bevel: 0.02 }); b.box("iron", [0.02, h - 0.9, 0.16], [0.05, 0.03, 0.34], {}); b.latheTo("iron", [0.02, h - 0.4, 0.3], [0.02, 9, 0.3], [[0.1, 0], [0.05, 0.07], [0.05, 0.1], [0, 0.12]], { sides: 12 });
    const l = lights(finish, s, [{ name: "lamp-red", role: "red", at: [-0.085, h - 0.54, 0.3], radius: 0.075, lit: (k) => k < 0.5 }, { name: "lamp-green", role: "green", at: [-0.085, h - 0.54, 0.3], radius: 0.0751, lit: (k) => k >= 0.5 }]); object.add(l.group); sets.push(l.set);
    b.move(0.25, 0.55, 0.3, () => { b.box("iron", [0, 0, 0], [0.26, 0.3, 0.2], { bevel: 0.03 }); b.latheTo("iron", [0, 0.02, 0.1], [0, 0.02, 9], [[0.16, 0], [0.16, 0.04], [0.05, 0.05], [0, 0.05]], { sides: 18 }); });
  } else if (s.signal === "blade") {
    // A wooden blade on a tall round-edged mast, let down with a rope by the station agent.
    const h = options.high ?? 6.9;
    b.beam("timber", [0, -0.3, 0], [0, h, 0], 0.26, 0.26, { rough: 0.008, tint: [1.1, 1.05, 0.98] }); for (const e of [-1, 1]) { b.beam("timber", [0, 0.12, e * 0.1], [0, 0.12, e * 1.1], 0.2, 0.2, { rough: 0.008 }); b.beam("timber", [0, 1.5, e * 0.12], [0, 0.2, e * 0.95], 0.14, 0.14, { rough: 0.006 }); }
    ladder(b, 0.24, 0, h - 1.2, 0.34); b.box("plank", [0.4, h - 1.2, 0], [0.62, 0.05, 0.8], { tint: [0.9, 0.8, 0.7] }); b.lathe("paint", [[0.2, h], [0.2, h + 0.04], [0, h + 0.24]], { sides: 4, tint: danger });
    const arm = mover("arm", [-0.19, h - 0.45, 0], "x", -1.22, (c) => { c.within(new THREE.Matrix4().makeRotationY(-Math.PI / 2), () => { c.plate("boards", [[0.05, -0.1], [1.55, -0.16], [1.42, 0], [1.55, 0.16], [0.05, 0.1]], 0.035, { tint: danger }); c.plate("boards", [[1.05, -0.142], [1.2, -0.148], [1.2, 0.148], [1.05, 0.142]], 0.042, { tint: pale }); c.plate("iron", rounded(-0.32, -0.16, 0.1, 0.16, 0.05), 0.02, { holes: [circle(0.1, 16, [-0.17, 0])] }); c.move(-0.17, 0, 0, () => c.plate("red", circle(0.1, 16), 0.008, { bevel: 0 })); }); c.nut("rust", [-0.02, 0, 0], [-1, 0, 0], 0.05, 0.04); });
    turn(arm, "x", -1.22);
    b.box("iron", [-0.04, h - 0.45, -0.2], [0.16, 0.3, 0.18], { bevel: 0.02 }); b.box("lamp", [-0.125, h - 0.45, -0.2], [0.012, 0.14, 0.12], { bevel: 0 }); b.tube("plank", [[-0.12, h - 0.7, 0.16], [-0.14, h * 0.5, 0.18], [-0.1, 1.1, 0.16]], 0.012, { bend: 1, tint: [1.3, 1.2, 1] }); b.box("iron", [-0.08, 1.15, 0.16], [0.03, 0.3, 0.04], {});
  } else {
    // A head of three lamps with long hoods on a steel mast.
    const h = options.high ?? 5.2;
    b.box("dressed", [0, 0, 0], [0.8, 0.3, 0.8], { bevel: 0.04 }); for (const z of [-0.07, 0.07]) b.box("paint", [0, h / 2, z], [0.12, h, 0.012], { tint: post }); b.box("paint", [0, h / 2, 0], [0.012, h, 0.14], { tint: post }); b.box("rod", [0, 0.17, 0], [0.4, 0.03, 0.4], { tint: [0.8, 0.8, 0.8] }); ladder(b, 0.3, 0, h - 0.5, 0.34);
    b.within(new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(-0.12, h - 0.05, 0), () => { b.plate("paint", rounded(-0.36, -0.75, 0.36, 0.75, 0.16, 5), 0.03, { tint: dark }); b.move(0, 0, 0.004, () => b.plate("paint", [...rounded(-0.36, -0.75, 0.36, 0.75, 0.16, 5)], 0.026, { tint: pale, holes: [rounded(-0.325, -0.715, 0.325, 0.715, 0.13, 5)] })); });
    b.box("paint", [-0.02, h - 0.05, 0], [0.18, 1.2, 0.36], { tint: dark, bevel: 0.03 }); b.box("rod", [0.36, h - 0.95, 0], [0.62, 0.03, 0.6], { tint: [0.7, 0.7, 0.7] }); b.box("paint", [-0.03, 1.6, 0], [0.02, 0.34, 0.26], { tint: pale }); b.box("paint", [-0.042, 1.6, 0], [0.004, 0.26, 0.05], { tint: dark });
    for (const y of [0.4, 0, -0.4]) b.move(-0.135, h - 0.05 + y, 0, () => { const n = 12; for (let i = 0; i < n; i++) { const a0 = -0.35 + (i / n) * (Math.PI + 0.7), a1 = -0.35 + ((i + 1) / n) * (Math.PI + 0.7), p = (a: number, x: number, r: number): V3 => [-x, Math.sin(a) * r, Math.cos(a) * r], cut = (a: number) => 0.06 + 0.2 * Math.max(0, Math.sin(a) * 0.8 + 0.2); b.face("paint", [p(a0, 0, 0.13), p(a0, cut(a0), 0.128), p(a1, cut(a1), 0.128), p(a1, 0, 0.13)], undefined, dark); b.face("paint", [p(a1, 0, 0.126), p(a1, cut(a1), 0.124), p(a0, cut(a0), 0.124), p(a0, 0, 0.126)], undefined, times(dark, 0.7)); } });
    const l = lights(finish, s, [{ name: "lamp-green", role: "green", at: [-0.14, h + 0.35, 0], radius: 0.1, lit: (k) => k >= 0.5 }, { name: "lamp-amber", role: "amber", at: [-0.14, h - 0.05, 0], radius: 0.1, lit: () => false }, { name: "lamp-red", role: "red", at: [-0.14, h - 0.45, 0], radius: 0.1, lit: (k) => k < 0.5 }]); object.add(l.group); sets.push(l.set);
  }
  object.add(...b.build(finish, "post").children);
  const set = (k: number) => { for (const f of sets) f(k); };
  set(0);
  return { object, set, data: data.filter((d) => d.radians) };
}
export type Crossing = { object: THREE.Group; /** 0 open to the road, 1 closed. `time` makes the lamps blink while it is not open. */ set(share: number, time?: number): void; data: { node: string; axis: "z"; radians: number }[] };
/** A road over the track with a barrier on each side. The track runs along X and the road along Z. */
export function levelCrossing(s: Style, finish: Finish, options: { wide?: number; reach?: number; detail?: number } = {}): Crossing {
  const { wide = 5, reach = s.formation + 1.5, detail = 2 } = options, b = new Batch(s.span, `crossing/${s.id}`, detail), object = new THREE.Group(), g = s.limits.gauge / 2, head = s.rail.head, modern = s.signal === "light", deck: Role = modern ? "wall" : "plank", r = b.random;
  object.name = "level-crossing";
  // Boards between the rails and outside them leave room for the flanges.
  const strip = (z0: number, z1: number) => { if (modern) { const n = Math.round(wide / 1.2); for (let i = 0; i < n; i++) b.box(deck, [-wide / 2 + (wide * (i + 0.5)) / n, -0.07, (z0 + z1) / 2], [wide / n - 0.015, 0.13, z1 - z0], { bevel: 0.012, tint: [0.62, 0.62, 0.62] }); return; } const n = Math.max(1, Math.round((z1 - z0) / 0.21)); for (let i = 0; i < n; i++) { const t = 0.62 + 0.3 * r(); b.box(deck, [(r() - 0.5) * 0.05, -0.055, z0 + ((z1 - z0) * (i + 0.5)) / n], [wide + (r() - 0.5) * 0.1, 0.09, (z1 - z0) / n - 0.012], { bevel: 0.012, tint: [t, t * 0.92, t * 0.84] }); } };
  strip(-g + 0.065, g - 0.065); for (const e of [-1, 1]) { const a = g + head + 0.02, c = s.formation - 0.2; if (e > 0) strip(a, c); else strip(-c, -a); }
  const poles: THREE.Object3D[] = [], blink: THREE.Object3D[][] = [[], []];
  for (const e of [-1, 1]) {
    // Each barrier bars the whole road from its own side. It is balanced by a weight.
    const at: V3 = [e * (wide / 2 + 0.55), 0, e * (reach + 0.35)], length = wide + 0.9, name = e > 0 ? "barrier-right" : "barrier-left";
    b.move(...at, () => { b.box("dressed", [0, -0.12, 0], [0.7, 0.3, 0.7], { bevel: 0.04 }); if (modern) b.box("paint", [0, 0.5, 0], [0.42, 1.05, 0.5], { tint: s.colours.post, bevel: 0.03 }); b.rod("iron", [0, 0.98, -0.24], [0, 0.98, 0.24], 0.035); });
    if (!modern) for (const z of [-0.16, 0.16]) b.move(at[0], 0, at[2] + z, () => b.plate(s.crossing === "trestle" ? "timber" : "iron", [[-0.22, 0], [0.22, 0], [0.08, 1.06], [-0.08, 1.06]], 0.07));
    const c = new Batch(s.span, name, detail), n = Math.round(length / 0.55), square = !modern && s.crossing === "trestle";
    c.within(new THREE.Matrix4().makeScale(-e, 1, 1), () => {
      for (let i = 0; i < n; i++) { const x0 = 0.2 + (length * i) / n, x1 = 0.2 + (length * (i + 1)) / n, w = 0.075 - 0.03 * (i / n); if (square) c.beam("boards", [x0, 0, 0], [x1, 0, 0], w * 1.7, w * 1.9, { tint: i % 2 ? pale : danger, bevel: 0 }); else c.rod("paint", [x0, 0, 0], [x1, 0, 0], w, { tint: i % 2 ? pale : danger, sides: 14, open: i < n - 1 }); }
      c.beam("iron", [0.25, 0, 0], [-0.75, 0, 0], 0.07, 0.12); c.box("iron", [-0.78, -0.03, 0], [0.34, 0.42, 0.26], { bevel: 0.03 });
      if (!modern && !square) for (let i = 1; i < n; i++) c.rod("iron", [0.2 + (length * i) / n, 0, 0], [0.2 + (length * i) / n, -0.62, 0], 0.007, { sides: 5 });
    });
    const pole = c.build(finish, name); pole.name = name; pole.position.set(at[0], 0.98, at[2]); object.add(pole); poles.push(pole);
    // A cross and two lamps on the side that drivers come from.
    const px = e * (wide / 2 + 1.35), pz = e * (reach + 0.9); b.rod("paint", [px, -0.2, pz], [px, 3.05, pz], 0.045, { tint: s.colours.post, sides: 12 });
    b.within(new THREE.Matrix4().makeRotationY(e > 0 ? 0 : Math.PI).setPosition(px, 2.65, pz), () => { for (const a of [-0.55, 0.55]) b.within(new THREE.Matrix4().makeRotationZ(a).setPosition(0, 0, 0.05 + a * 0.012), () => { b.plate("paint", rounded(-0.62, -0.075, 0.62, 0.075, 0.03, 2), 0.02, { tint: pale }); for (const k of [-1, 1]) b.move(k * 0.52, 0, 0.0105, () => b.plate("paint", rounded(-0.1, -0.075, 0.1, 0.075, 0.03, 2), 0.004, { tint: danger, bevel: 0 })); }); if (modern || s.id === "alpine") { b.plate("paint", rounded(-0.45, -0.98, 0.45, -0.5, 0.2, 5), 0.03, { tint: dark }); for (const k of [-1, 1]) b.latheTo("iron", [k * 0.21, -0.74, 0.01], [k * 0.21, -0.74, 9], [[0.14, 0], [0.14, 0.05], [0.125, 0.05]], { sides: 18 }); } });
    if (modern || s.id === "alpine") for (const k of [-1, 1]) for (const [q, role] of [["on", "red"], ["off", "glass"]] as const) { const l = new Batch(s.span, "lamp"), x = px + e * k * 0.21; l.latheTo(role, [x, 1.91, pz + e * 0.03], [x, 1.91, e * 99], [[0.125, 0], [0.08, 0.03], [0, 0.04]], { sides: 18, tint: q === "on" ? [1, 1, 1] : [1.6, 0.5, 0.4] }); const m = l.build(finish, `lamp-${q}-${e > 0 ? "r" : "l"}${k > 0 ? 2 : 1}`); m.userData.on = q === "on"; blink[k > 0 ? 1 : 0].push(m); object.add(m); }
  }
  object.add(...b.build(finish, "crossing").children);
  const set = (share: number, time = 0) => {
    const k = share * share * (3 - 2 * share);
    // A pole turns up about the axis that the track gives it.
    poles.forEach((p, i) => { p.rotation.z = (i ? -1 : 1) * (Math.PI / 2) * 0.93 * (1 - k); });
    blink.forEach((list, i) => { const lit = share > 0.001 && Math.floor(time * 1.6) % 2 === i; for (const m of list) m.visible = lit === m.userData.on; });
  };
  set(0);
  return { object, set, data: poles.map((p, i) => ({ node: p.name, axis: "z" as const, radians: (i ? -1 : 1) * (Math.PI / 2) * 0.93 })) };
}
