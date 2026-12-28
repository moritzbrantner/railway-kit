// Spruces for the scenery: a trunk with whorls of drooping boughs. Each bough is a bent card with needles painted twig by twig.
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";

let picture: THREE.CanvasTexture | undefined;
/** Four boughs side by side, root at the bottom. */
function boughs() {
  if (picture) return picture;
  const S = 512, canvas = document.createElement("canvas"), c = canvas.getContext("2d")!, r = random("boughs");
  canvas.width = S * 2; canvas.height = S * 2;
  for (let k = 0; k < 4; k++) {
    const ox = (k % 2) * S, oy = Math.floor(k / 2) * S;
    const twig = (x: number, y: number, a: number, l: number, deep: number) => {
      const n = Math.max(3, Math.round(l / 5)), bend = (r() - 0.5) * 0.35;
      c.strokeStyle = "rgb(84,66,48)"; c.lineWidth = deep ? 1.6 : 4; c.beginPath(); c.moveTo(ox + x, oy + y);
      const at = (t: number) => [x + Math.cos(a + bend * t) * l * t, y - Math.sin(a + bend * t) * l * t];
      for (let i = 1; i <= n; i++) { const [px, py] = at(i / n); c.lineTo(ox + px, oy + py); } c.stroke();
      for (let i = 0; i < n * (deep ? 5 : 3); i++) { const t = (i + r()) / (n * (deep ? 5 : 3)), [px, py] = at(t), side = i % 2 ? 1 : -1, na = a + side * r.range(0.55, 1.05), nl = r.range(9, 17) * (1 - t * 0.35), young = t > 0.72 && r() < 0.5 ? 1 : 0, k2 = r.range(0.62, 1.05); c.strokeStyle = `rgb(${Math.round((118 + young * 60) * k2)},${Math.round((138 + young * 62) * k2)},${Math.round((92 + young * 20) * k2)})`; c.lineWidth = r.range(1.6, 2.6); c.beginPath(); c.moveTo(ox + px, oy + py); c.lineTo(ox + px + Math.cos(na) * nl, oy + py - Math.sin(na) * nl); c.stroke(); }
      if (deep < 2) { const m = deep ? 5 : 17; for (let i = 0; i < m; i++) { const t = (i + 0.7) / (m + 0.5), [px, py] = at(t), side = i % 2 ? 1 : -1; twig(px, py, a + side * r.range(0.6, 0.95), l * (deep ? 0.34 : 0.4) * (1 - t * 0.72) * r.range(0.8, 1.15), deep + 1); } }
    };
    twig(S / 2, S - 6, Math.PI / 2 + (r() - 0.5) * 0.1, S * 0.9, 0);
  }
  const image = c.getImageData(0, 0, S * 2, S * 2);
  for (let i = 0; i < image.data.length; i += 4) if (image.data[i + 3] < 8) { image.data[i] = 98; image.data[i + 1] = 116; image.data[i + 2] = 78; image.data[i + 3] = 1; }
  c.putImageData(image, 0, 0);
  picture = new THREE.CanvasTexture(canvas); picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 4;
  return picture;
}
/** One tree of height 1. `rich` is the number of whorls. */
function tree(seed: number, rich: number) {
  const r = random(`spruce/${seed}`), position: number[] = [], normal: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = [], bark = { position: [] as number[], normal: [] as number[], index: [] as number[] }, base = r.range(0.04, 0.12), wide = r.range(0.155, 0.2);
  for (let j = 0; j <= 1; j++) for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI * 2, q = j ? 0.002 : 0.0155; bark.position.push(Math.cos(a) * q, j * 0.97, Math.sin(a) * q); bark.normal.push(Math.cos(a), 0.05, Math.sin(a)); if (!j && i < 6) bark.index.push(i, i + 7, i + 1, i + 1, i + 7, i + 8); }
  for (let w = 0; w < rich; w++) {
    const t = w / (rich - 1), y = base + (1 - base) * t ** 0.92 * 0.985, reach = wide * (1 - t) ** 0.8 * r.range(0.86, 1.1) + 0.012, count = t > 0.93 ? 4 : t > 0.6 ? 5 : 6, turn = r() * 7;
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI * 2 + (r() - 0.5) * 0.5, l = reach * r.range(0.78, 1.15), lift = t > 0.8 ? 0.65 : t > 0.45 ? 0.05 : -0.22, cx = Math.cos(a), cz = Math.sin(a), k = r.int(0, 3), u0 = (k % 2) / 2, v0 = 1 - Math.floor(k / 2) / 2 - 0.5, half = l * 0.44, n = position.length / 3, dark = 0.5 + 0.35 * r();
      for (const q of [0, 0.5, 1]) for (const e of [-1, 0, 1]) {
        // It droops, lifts at its tip, and its sides hang.
        const out = l * q, down = lift * out - l * 0.32 * q * q + l * 0.17 * q ** 4 - Math.abs(e) * half * 0.85 * (0.45 + q * 0.55), px = cx * out - cz * e * half, pz = cz * out + cx * e * half;
        position.push(px, y + down, pz); normal.push(cx * 0.55 + px * 1.2, 0.72, cz * 0.55 + pz * 1.2); uv.push(u0 + ((e + 1) / 2) * 0.5, v0 + q * 0.5);
        const b = dark * (0.62 + 1.0 * q); color.push(b, b, b);
      }
      for (const row of [0, 1]) for (const o of [0, 1]) { const p = n + row * 3 + o; index.push(p, p + 3, p + 1, p + 1, p + 3, p + 4); }
    }
  }
  const g = new THREE.BufferGeometry(), t = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3)); g.setIndex(index);
  t.setAttribute("position", new THREE.Float32BufferAttribute(bark.position, 3)); t.setAttribute("normal", new THREE.Float32BufferAttribute(bark.normal, 3)); t.setIndex(bark.index);
  return { needles: g, trunk: t };
}
export type Spot = { x: number; y: number; z: number; size: number };
/** Many trees, near ones with more boughs than far ones. */
export function spruces(spots: Spot[], eye: [number, number, number], options: { seed?: number; near?: number } = {}) {
  const { seed = 1, near = 110 } = options, group = new THREE.Group(), r = random(`spruces/${seed}`), needles = new THREE.MeshStandardMaterial({ name: "needles", map: boughs(), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85, metalness: 0 }), trunk = new THREE.MeshStandardMaterial({ name: "bark", color: "#4d3d31", roughness: 1 });
  needles.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace("#include <alphatest_fragment>", "vec2 texel = vMapUv * vec2(textureSize(map, 0)); diffuseColor.a *= 1.0 + 0.5 * max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));\n#include <alphatest_fragment>");
  };
  for (const far of [false, true]) for (let k = 0; k < 3; k++) {
    const list = spots.filter((s, i) => i % 3 === k && Math.hypot(s.x - eye[0], s.z - eye[2]) > near === far);
    if (!list.length) continue;
    const { needles: g, trunk: t } = tree(seed * 10 + k, far ? 17 : 38), a = new THREE.InstancedMesh(g, needles, list.length), b = new THREE.InstancedMesh(t, trunk, list.length), m = new THREE.Matrix4(), c = new THREE.Color();
    list.forEach((s, i) => { const w = s.size * r.range(0.85, 1.2) * (far ? 1.1 : 1); m.compose(new THREE.Vector3(s.x, s.y - 0.15, s.z), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.05, r() * 7, (r() - 0.5) * 0.05)), new THREE.Vector3(w, s.size, w)); a.setMatrixAt(i, m); b.setMatrixAt(i, m); a.setColorAt(i, c.setRGB(0.42, 0.52, 0.4).multiplyScalar(r.range(0.72, 1.3))); });
    a.userData.guide = b.userData.guide = true;
    a.castShadow = b.castShadow = true; a.receiveShadow = true;
    group.add(a, b);
  }
  group.name = "spruces";
  return group;
}
