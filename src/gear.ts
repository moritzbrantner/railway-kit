// The motion of a steam engine's outside gear, after Walschaerts. Every rod keeps its length: each pose is found by crossing
// circles, never by an animation. X points forward, Y up, and the driven axle is the origin.
export type P = { x: number; y: number };
export type GearSpec = {
  /** Wheel radius, crank throw, and the main rod between crank pin and crosshead. */
  wheel: number; crank: number; rod: number;
  /** Height of the cylinder over the axles. */
  cylinder?: number;
  /** Trunnion of the expansion link, its foot under the trunnion, and half of its working length. */
  link: P; foot: P; half: number;
  /** Throw of the return crank about the axle. */
  throw: number;
  /** Height of the valve spindle, and where it stands when the valve is in the middle. */
  valve: P;
  /** Combination lever: from the valve pin up to the radius rod, and down to the union link. */
  above: number; below: number;
  /** Union link, and the arm under the crosshead that pulls it. */
  union: number; arm: P;
  /** The valve overlaps its ports by this much in the middle. */
  lap: number;
};
export type GearPose = {
  /** Angle of the crank, against the clock from straight ahead. */
  angle: number; crank: P; crosshead: P; eccentric: P; /** Lean of the expansion link. */ lean: number; foot: P; /** The block that slides in the link. */ die: P; radius: P; valve: P; union: P; arm: P;
};
const hypot = Math.hypot;
export class Gear {
  readonly eccentricRod: number; radiusRod: number; private readonly lead: number;
  /** Height of the radius rod's front pin in the dead centres. The slot of the link is an arc about it. */
  private hang: number;
  constructor(readonly spec: GearSpec) {
    const { link, foot, throw: e } = spec, f = { x: link.x + foot.x, y: link.y + foot.y }, l = hypot(f.x, f.y);
    // The link must stand in the middle at both dead centres. That holds exactly if the return crank is square to the line from the axle to its foot.
    this.eccentricRod = hypot(l, e);
    this.lead = Math.atan2(f.y, f.x) - Math.PI / 2;
    this.hang = spec.valve.y + spec.above;
    this.radiusRod = hypot(spec.valve.x - link.x, this.hang - link.y);
    // The lever leans in the dead centres, so its pin hangs a little lower than when it stands upright.
    for (let i = 0; i < 6; i++) { this.hang = (this.pose(0, 0).radius.y + this.pose(Math.PI, 0).radius.y) / 2; this.radiusRod = hypot(spec.valve.x - link.x, this.hang - link.y); }
  }
  /** Where everything is for one angle of the crank. `notch` runs from 1, full gear ahead, over 0, middle gear, to -1, full gear back. */
  pose(angle: number, notch = 1): GearPose {
    const { crank: r, rod, cylinder = 0, link, foot, half, throw: e, valve, above, below, union, arm } = this.spec;
    const crank = { x: r * Math.cos(angle), y: r * Math.sin(angle) }, crosshead = { x: crank.x + Math.sqrt(rod ** 2 - (crank.y - cylinder) ** 2), y: cylinder };
    const eccentric = { x: e * Math.cos(angle + this.lead), y: e * Math.sin(angle + this.lead) };
    // The foot of the link lies on a circle about the trunnion and on one about the return crank.
    const R = hypot(foot.x, foot.y), dx = link.x - eccentric.x, dy = link.y - eccentric.y, d = hypot(dx, dy), a = (this.eccentricRod ** 2 - R ** 2 + d ** 2) / (2 * d), h = Math.sqrt(Math.max(0, this.eccentricRod ** 2 - a ** 2)), mid = { x: eccentric.x + (dx / d) * a, y: eccentric.y + (dy / d) * a };
    const two = [1, -1].map((k) => ({ x: mid.x + (k * h * dy) / d, y: mid.y - (k * h * dx) / d })), rest = Math.atan2(foot.y, foot.x), turn = (p: P) => { const t = Math.atan2(p.y - link.y, p.x - link.x) - rest; return Math.atan2(Math.sin(t), Math.cos(t)); }, foots = Math.abs(turn(two[0])) < Math.abs(turn(two[1])) ? two[0] : two[1], lean = turn(foots);
    // The slot is an arc about the front end of the radius rod, so that notching up does not move the valve in the dead centre.
    const front = { x: valve.x - link.x, y: this.hang - link.y }, L = this.radiusRod, base = Math.atan2(-front.y, -front.x), step = (-notch * half) / L, slot = { x: front.x + L * Math.cos(base + step), y: front.y + L * Math.sin(base + step) }, c = Math.cos(lean), s = Math.sin(lean), die = { x: link.x + slot.x * c - slot.y * s, y: link.y + slot.x * s + slot.y * c };
    const pull = { x: crosshead.x + arm.x, y: crosshead.y + arm.y };
    // The combination lever hangs on three things at once: the spindle's guide, the radius rod and the union link.
    // The search begins where the crosshead has drawn its lower end, so that it finds the lever the right way up.
    let x = valve.x, t = -Math.asin(Math.max(-0.95, Math.min(0.95, (crosshead.x - rod) / (above + below))));
    for (let i = 0; i < 30; i++) {
      const f = (px: number, pt: number): [number, number] => { const sn = Math.sin(pt), cs = Math.cos(pt); return [hypot(px + above * sn - die.x, valve.y + above * cs - die.y) - L, hypot(px - below * sn - pull.x, valve.y - below * cs - pull.y) - union]; };
      const [f0, f1] = f(x, t), q = 1e-6, [ax, bx] = f(x + q, t), [at, bt] = f(x, t + q), a11 = (ax - f0) / q, a12 = (at - f0) / q, a21 = (bx - f1) / q, a22 = (bt - f1) / q, det = a11 * a22 - a12 * a21;
      x -= (f0 * a22 - f1 * a12) / det; t -= (f1 * a11 - f0 * a21) / det;
      if (Math.abs(f0) + Math.abs(f1) < 1e-10) break;
    }
    return { angle, crank, crosshead, eccentric, lean, foot: foots, die, radius: { x: x + above * Math.sin(t), y: valve.y + above * Math.cos(t) }, valve: { x, y: valve.y }, union: { x: x - below * Math.sin(t), y: valve.y - below * Math.cos(t) }, arm: pull };
  }
  /** How far a port is open to steam: above zero in front of the piston, below zero behind it. */
  steam(angle: number, notch = 1) { const v = this.pose(angle, notch).valve.x - this.middle(notch), { lap } = this.spec; return v > lap ? v - lap : v < -lap ? v + lap : 0; }
  private middles = new Map<number, number>();
  /** The valve is set so that it opens alike at both ends of the stroke. */
  middle(notch = 1) { let m = this.middles.get(notch); if (m === undefined) this.middles.set(notch, m = (this.pose(0, 1).valve.x + this.pose(Math.PI, 1).valve.x) / 2); return m; }
}
/** A gear for a wheel and a stroke, in the proportions of a tank or an express engine. `reach` is the length of the main rod. */
export function gearFor(wheel: number, crank: number, reach: number, cylinder = 0): GearSpec {
  const low = 0.17 + crank * 0.95, valve = { x: reach + crank * 0.55, y: cylinder + 0.5 }, lapLead = 0.03, arm = { x: -0.12, y: -0.13 };
  // The union link lies level in the middle of the stroke. The lap and the lead then set where the radius rod takes hold.
  const below = (valve.y - cylinder - arm.y) / 0.975, above = (below * lapLead) / (crank - lapLead);
  return { wheel, crank, rod: reach, cylinder, link: { x: reach * 0.56, y: valve.y + above }, foot: { x: -0.04, y: -low }, half: 0.17, throw: crank * 0.42, valve, above, below, union: valve.x - (reach + arm.x), arm, lap: 0.024 };
}
