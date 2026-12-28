// Stunt track: loops, a roll and banked turns, and a car that holds on only by its speed.
import type { ShowScene, Stage, Values } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { formationDepth } from "../src/works.ts";
import { course, leastSpeed, pieces, ride, stuntCar, stuntTrack } from "../src/stunt.ts";
import { finishOf, styleChoice } from "./finish.ts";
import { place } from "./place.ts";

/** A loop, a roll, and a banked turn at either end that brings the track back. */
export const circuit = (height: number, sharp: number, lean: number) => course([pieces.straight(16), pieces.loop(height, sharp, -2.6), pieces.straight(9), pieces.turn(-Math.PI, 14, lean), pieces.straight(5), pieces.corkscrew(32, -1), pieces.straight(7), pieces.turn(-Math.PI, 13.8, lean)], { p: new THREE.Vector3(-16, 1.3, 9), ahead: new THREE.Vector3(1, 0, 0) }, { close: true });
async function build(stage: Stage, v: Values) {
  const { style, finish } = await finishOf(stage, String(v.style)), height = Number(v.height), sharp = Number(v.sharp), lean = (Number(v.lean) * Math.PI) / 180, way = circuit(height, sharp, lean), object = new THREE.Group(), laid = stuntTrack(way, style, finish, { seed: 2 }), car = stuntCar(style, finish), loop = way.marks.find((m) => m.name === "loop")!, need = leastSpeed(way, loop.from - 2, loop.to), speed = Number(v.speed), from = 1, seconds = 30;
  // A motor in the straight before the loop gives the speed that is asked for.
  const o = ride(way, { start: from, speed, seconds, held: v.held === true, drive: [{ from: 0, to: loop.from - 1, speed }, { from: loop.to + 1, to: way.length, speed: Math.max(speed, 13) }], floor: 0 });
  const land = await place(style, { eye: [-15, 4.2, 33], level: [-32, 34], look: [-8, 24], seed: 4, bare: true }); land.position.y = formationDepth(style);
  object.add(laid.object, car.object, land);
  const m = new THREE.Matrix4(), low = Math.min(...o.moments.filter((q) => !q.flying).map((q) => q.press));
  return {
    object, seconds,
    sample(t: number) {
      const q = o.at(t % seconds);
      if (q.flying) { const { ahead, up, p } = q.flying, right = new THREE.Vector3().crossVectors(ahead, up); m.makeBasis(ahead, up, right).setPosition(p.clone()); m.decompose(car.object.position, car.object.quaternion, car.object.scale); } else car.put(way, ((q.s % way.length) + way.length) % way.length, { from: 0 });
    },
    facts: () => ({ "Speed that the loop needs": `${need.toFixed(1)} m/s`, "Speed at its foot": `${speed.toFixed(1)} m/s`, "Lightest press on the track": `${low.toFixed(2)} g`, "Heaviest press": `${Math.max(...o.moments.filter((q) => !q.flying).map((q) => q.press)).toFixed(1)} g`, Rider: o.left === undefined ? "stays on" : `comes off ${way.at(o.left).p.y.toFixed(1)} m up` }),
  };
}
export const stunts: ShowScene = {
  id: "stunts", title: "Loops by speed alone", text: "The car has wheels on top of the rails and nothing below them. Make the loop higher or the car slower and it comes off, just where the sum says. A loop that tightens towards its top needs less speed than a circle.",
  mood: "day", ground: "none", turnSky: -20, haze: 0.0009, duration: 30, start: 2.3, camera: { position: [-15, 4.2, 33], target: [5, 5.6, -2], fov: 48 },
  controls: [styleChoice, { key: "height", label: "Height of the loop", type: "range", min: 6, max: 16, step: 0.5, value: 11, unit: "m" }, { key: "sharp", label: "Tightens to its top", type: "range", min: 1, max: 3, step: 0.1, value: 2.2 }, { key: "speed", label: "Speed at its foot", type: "range", min: 9, max: 24, step: 0.5, value: 17, unit: "m/s" }, { key: "lean", label: "Banking of the turns", type: "range", min: 0, max: 80, step: 5, value: 55, unit: "°" }, { key: "held", label: "Wheels below the rail too", type: "toggle", value: false }],
  build,
};
