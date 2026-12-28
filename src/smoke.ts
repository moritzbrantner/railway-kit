// Exhaust as a closed function of time. Each beat of the engine leaves one puff in the air at the place where the chimney
// was then, and the train runs on from under it. The shader's clouds are taken from steampunk-kit (src/steam.ts, MIT).
import * as THREE from "three";

export type Puff = { p: THREE.Vector3; v: THREE.Vector3; age: number; seed: number; size: number; strength: number };
/** The moments of the beats that are still in the air. `place` is where the engine is at a time and must not run back within a puff's life. */
export function beats(place: (time: number) => number, beat: number, time: number, life: number): { time: number; count: number }[] {
  const out: { time: number; count: number }[] = [], last = Math.floor(place(time) / beat), first = Math.ceil(place(time - life) / beat);
  for (let k = last; k >= first; k--) { let lo = time - life, hi = time; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (place(m) < k * beat) lo = m; else hi = m; } out.push({ time: hi, count: k }); }
  return out;
}
/** Where a cloud has drifted to. The air stops the jet, and then the warm cloud rises and goes with the wind. */
export function drift(p: THREE.Vector3, v: THREE.Vector3, age: number, wind: THREE.Vector3, rise = 1.1, drag = 1.7): THREE.Vector3 { const slow = (1 - Math.exp(-drag * age)) / drag, carried = age - slow; return p.clone().addScaledVector(v, slow).addScaledVector(wind, carried).add(new THREE.Vector3(0, rise * carried * Math.exp(-age * 0.08), 0)); }

const vertex = /* glsl */ `
  attribute vec3 at; attribute vec4 look; varying vec2 spot; varying float fade, seed; varying float vDepth;
  void main() { seed = look.x; fade = look.z; spot = position.xy * 2.; float a = look.w; mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a)); vec4 view = modelViewMatrix * vec4(at, 1.); view.xy += m * position.xy * 2. * look.y; vDepth = -view.z; gl_Position = projectionMatrix * view; }`;
const fragment = /* glsl */ `
  uniform vec3 color, shade, haze; uniform float thick, light; uniform vec2 sun; varying vec2 spot; varying float fade, seed, vDepth;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
  void main() {
    float r = length(spot); vec2 q = spot * 2.1 + seed * 91.;
    float cloud = noise(q) * .55 + noise(q * 2.3) * .28 + noise(q * 5.1) * .17, body = smoothstep(1., .2, r + (cloud - .5) * .95), alpha = body * fade * (.5 + .5 * cloud);
    if (alpha < .004) discard;
    // The side towards the sun is bright. The other takes the colour of the sky.
    float lit = clamp(.5 + .55 * dot(spot, sun) + (cloud - .5) * 1.3, 0., 1.);
    vec3 c = mix(shade, color, lit) * light; c = mix(c, haze, 1. - exp(-vDepth * vDepth * thick * thick));
    gl_FragColor = vec4(c, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
export type SmokeOptions = { clouds?: number; most?: number; life?: number; color?: string; shade?: string; bright?: number; /** Where the sun stands on the picture, right and up. */ sun?: [number, number]; haze?: { color: string; thick: number } };
/** Draws puffs. It holds no state: `show` takes the puffs of one moment. */
export class Smoke {
  readonly object: THREE.Mesh; private readonly at: THREE.InstancedBufferAttribute; private readonly look: THREE.InstancedBufferAttribute; private readonly geometry = new THREE.InstancedBufferGeometry(); readonly life: number; private readonly clouds: number; private readonly most: number;
  constructor(o: SmokeOptions = {}) {
    this.life = o.life ?? 5; this.clouds = o.clouds ?? 3; this.most = (o.most ?? 90) * this.clouds;
    const quad = new THREE.PlaneGeometry(1, 1), bright = o.bright ?? 1;
    this.geometry.index = quad.index; this.geometry.setAttribute("position", quad.attributes.position);
    this.geometry.setAttribute("at", this.at = new THREE.InstancedBufferAttribute(new Float32Array(this.most * 3), 3)); this.geometry.setAttribute("look", this.look = new THREE.InstancedBufferAttribute(new Float32Array(this.most * 4), 4));
    this.geometry.instanceCount = 0;
    const sun = new THREE.Vector2(...(o.sun ?? [0.6, 0.6]));
    this.object = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({ uniforms: { color: { value: new THREE.Color(o.color ?? "#fff3e2").multiplyScalar(bright) }, shade: { value: new THREE.Color(o.shade ?? "#8f98a6").multiplyScalar(bright) }, sun: { value: sun }, haze: { value: new THREE.Color(o.haze?.color ?? "#8f98a6") }, thick: { value: o.haze?.thick ?? 0 }, light: { value: 1 } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false }));
    // Steam has no light of its own. It follows the light of the sky, so that it does not glow at night.
    this.object.onBeforeRender = (_, scene, __, ___, material) => { (material as THREE.ShaderMaterial).uniforms.light.value = Math.min(1, (scene as THREE.Scene).environmentIntensity / 0.6) ** 1.6; (material as THREE.ShaderMaterial).uniformsNeedUpdate = true; };
    this.object.name = "smoke"; this.object.frustumCulled = false; this.object.renderOrder = 10; this.object.userData.guide = true;
  }
  show(puffs: Puff[], wind: THREE.Vector3) {
    const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }, a = this.at.array as Float32Array, l = this.look.array as Float32Array, { life, clouds } = this;
    let n = 0;
    // The oldest are drawn first, because the youngest are thickest.
    for (const q of [...puffs].sort((x, y) => y.age - x.age)) for (let i = 0; i < clouds && n < this.most; i++) {
      const share = q.age / life; if (share >= 1 || q.age < 0) continue;
      const k = q.seed * 7.3 + i * 31.7, j = [hash(k) - 0.5, hash(k + 1) - 0.5, hash(k + 2) - 0.5], v = q.v.clone().multiplyScalar(0.8 + 0.4 * hash(k + 3)), p = drift(q.p, v, q.age, wind), spread = q.size * (0.7 + 7 * share);
      a.set([p.x + j[0] * spread, p.y + j[1] * spread, p.z + j[2] * spread], n * 3);
      l.set([hash(k + 5), q.size * (0.9 + 7.5 * share ** 0.62) * (0.7 + 0.6 * hash(k + 4)), q.strength * Math.min(1, share * 30) * (1 - share) ** 1.7, hash(k + 6) * 6.28 + q.age * (hash(k + 6) - 0.5) * 0.5], n * 4);
      n++;
    }
    this.geometry.instanceCount = n; this.at.needsUpdate = this.look.needsUpdate = true;
  }
}
