import type { Source } from "@moritzbrantner/asset-kit-core";
import { styles } from "./src/styles.ts";

// `KIT_SOURCES=<folder>` reads the archives from a folder while they are being changed.
const local = process.env.KIT_SOURCES, from = (file: string) => (local ? new URL(file, `file://${local.replace(/\/?$/, "/")}`).href : `https://github.com/moritzbrantner/railway-kit/releases/download/sources-v1/${file}`);
export const sources: Source[] = [
  { name: "parts", url: from("railway-finishes.tar"), sha256: "23570805f5f71a14285724489b2538ffed898a881c1593515271d9e5e507a293", license: "CC0-1.0", credit: "Photographs by ambientCG and Poly Haven", publish: styles.map((s) => `finishes-${s.id}`), family: "Finishes" },
];
