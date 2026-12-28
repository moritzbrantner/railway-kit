// A style is a way of building a railway. It decides the gauge and what the line may do, what the track is made of, how a
// valley is crossed and a hill is entered, how a driver is told to stop, and only then which finish each part wears.
import * as THREE from "three";
import type { Limits } from "./line.ts";
import { type Finish, paint, type Tint } from "./mesh.ts";

/** What a part is for, with the plain colour a caller without textures sees. */
export const roles = {
  paint: "#c9c9c7", enamel: "#c9c9c7", boards: "#c6c6c2", iron: "#2b2b2d", soot: "#1c1b1a", rod: "#b0b0b2", rail: "#5c4336", railtop: "#bdbcba", rust: "#6b4430",
  brass: "#d6b06a", copper: "#cf8a64", sleeper: "#4a3f35", timber: "#7f6f60", plank: "#8e6f4d", wall: "#8f8674", dressed: "#aa9f8c", brick: "#8a5444", ballast: "#7c7672", coal: "#1e1e20", roof: "#5f6467",
  glass: "#1d262b", lamp: "#ffe0ae", red: "#ff3b22", green: "#33e08a", amber: "#ffb02e",
} as const;
export type Role = keyof typeof roles;

export type RailShape = "bullhead" | "flat";
export type Fastening = "chair" | "spike" | "plate" | "clip";
export type Crossing = "masonry" | "trestle" | "girder";
export type Style = {
  id: string; title: string; about: string;
  limits: Limits;
  rail: { shape: RailShape; high: number; head: number; foot: number; /** Metres between joints, 0 for welded rail. */ piece: number };
  sleeper: { length: number; wide: number; deep: number; spacing: number; role: Role; /** Uneven, as split with an axe. */ rough: number };
  fastening: Fastening;
  ballast: { shoulder: number; deep: number; slope: number; /** How far below the sleepers' tops it lies. */ low: number };
  /** Height over the ground from which a bridge is cheaper than a bank, and the cover under which a tunnel is cheaper than a cutting. */
  crossing: Crossing; bridge: number; bore: number;
  /** Clear width and height of a tunnel over the rails, and the half width of the formation. */
  tunnel: { half: number; high: number }; formation: number;
  portal: "stone" | "rubble" | "timber" | "concrete";
  signal: "semaphore" | "disc" | "blade" | "light";
  wires: boolean;
  couplingSlack: number;
  use: Record<Role, string>; span: Record<Role, number>;
  colours: Record<"engine" | "frame" | "lining" | "coach" | "coach2" | "wagon" | "trim" | "post", Tint>;
  smoke: string; ground: Tint;
};
/** From the rails' tops down to the sleepers' tops: the rail and what it is held in. */
export const seatOf = (s: Style) => s.rail.high + { chair: 0.044, plate: 0.016, spike: 0, clip: 0.008 }[s.fastening];
/** Metres that the photograph of each finish covers. */
const metres: Record<string, number> = {
  Paint: 1.6, Enamel: 2.4, "Painted wood": 0.9, "Black iron": 1, Soot: 1.1, "Rod steel": 0.6, "Rail rust": 0.7, "Rail top": 0.8, "Rusted iron": 0.9, Brass: 0.8, Copper: 0.8, Creosote: 1.4, "Grey timber": 1.4, Fir: 0.9,
  "Rock ashlar": 3.6, "Limestone rubble": 2.7, "Dressed stone": 1.8, "Red brick": 1.15, "Board concrete": 3, Concrete: 3, "Granite ballast": 1.25, "Limestone ballast": 1.2, Cinder: 1.6, Coal: 1.3, Slate: 1.5,
};
const common = { paint: "Paint", enamel: "Enamel", boards: "Painted wood", iron: "Black iron", soot: "Soot", rod: "Rod steel", rail: "Rail rust", railtop: "Rail top", rust: "Rusted iron", brass: "Brass", copper: "Copper", timber: "Grey timber", plank: "Fir", coal: "Coal", roof: "Slate", brick: "Red brick", glass: "Glass", lamp: "Lamp", red: "Red lens", green: "Green lens", amber: "Amber lens" };
type Rest = Exclude<Role, keyof typeof common>;
const make = (s: Omit<Style, "use" | "span" | "colours"> & { use: Record<Rest, string> & Partial<Record<Role, string>>; colours: Record<keyof Style["colours"], string> }): Style => {
  const use = { ...common, ...s.use } as Record<Role, string>;
  return { ...s, use, span: Object.fromEntries(Object.entries(use).map(([r, f]) => [r, metres[f] ?? 1])) as Record<Role, number>, colours: Object.fromEntries(Object.entries(s.colours).map(([k, v]) => [k, paint(v)])) as Style["colours"] };
};

