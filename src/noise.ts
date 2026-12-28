// Value noise that is the same on every machine.
const hash = (x: number, y: number, z: number, seed: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise3(x: number, y: number, z: number, seed = 0) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (a: number, b: number, c: number) => hash(i + a, j + b, k + c, seed);
  return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
export const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Several sizes of noise at once, about 0 to 1. */
export const fbm = (x: number, y: number, z: number, seed = 0, octaves = 4) => { let sum = 0, size = 1, all = 0; for (let i = 0; i < octaves; i++) { sum += noise3(x / size, y / size, z / size, seed + i * 17) * size; all += size; size /= 2.03; } return sum / all; };
