# Railway kit

Railways that lay themselves and run. Give it a line over any land, and it lays the track, builds the bridges and the tunnels, sets the signals and drives the trains.

![A steam train on a viaduct in the mountains](docs/valley.jpg)

[Open the page](https://moritzbrantner.github.io/railway-kit/) to change everything below in the browser and to download any piece as a GLB file.

## What it can do

| System | What it does | What the tests check |
| --- | --- | --- |
| Lines (`line`, `works`) | Lays a line through corners with transition curves, cant and smooth changes of grade. Picks bank, cutting, bridge or tunnel from the land. | Curvature, cant and grade have no jumps. Every broken limit is reported with its place. |
| Finding a line (`seek`) | Moves the corners about and keeps the cheapest line that stays within its limits. | It goes round a hill, and stays straight on flat land. |
| Track (`track`) | Rails with their true section, whole sleepers at their spacing, joints or welded rail, ballast. | Sleepers never lie too close or too far apart, on any length. |
| Points and crossings (`points`) | Works out blades, frog and check rails for any radius and angle. | A wheelset rolls through both ways without touching what it should not. |
| Bridges (`bridge`, `portal`) | Stone arches, timber trestles, concrete girders and tunnel portals that fit the land. | Trains have room, and every pier reaches the ground. |
| Engines and trains (`engines`, `stock`, `train`, `gear`) | Bogies that steer, couplings with slack, and Walschaerts valve gear that notches up. | Wheels roll without slip. Rods keep their lengths. The valve opens by the same lead in every notch. |
| Interlocking (`interlock`, `station`) | Finds every route of a track plan, locks it, moves the points and barriers and then clears the signal. | All states of a station are walked through. No two conflicting signals are ever clear. |
| Stunt track (`stunt`) | Loops, rolls and banked turns, with a car that holds on only by its speed. | A round loop needs the speed that the formula gives. A car that is too slow comes off where the sum says. |

All of it follows from a seed and a time. The same seed gives the same railway, and any moment can be drawn directly.

## Four styles

| Style | Track and works | Trains and signals |
| --- | --- | --- |
| Alpine metre gauge | Steel sleepers, stone viaducts, stone portals | Tank engine, disc signals |
| Victorian main line | Bullhead rail in chairs, arches of cut stone | Engine with a tender, semaphores |
| American frontier | Rough sleepers, rail spiked down, timber trestles | Engine with a tall chimney, wooden blades |
| Modern electric | Concrete sleepers, concrete girders, overhead wire | Electric engine, lamp signals |

A style has its own gauge, limits, rail, bridges, engine and signals. It is not a change of colour.

## Use the files in a game

Download the archive from the [latest release](https://github.com/moritzbrantner/railway-kit/releases/latest). Files are glTF 2.0 with KTX2 textures. Lengths are in metres, Y is up, and vehicles and tunnel portals face along X. Signals face the other way, towards the train that comes. The tops of the rails are at Y = 0.

`kit.json` lists each piece with its levels of detail, its size, its shapes for collision, its clips and its `data`:

- Track has `start` and `end`, each with a place and a direction, so that the next piece can be joined to it.
- Points have the way of each route as a list of places, and the angle by which each blade turns.
- Vehicles have each wheel's node and radius. Turn a wheel by `-metres / radius` about Z. The `run` clip holds one turn of the driving wheels with all rods, and lasts `clipRunMetres`.
- Signals and barriers have the node and the angle of each part that moves, and a clip for the whole movement.
- Stunt track has its path and, for the loop, the least speed that holds a car on it.

## Use the code

```sh
bun add "git+https://github.com/moritzbrantner/railway-kit.git#<commit>" three
```

```ts
import { lay } from "railway-kit/railway";
import { seek } from "railway-kit/seek";
import { plain, style } from "railway-kit/styles";
import { works } from "railway-kit/works";

const alpine = style("alpine");
const ground = (x: number, z: number) => 12 * Math.sin(x / 60) * Math.cos(z / 45);
const { line } = seek({ x: -200, z: 0 }, { x: 200, z: 30 }, alpine.limits, ground, { seed: 7 });
const built = works(line, ground, alpine);

scene.add(lay(built, plain()).object);
console.log(line.faults, built.spans);
// `built.ground` is the land with its banks and cuttings, for your own terrain.
```

`plain()` gives plain colours. For the photographed materials, load the piece `finishes-alpine` and call `dress(readFinishes(scene), alpine)`.

A train is a list of vehicles. Each frame, call `vehicle.put(line, metres)` for the place of its middle:

```ts
import { engineOf } from "railway-kit/engines";
import { coach } from "railway-kit/stock";
import { drawn } from "railway-kit/train";

const finish = plain();
const train = [engineOf(alpine, finish), coach(alpine, finish), coach(alpine, finish)];
const places = drawn(train.map((v) => v.spec), 0, 0);
const draw = (head: number) => train.forEach((v, i) => v.put(line, head + places[i]));
```

`Interlocking` takes any plan of sections, joints and signals. `playStation` runs a timetable through it.

## Add a style or a piece

A style is one entry in `src/styles.ts`: its limits, its rail and sleeper, the kind of bridge, portal and signal, its colours, and which photograph dresses each role. Run `scripts/finishes.py` if it needs new photographs.

A piece is one `yield` in `src/pieces.ts` with its model, collision shapes, coarser levels and data. Then run:

```sh
bun install
bun run check          # types and tests
bunx asset-kit all     # files, page, pictures and archive in dist/
bunx asset-kit serve   # the page on this computer
```

## Limits

- Vehicles follow the track exactly. There is no sway, no springing and no derailing from speed.
- The slack of the couplings is worked out for straight pulling and braking, not for sharp curves.
- Points have two routes. There are no three-way points and no slips.
- The interlocking frees each section behind the train, but has no overlap beyond a signal.
- A line is found by trying corners, not by a full search, so a better one may exist.
- Engines are built after their type. None is a copy of one real engine.
- Trees, grass and water on the page are scenery and are not part of the files.

## Licences

The code and the models are under the MIT licence. The materials are made from photographs by [ambientCG](https://ambientcg.com) and [Poly Haven](https://polyhaven.com), both CC0. [asset-kit-core](https://github.com/moritzbrantner/asset-kit-core) builds the files and the page.