export const styles: Style[] = [
  make({
    id: "alpine", title: "Alpine metre gauge", about: "Narrow track that turns tightly and climbs hard, on slender viaducts of pale rubble. Tank engines and short coaches with open ends.",
    limits: { gauge: 1, speed: 12.5, radius: 100, grade: 0.035, sag: 1200, cant: 0.1, deficiency: 0.07, twist: 0.0035 },
    rail: { shape: "flat", high: 0.128, head: 0.06, foot: 0.11, piece: 15 }, sleeper: { length: 1.8, wide: 0.21, deep: 0.13, spacing: 0.72, role: "sleeper", rough: 0.006 }, fastening: "plate",
    ballast: { shoulder: 0.32, deep: 0.3, slope: 1.35, low: 0.035 }, crossing: "masonry", bridge: 8, bore: 11, tunnel: { half: 2.05, high: 4.6 }, formation: 2.1, portal: "rubble", signal: "disc", wires: false, couplingSlack: 0.05,
    use: { sleeper: "Creosote", wall: "Limestone rubble", dressed: "Dressed stone", ballast: "Limestone ballast" },
    colours: { engine: "#17191b", frame: "#8e1c14", lining: "#b5402c", coach: "#7d1712", coach2: "#d9cfb4", wagon: "#5b4a3a", trim: "#c79a3a", post: "#e6e4dc" }, smoke: "#e9e6e0", ground: [1, 1, 1],
  }),
  make({
    id: "victorian", title: "Victorian main line", about: "Heavy double-headed rail in cast chairs, gentle curves, ashlar arches and brick, and semaphores. A green express engine with polished brass.",
    limits: { gauge: 1.435, speed: 27, radius: 400, grade: 0.0125, sag: 3000, cant: 0.15, deficiency: 0.09, twist: 0.0025 },
    rail: { shape: "bullhead", high: 0.145, head: 0.07, foot: 0.07, piece: 18 }, sleeper: { length: 2.59, wide: 0.254, deep: 0.13, spacing: 0.76, role: "sleeper", rough: 0.003 }, fastening: "chair",
    ballast: { shoulder: 0.42, deep: 0.36, slope: 1.4, low: 0.03 }, crossing: "masonry", bridge: 9, bore: 14, tunnel: { half: 2.45, high: 5.5 }, formation: 2.7, portal: "stone", signal: "semaphore", wires: false, couplingSlack: 0.07,
    use: { sleeper: "Creosote", wall: "Rock ashlar", dressed: "Dressed stone", ballast: "Granite ballast" },
    colours: { engine: "#1d4a2a", frame: "#6e1f16", lining: "#d8b04a", coach: "#5d1c1a", coach2: "#e2d6b6", wagon: "#565a5c", trim: "#cfa648", post: "#ece9e0" }, smoke: "#f0eee9", ground: [0.96, 1, 0.94],
  }),
  make({
    id: "frontier", title: "American frontier", about: "Light rail spiked to split ties with hardly any ballast, and timber trestles. An eight-wheeler with a balloon stack, a cow catcher and a bell.",
    limits: { gauge: 1.435, speed: 13, radius: 150, grade: 0.022, sag: 1000, cant: 0.1, deficiency: 0.08, twist: 0.004 },
    rail: { shape: "flat", high: 0.11, head: 0.057, foot: 0.105, piece: 9.1 }, sleeper: { length: 2.45, wide: 0.2, deep: 0.17, spacing: 0.56, role: "timber", rough: 0.018 }, fastening: "spike",
    ballast: { shoulder: 0.2, deep: 0.16, slope: 2, low: 0.085 }, crossing: "trestle", bridge: 4.5, bore: 13, tunnel: { half: 2.3, high: 5.6 }, formation: 2.3, portal: "timber", signal: "blade", wires: false, couplingSlack: 0.11,
    use: { sleeper: "Grey timber", wall: "Limestone rubble", dressed: "Dressed stone", ballast: "Cinder" },
    colours: { engine: "#22384a", frame: "#8a1f17", lining: "#d3a43c", coach: "#8a6a1e", coach2: "#6b1d18", wagon: "#6f2b1f", trim: "#d3a43c", post: "#d9d4c6" }, smoke: "#cfc8c0", ground: [1.12, 1, 0.8],
  }),
  make({
    id: "electric", title: "Modern electric", about: "Welded rail clipped to concrete, slim concrete viaducts, overhead wire and light signals. A box-nosed electric with long steel coaches.",
    limits: { gauge: 1.435, speed: 44, radius: 850, grade: 0.03, sag: 6000, cant: 0.16, deficiency: 0.13, twist: 0.0022 },
    rail: { shape: "flat", high: 0.172, head: 0.072, foot: 0.15, piece: 0 }, sleeper: { length: 2.6, wide: 0.28, deep: 0.2, spacing: 0.6, role: "dressed", rough: 0 }, fastening: "clip",
    ballast: { shoulder: 0.5, deep: 0.4, slope: 1.45, low: 0.02 }, crossing: "girder", bridge: 7, bore: 14, tunnel: { half: 2.75, high: 6.9 }, formation: 3.2, portal: "concrete", signal: "light", wires: true, couplingSlack: 0.02,
    use: { sleeper: "Concrete", wall: "Board concrete", dressed: "Concrete", ballast: "Granite ballast" },
    colours: { engine: "#b3161a", frame: "#3a3d40", lining: "#e8e8e4", coach: "#e4e4e0", coach2: "#b3161a", wagon: "#3d5f78", trim: "#3a3d40", post: "#8f9496" }, smoke: "#ffffff", ground: [0.98, 1, 0.96],
  }),
];
export const style = (id: string) => styles.find((s) => s.id === id) ?? styles[0];

export type Book = Map<string, THREE.MeshStandardMaterial>;
/** Read a `finishes` piece: one mesh for each finish, named by its material. */
export function readFinishes(scene: THREE.Object3D): Book {
  const book: Book = new Map();
  scene.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) for (const m of [mesh.material].flat()) book.set(m.name, m as THREE.MeshStandardMaterial); });
  return book;
}
/** The materials of a style. They multiply their photograph with the colour of each corner. Two roles with one finish share a material. */
export function dress(book: Book, s: Style): Finish {
  const made = new Map<string, THREE.MeshStandardMaterial>();
  return (role) => {
    const name = s.use[role];
    let material = made.get(name);
    if (!material) {
      const source = book.get(name);
      if (!source) throw new Error(`The finishes piece has no ${name}`);
      made.set(name, material = source.clone());
      material.name = name;
      material.vertexColors = true;
    }
    return material;
  };
}
/** Plain colours, for tests and for any caller without the finishes. */
export function plain(): Finish {
  const made = new Map<Role, THREE.MeshStandardMaterial>();
  return (role) => { let m = made.get(role); if (!m) made.set(role, m = new THREE.MeshStandardMaterial({ name: role, color: roles[role], vertexColors: true, roughness: 0.8 })); return m; };
}
