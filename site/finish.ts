import type { Stage } from "@moritzbrantner/asset-kit-core/stage";
import type { Finish } from "../src/mesh.ts";
import { dress, readFinishes, style, type Style, styles } from "../src/styles.ts";

const open = new Map<string, Promise<{ style: Style; finish: Finish }>>();
/** A style and its materials, from the finishes in the kit. */
export function finishOf(stage: Stage, id: string) {
  let made = open.get(id);
  if (!made) open.set(id, made = stage.load(`finishes-${id}`).then(({ scene }) => ({ style: style(id), finish: dress(readFinishes(scene), style(id)) })));
  return made;
}
export const styleChoice = { key: "style", label: "Style", type: "choice" as const, options: styles.map((s) => ({ value: s.id, label: s.title })), value: styles[0].id };
