import { defineKit } from "@moritzbrantner/asset-kit-core";
import { sources } from "./kit.sources.ts";
import { levelled } from "./scripts/levels.ts";
import { piecesOf } from "./src/pieces.ts";
import { dress, readFinishes, styles } from "./src/styles.ts";

export default defineKit({
  name: "railway-kit", title: "Railway", sources,
  grounds: ["grass", "forest", "dirt", "rock", "cobbles"],
  budget: { triangles: 130_000, materials: 16, megabytes: 300 },
  async *pieces(context) {
    for (const s of styles) for (const piece of piecesOf(s, dress(readFinishes((await context.load("parts", `finishes-${s.id}`)).scene), s))) yield levelled(piece);
  },
});
