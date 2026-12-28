import { showcase } from "@moritzbrantner/asset-kit-core/stage";
import { scenes } from "./scenes.ts";

await showcase({
  title: "Railway",
  tagline: "Give it a line over any land. It lays the track, builds the bridges and runs the trains.",
  repository: "https://github.com/moritzbrantner/railway-kit",
  theme: { accent: "#d08a3a", paper: "#171a1b", ink: "#efe9dd" },
  scenes,
});
