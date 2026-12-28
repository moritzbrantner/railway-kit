import { defineKit, type MadePiece } from "@moritzbrantner/asset-kit-core";
import type * as THREE from "three";
import { sources } from "./kit.sources.ts";
import { flatWay, turnout } from "./src/points.ts";
import { dress, readFinishes, styles } from "./src/styles.ts";
import { layJunction, track } from "./src/track.ts";

export default defineKit({
  name: "railway-kit", title: "Railway", sources, budget: { triangles: 130_000, materials: 16, megabytes: 300 },
  async *pieces(context) {
    const { measure } = await import("@moritzbrantner/asset-kit-core"), box = (o: THREE.Object3D) => ({ boxes: [measure(o).bounds] });
    for (const s of styles) {
      const { scene } = await context.load("parts", `finishes-${s.id}`), finish = dress(readFinishes(scene), s);
      const piece = (key: string, title: string, family: string, rest: Omit<MadePiece, "key" | "title" | "family">): MadePiece => ({ key: `${s.id}-${key}`, title: `${s.title} ${title.toLowerCase()}`, family, tags: [s.id], ...rest });
      const panel = track(flatWay([{ length: 12, k: 0 }]), s, finish, { stones: 8 });
      yield piece("track-12m", "Track, 12 m", "Track", { model: panel, collision: box(panel), reduce: [{ share: 0.3, distance: 25 }, { share: 0.08, distance: 70 }], data: { gaugeMetres: s.limits.gauge, lengthMetres: 12 } });
      const metre = s.limits.gauge < 1.2, laid = layJunction(turnout({ gauge: s.limits.gauge, head: s.rail.head, radius: metre ? 100 : 190, angle: Math.atan(metre ? 1 / 6 : 1 / 9) }), s, finish);
      yield piece("points-right", "Points, right", "Track", { model: laid.object, keep: [...laid.blades, "stretcher"], collision: box(laid.object), reduce: [{ share: 0.3, distance: 25 }, { share: 0.08, distance: 70 }], data: laid.data });
    }
  },
});
