// The neon world on starhermit:scene, as the browser build's
// src/render/three-renderer.js drew it with three.js r185: the sky dome (theme
// gradient, horizon glow, twinkling stars and the striped synth sun; WGSL),
// the dark floor with its grid and, on detailed looks, a roughness-noise map,
// the glowing lane edges, the instanced skyline with lit caps, the amber
// slabs with their caps and neon edges, the violet gate arches with their
// spinning swirls, the bobbing gems, the checkpoint rings pulsing on the
// beat, the finish beacon and its glow, the timing-assist marker, the beat
// particles, and the runner — a glossy emissive sphere with its gyro ring,
// point light and halo (cyan PULSE, magenta NOVA with a wider ring) — with
// its motion trail, the chase camera that frames portrait windows too, and
// the death shake.
//
// From three.js r185: punctual light intensities are the page's (engine.minor 23+);
// the sky ShaderMaterial is WGSL;
// the RoomEnvironment reflections are r185's (the renderer's room, moved down
// 3.5 m as r183+ does); the grid is LineSegments as GridHelper builds them; the post chain (GTAOPass, UnrealBloomPass threshold
// 0.86, the grade before the output, FXAA / SMAA / MSAA) is renderer.ao /
// bloom / grade / antialias; the key light's shadow is the
// page's own fitted ortho box, snapped to texels; the floor's noise is a DataTexture of engine grain.
// The 2D fallback for browsers without WebGL is gone (the runtime draws
// wherever it runs). Cosmetic randomness never touches the rules.
import {
  ACESFilmicToneMapping, AdditiveBlending, AmbientLight, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color,
  ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, TetrahedronGeometry, DataTexture, DirectionalLight, DoubleSide, EdgesGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, MeshPhysicalMaterial, MeshStandardMaterial, OctahedronGeometry, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  PointLight, Points, PointsMaterial, Quaternion, RepeatWrapping, RingGeometry, RoomEnvironment, ShaderMaterial, SphereGeometry,
  Sprite, SpriteMaterial, SRGBColorSpace, OrthographicCamera, TorusGeometry, Vector3, renderer, scene, type Material, type Object3D, type Texture,
} from "starhermit:scene";
import { OffscreenCanvas } from "starhermit:canvas";
import { createRandom } from "starhermit:engine";
import { C, Icons, type Level, type RunState } from "./game.ts";
import { PARTICLE_MAX, TRAIL_MAX, type Look } from "./quality.ts";

const PI = Math.PI;
const GATE_TOP = 6;
const { GROUND_Y, PLAYER_RADIUS, FORM_NOVA, FORM_WISP, WISP_RADIUS, ROOF_Y } = C;
const CAM_BACK = 6, CAM_UP = 4.2, CAM_SIDE = 8.5, LOOK_AHEAD = 7, LOOK_UP = 1.4;

interface Palette { bg: number; fog: number; grid: number; ground: number; accent: number; sun: number; sun2: number }
const THEME_PALETTES: Record<string, Palette> = {
  "neon-grid": { bg: 0x060913, fog: 0x0a1226, grid: 0x1c3a6e, ground: 0x0a1020, accent: 0x22d3ee, sun: 0xe879c6, sun2: 0xfde047 },
  "sunset-wire": { bg: 0x140812, fog: 0x22102a, grid: 0x6e2c5a, ground: 0x180a18, accent: 0xfb7185, sun: 0xfb923c, sun2: 0xfde047 },
  "void-pulse": { bg: 0x030308, fog: 0x0c0a1c, grid: 0x3a2c8e, ground: 0x080612, accent: 0xa78bfa, sun: 0x8b5cf6, sun2: 0xe879c6 },
  "mono-chrome": { bg: 0x0a0a0c, fog: 0x141418, grid: 0x4a4a55, ground: 0x0e0e12, accent: 0xe5e7eb, sun: 0x9ca3af, sun2: 0xf3f4f6 },
  "aurora": { bg: 0x04120e, fog: 0x0a2018, grid: 0x1c6e52, ground: 0x081410, accent: 0x34d399, sun: 0x22d3ee, sun2: 0xa7f3d0 },
};

// -- renderer, camera, lights ----------------------------------------------------------------
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 400);
renderer.camera = camera;
const ambient = new AmbientLight(0x334466, 0.35);
const hemi = new HemisphereLight(0x6a8cff, 0x0a0614, 0.9);
const keyLight = new DirectionalLight(0xffffff, 1.7);
keyLight.position.set(6, 12, 8);
// The browser build's fitted box: 28 × 20 m around the runner, near 1, far 40.
const shadowCam = keyLight.shadow.camera as OrthographicCamera;
shadowCam.left = -14; shadowCam.right = 14; shadowCam.top = 10; shadowCam.bottom = -10;
shadowCam.near = 1; shadowCam.far = 40;
shadowCam.updateProjectionMatrix();
keyLight.shadow.bias = -0.0006;
keyLight.shadow.normalBias = 0.02;
scene.add(ambient, hemi, keyLight, keyLight.target);

// -- textures ----------------------------------------------------------------------------------
function makeSpriteTexture(): Texture {
  const c = new OffscreenCanvas(64, 64);
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
const spriteTex = makeSpriteTexture();
/** The floor's roughness noise: the browser build's LCG stream, as bytes (grey 150–219). */
function makeNoiseTexture(n: number): Texture {
  const data = new Uint8Array(n * n * 4);
  const grain = createRandom!(1234567).fill(new Float32Array(n * n));
  for (let i = 0; i < n * n; i++) {
    const v = 150 + Math.floor(grain[i]! * 70);
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const t = new DataTexture(data, n, n);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
let noiseTex: Texture | null = null;
let noiseSize = 0;

// -- the sky dome (WGSL port of SKY_FRAG) ----------------------------------------------------
const SKY_FRAG = /* wgsl */ `
fn pjHash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn fragment(f: Fragment) -> vec4f {
  let d = normalize(f.world - camera_position());
  let h = d.y;
  var col = mix(uniforms.uHorizon, uniforms.uTop, smoothstep(-0.02, 0.45, h));
  col = col + uniforms.uGlow * exp(-abs(h) * 14.0) * 0.55;
  // stars above the horizon
  let sp = vec2f(atan2(d.z, d.x) * 60.0, h * 90.0);
  let cell = floor(sp);
  let r = pjHash(cell);
  if (r > 0.985 && h > 0.06) {
    let q = fract(sp) - 0.5;
    let tw = 0.65 + 0.35 * sin(uniforms.uTime * (1.5 + r * 3.0) + r * 40.0) * uniforms.uStars;
    col = col + vec3f(0.75, 0.85, 1.0) * (1.0 - smoothstep(0.0, 0.22, length(q))) * tw * smoothstep(0.06, 0.3, h);
  }
  // the striped synth sun low on the horizon ahead of the runner
  if (uniforms.uDetail > 0.5) {
    let sd = normalize(vec3f(1.0, 0.07, -0.42));
    let a = acos(clamp(dot(d, sd), -1.0, 1.0));
    let disc = (1.0 - smoothstep(0.125, 0.13, a)) * smoothstep(0.0, 0.01, d.y);
    let v = (d.y - sd.y) / 0.13;
    let stripes = step(0.0, v) + step(0.5, fract(v * 7.0 + uniforms.uTime * 0.15 * uniforms.uStars));
    let sc = mix(uniforms.uSun, uniforms.uSun2, smoothstep(-0.9, 0.9, v));
    col = mix(col, sc * 0.8, disc * clamp(stripes, 0.0, 1.0));
    col = col + sc * exp(-a * 9.0) * 0.12 * step(0.0, d.y);
  }
  return vec4f(col, 1.0);
}`;
const skyU = {
  uTop: { value: new Color() }, uHorizon: { value: new Color() }, uGlow: { value: new Color() },
  uSun: { value: new Color() }, uSun2: { value: new Color() }, uTime: { value: 0 }, uDetail: { value: 1 }, uStars: { value: 1 },
};
const skyMat = new ShaderMaterial({ uniforms: skyU, fragmentShader: SKY_FRAG, side: BackSide, depthWrite: false, depthTest: false, fog: false });
const sky = new Mesh(new SphereGeometry(300, 32, 16), skyMat);
sky.renderOrder = -1;
sky.frustumCulled = false;
sky.noAO = true;
scene.add(sky);

// -- state -------------------------------------------------------------------------------------
let look: Look | null = null;
let reducedMotion = false;
let timingAssist = false;
let timingOffsetMs = 0;
let levelHasFlip = false;
let time = 0; // decorative clock (frozen under reduced motion)
let shake = 0;
let currentTheme = "neon-grid";
let currentLevel: Level | null = null;
let envTex: Texture | null = null;

let player: Mesh, playerRing: Mesh, playerLight: PointLight, playerHalo: Sprite;
let trail: Points;
let levelGroup: Group | null = null;
let detailGroup: Group | null = null;
let groundPlane: Mesh | null = null;
let grid: LineSegments | null = null;
let pulseRings: Mesh[] = [];
let checkpointRings: Mesh[] = [];
let gemMeshes: Mesh[] = [];
let particles: Points | null = null;
let assistMarker: Mesh | null = null;
let lastGemsCollected = 0;
const trailPos: number[] = [];

const seg = (n: number, min = 3): number => Math.max(min, Math.round(n * (look?.budget.seg ?? 1)));

type Std = MeshLambertMaterial | MeshStandardMaterial | MeshPhysicalMaterial;
interface SurfaceParams {
  color: number; emissive?: number; emissiveIntensity?: number; roughness?: number; metalness?: number;
  clearcoat?: number; clearcoatRoughness?: number; transparent?: boolean; opacity?: number;
}
/** Shading per the budget: Lambert on Low, standard on Balanced, clear-coated physical on High / Ultra (colour, emission and opacity alike on all). */
function surface(p: SurfaceParams): Std {
  const { roughness, metalness, clearcoat, clearcoatRoughness, ...base } = p;
  const tier = look?.budget.material ?? "standard";
  if (tier === "lambert") return new MeshLambertMaterial(base);
  const pbr = { ...base, roughness: roughness ?? 1, metalness: metalness ?? 0 };
  if (tier === "standard" || !clearcoat) return new MeshStandardMaterial(pbr);
  return new MeshPhysicalMaterial({ ...pbr, clearcoat, clearcoatRoughness: clearcoatRoughness ?? 0 });
}

// -- the runner ----------------------------------------------------------------------------------
let iconIndex = 0;
let pulseColor = 0x22d3ee;
function playerMaterial(): Std {
  return surface({ color: pulseColor, emissive: pulseColor, emissiveIntensity: 0.8, roughness: 0.25, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1 });
}
/** The earned look's silhouette (a runner icon), all about the runner's radius. */
function iconGeometry(shape: string): BufferGeometry {
  const r = PLAYER_RADIUS;
  switch (shape) {
    case "cube": return new BoxGeometry(r * 1.55, r * 1.55, r * 1.55);
    case "octahedron": return new OctahedronGeometry(r * 1.2);
    case "torus": return new TorusGeometry(r * 0.75, r * 0.3, seg(12, 6), seg(32, 12));
    case "cone": return new ConeGeometry(r * 0.95, r * 2, seg(24, 8));
    case "tetrahedron": return new TetrahedronGeometry(r * 1.3);
    case "dodecahedron": return new DodecahedronGeometry(r * 1.05);
    case "icosahedron": return new IcosahedronGeometry(r * 1.05);
    default: return new SphereGeometry(r, seg(32, 12), seg(24, 8));
  }
}
/** Chooses the runner's look (an index into the earned icons); rebuilt on the next frame it changes. */
export function setIcon(index: number): void {
  const icon = Icons.ICONS[index] ?? Icons.ICONS[0]!;
  if (index === iconIndex && player) return;
  iconIndex = Icons.ICONS[index] ? index : 0;
  pulseColor = icon.color;
  if (player) buildPlayer();
}
function buildPlayer(): void {
  if (player) { scene.remove(player); disposeTree(player); }
  player = new Mesh(iconGeometry(Icons.ICONS[iconIndex]!.shape), playerMaterial());
  player.castShadow = true;
  playerRing = new Mesh(new TorusGeometry(PLAYER_RADIUS * 1.5, 0.06, seg(8, 4), seg(48, 16)),
    new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  playerRing.rotation.x = PI / 2.5;
  player.add(playerRing);
  playerLight = new PointLight(pulseColor, 12, 12);
  player.add(playerLight);
  playerHalo = new Sprite(new SpriteMaterial({ map: spriteTex, color: pulseColor, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }));
  playerHalo.scale.setScalar(PLAYER_RADIUS * 4);
  playerHalo.noAO = true;
  player.add(playerHalo);
  scene.add(player);
}
// The motion trail (Particles high): built at the largest budget, the look draws its share.
{
  const tg = new BufferGeometry();
  tg.setAttribute("position", new BufferAttribute(new Float32Array(TRAIL_MAX * 3), 3));
  tg.setAttribute("color", new BufferAttribute(new Float32Array(TRAIL_MAX * 3), 3));
  trail = new Points(tg, new PointsMaterial({ map: spriteTex, size: 0.55, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending }));
  trail.frustumCulled = false;
  trail.visible = false;
  scene.add(trail);
}

function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x: Material) => x.dispose());
  });
}

// -- the look ------------------------------------------------------------------------------------
function ensureEnv(): Texture | null {
  if (envTex) return envTex;
  try {
    const room = new RoomEnvironment(renderer);
    room.position.y = -3.5; // three r183+
    envTex = new PMREMGenerator(renderer).fromScene(room, 0.04).texture;
  } catch (e) { console.warn("environment:", e instanceof Error ? e.message : String(e)); envTex = null; }
  return envTex;
}
/** IBL from the room; the dark floor takes its own, much weaker copy so grazing Fresnel never greys out the course. */
function applyReflections(): void {
  const env = look?.reflections ? ensureEnv() : null;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const m = groundPlane?.material as MeshStandardMaterial | undefined;
  if (m && "envMapIntensity" in m) {
    m.envMap = env;
    m.envMapIntensity = 0.05;
  }
}
function applyDetail(): void {
  const on = !!look?.detailed;
  if (detailGroup) detailGroup.visible = on;
  if (playerHalo) playerHalo.visible = on;
  skyU.uDetail.value = on ? 1 : 0;
  const pm = player?.material as MeshPhysicalMaterial | undefined;
  if (pm && "clearcoat" in pm) pm.clearcoat = on ? 1 : 0;
  const m = groundPlane?.material as MeshStandardMaterial | undefined;
  if (m && "roughness" in m) {
    m.roughness = on ? 0.6 : 0.9;
    m.metalness = on ? 0.35 : 0;
    m.roughnessMap = on ? noiseTex : null;
  }
  applyReflections();
}
function applyParticles(): void {
  const n = look?.particleCount ?? 0;
  if (particles) {
    particles.visible = n > 0;
    particles.geometry.setDrawRange(0, n);
  }
  trail.visible = look?.particles === "high";
  trail.geometry.setDrawRange(0, Math.min(TRAIL_MAX, look?.budget.trail ?? 0));
}
function applyMotion(): void {
  skyU.uStars.value = look?.animatedSky && !reducedMotion ? 1 : 0;
}
function applyPost(): void {
  if (!look) return;
  renderer.shadowMap.enabled = look.shadows > 0;
  keyLight.castShadow = look.shadows > 0;
  if (look.shadows > 0) keyLight.shadow.mapSize = look.shadows;
  const ao = look.ao, full = !!ao && ao.resolution >= 1; // the engine's AO quality: resolution < 1 = "on", ≥ 1 = "high"
  renderer.ao = ao && {
    blendIntensity: 0.75, radius: 0.9, distanceExponent: 1.5, thickness: 1.5, scale: 1.0, samples: ao.samples, resolution: ao.resolution,
    denoise: { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: full ? 6 : 4, rings: 2, samples: ao.denoiseSamples },
  };
  // high threshold: only emissive neon and bright highlights bloom
  renderer.bloom = look.bloom === null ? null : { strength: 0.7, radius: 0.45, threshold: 0.86, resolution: look.bloom };
  // GradeShader on the linear HDR before the output: a 0.18 S-curve, 1.12 saturation, cool shadows / warm highlights, the 0.28 vignette
  renderer.grade = look.grade ? {
    space: "linear", contrastCurve: "s", contrast: 0.18, saturation: 1.12, shadows: [0.95, 0.98, 1.07], highlights: [1.03, 1.0, 0.97], split: [0.15, 0.7],
    vignette: { amount: 0.28, inner: 0.38, outer: 0.9, scale: [1.1, 1] },
    overRange: "keep", // minor 29: mix(c, s + max(c - 1, 0), amount) as the page's grade
  } : null;
  renderer.antialias = look.antialias;
  renderer.motionBlur = look.bloom !== null ? { intensity: 0.25, samples: 8, maxPixels: 16, targetFps: 60, camera: false } : null;
}

/** A new look (graphics level): effects, then the assets (shading model, segments, texture size) when its budget changed. */
export function applyLook(next: Look): void {
  const prev = look;
  if (prev && JSON.stringify(prev) === JSON.stringify(next)) return;
  look = next;
  if (noiseSize !== next.budget.texture) {
    noiseTex?.dispose();
    noiseTex = makeNoiseTexture(next.budget.texture);
    noiseSize = next.budget.texture;
  }
  applyPost();
  const assets = !prev || prev.budget.material !== next.budget.material || prev.budget.seg !== next.budget.seg || prev.budget.texture !== next.budget.texture;
  if (assets) {
    sky.geometry.dispose();
    sky.geometry = new SphereGeometry(300, seg(32, 12), seg(16, 8));
    buildPlayer();
    if (currentLevel) {
      // rebuild the course with the new assets; collected gems stay collected
      const hidden = gemMeshes.map((m) => !m.visible), collected = lastGemsCollected;
      loadLevel(currentLevel);
      gemMeshes.forEach((m, i) => { if (hidden[i]) m.visible = false; });
      lastGemsCollected = collected;
    }
  }
  applyDetail();
  applyParticles();
  applyMotion();
}
export function setReducedMotion(on: boolean): void { reducedMotion = on; applyMotion(); }
/** Timing assist: a ground marker at the recommended action point for the next obstacle (amber = jump, violet = form change). */
export function setTimingAssist(on: boolean): void { timingAssist = on; }
/** The player's timing offset (ms): later beats move the recommended action point nearer the obstacle. Not a wider window. */
export function setTimingOffset(ms: number): void { timingOffsetMs = ms; }

function setTheme(name: string): void {
  currentTheme = THEME_PALETTES[name] ? name : "neon-grid";
  const p = THEME_PALETTES[currentTheme]!;
  scene.background = new Color(p.bg);
  scene.fog = new Fog(p.fog, 30, 150);
  skyU.uTop.value.setHex(p.bg);
  skyU.uHorizon.value.setHex(p.fog).multiplyScalar(1.4);
  skyU.uGlow.value.setHex(p.accent).multiplyScalar(0.35);
  skyU.uSun.value.setHex(p.sun);
  skyU.uSun2.value.setHex(p.sun2);
  hemi.color.setHex(p.accent).lerp(new Color(0x6a8cff), 0.6);
}

/** Deterministic per-index hash in [0, 1). */
function hash01(i: number, salt: number): number {
  let x = (i * 374761393 + salt * 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// GridHelper(size, divisions, color, color): a square of one-pixel lines
// centred on its position, as three's GridHelper builds it (the engine clips
// line segments at the near plane since 1.26).
function gridLines(size: number, divisions: number, color: number): LineSegments {
  const half = size / 2, step = size / divisions, pos: number[] = [];
  for (let i = 0, k = -half; i <= divisions; i++, k += step) pos.push(-half, 0, k, half, 0, k, k, 0, -half, k, 0, half);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  return new LineSegments(geo, new LineBasicMaterial({ color, transparent: true, opacity: 0.5 }));
}

/** Builds (or rebuilds) all level-dependent meshes. */
export function loadLevel(level: Level): void {
  currentLevel = level;
  if (levelGroup) { scene.remove(levelGroup); disposeTree(levelGroup); }
  levelGroup = new Group();
  detailGroup = new Group();
  levelGroup.add(detailGroup);
  pulseRings = []; checkpointRings = []; gemMeshes = []; lastGemsCollected = 0;
  trailPos.length = 0;
  setTheme(level.theme);
  const p = THEME_PALETTES[currentTheme]!;
  const accent = new Color(p.accent);

  // the floor strip and its grid
  const L = level.length + 60;
  groundPlane = new Mesh(new PlaneGeometry(L, 24), surface({ color: p.ground, roughness: 0.9, metalness: 0 }));
  groundPlane.rotation.x = -PI / 2;
  groundPlane.position.set(level.length / 2, GROUND_Y, 0);
  groundPlane.receiveShadow = true;
  // Still scenery (host API 1.49): the floor, grid, lane edges, skyline, slabs, gate arches and the finish
  // beacon stand where the level puts them. Gems, swirls, checkpoint rings and particles move.
  groundPlane.movable = false;
  levelGroup.add(groundPlane);
  if (noiseTex) noiseTex.repeat.set(L / 6, 4);
  grid = gridLines(L, Math.floor(L / 2), p.grid);
  grid.position.set(level.length / 2, GROUND_Y + 0.01, 0);
  grid.movable = false;
  levelGroup.add(grid);

  // detail: glowing lane edges, distant skyline silhouettes, neon slab edges
  const laneMat = new MeshBasicMaterial({ color: accent.clone().multiplyScalar(1.5) });
  for (const z of [-2.3, 2.3]) {
    const strip = new Mesh(new BoxGeometry(L, 0.05, 0.1), laneMat);
    strip.position.set(level.length / 2, GROUND_Y + 0.03, z);
    strip.movable = false;
    detailGroup.add(strip);
  }
  const towers = Math.max(12, Math.floor((level.length + 160) / 7));
  const tGeo = new BoxGeometry(1, 1, 1);
  tGeo.translate(0, 0.5, 0);
  const tMesh = new InstancedMesh(tGeo, new MeshBasicMaterial({ color: new Color(p.fog).multiplyScalar(0.55) }), towers);
  const capMesh = new InstancedMesh(tGeo, new MeshBasicMaterial({ color: accent.clone().multiplyScalar(0.9) }), towers);
  const m4 = new Matrix4(), qd = new Quaternion(), sc = new Vector3(), ps = new Vector3();
  for (let i = 0; i < towers; i++) {
    const x = -60 + i * 7 + hash01(i, 1) * 5;
    const z = -90 - hash01(i, 2) * 45;
    const wdt = 4 + hash01(i, 3) * 7, hgt = 6 + hash01(i, 4) ** 2 * 24;
    m4.compose(ps.set(x, GROUND_Y, z), qd, sc.set(wdt, hgt, wdt)); tMesh.setMatrixAt(i, m4);
    m4.compose(ps.set(x, GROUND_Y + hgt, z), qd, sc.set(wdt * 1.02, 0.25, wdt * 1.02)); capMesh.setMatrixAt(i, m4);
  }
  tMesh.movable = capMesh.movable = false;
  detailGroup.add(tMesh, capMesh);

  // obstacles: low = a flat wide slab (jump), gate = a tall arch (phase through)
  const lowMat = surface({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const gateMat = surface({ color: 0x8b5cf6, emissive: 0x8b5cf6, emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 0.6, transparent: true, opacity: 0.85 });
  const capMat = new MeshBasicMaterial({ color: new Color(0xfff7ed).multiplyScalar(0.8) });
  const edgeSrc = (new EdgesGeometry(new BoxGeometry(1.2, 1.5, 3.2)).getAttribute("position") as BufferAttribute).array as Float32Array;
  const edgePos: number[] = [];
  const swirlMat = new MeshBasicMaterial({ color: new Color(0xd8b4fe).multiplyScalar(1.3), transparent: true, opacity: 0.85 });
  const beamMat = surface({ color: 0xfde68a, emissive: 0xfbbf24, emissiveIntensity: 0.7, roughness: 0.3, clearcoat: 0.6, transparent: true, opacity: 0.9 });
  const flipMat = new MeshBasicMaterial({ color: new Color(0x5eead4).multiplyScalar(1.4), transparent: true, opacity: 0.85 });
  const hasFlip = level.obstacles.some((o) => o.kind === "flip");
  levelHasFlip = hasFlip;
  for (const o of level.obstacles) {
    // an obstacle on the roof hangs from it: y mirrors about the middle of the shaft
    const sy = o.roof ? -1 : 1;
    const baseY = o.roof ? ROOF_Y : GROUND_Y;
    if (o.kind === "flip") {
      const ring = new Mesh(new TorusGeometry(2.6, 0.12, seg(8, 4), seg(48, 16)), flipMat);
      ring.position.set(o.x, ROOF_Y / 2, 0);
      ring.rotation.y = PI / 2;
      ring.movable = false;
      levelGroup.add(ring);
      pulseRings.push(ring);
    } else if (o.kind === "beam") {
      const bm = new Mesh(new BoxGeometry(0.8, GATE_TOP - 0.75, 3.4), beamMat);
      bm.position.set(o.x, baseY + sy * (0.75 + (GATE_TOP - 0.75) / 2), 0);
      bm.castShadow = true;
      bm.movable = false;
      levelGroup.add(bm);
    } else if (o.kind === "low") {
      const m = new Mesh(new BoxGeometry(1.2, 1.5, 3.2), lowMat);
      m.position.set(o.x, baseY + sy * 0.75, 0);
      m.castShadow = true; m.receiveShadow = true;
      m.movable = false;
      levelGroup.add(m);
      const cap = new Mesh(new BoxGeometry(1.3, 0.12, 3.3), capMat);
      cap.position.set(o.x, baseY + sy * (1.5 + 0.06), 0);
      cap.movable = false;
      levelGroup.add(cap);
      for (let i = 0; i < edgeSrc.length; i += 3) edgePos.push(edgeSrc[i]! * 1.01 + o.x, edgeSrc[i + 1]! * 1.01 * sy + baseY + sy * 0.75, edgeSrc[i + 2]! * 1.01);
    } else {
      const arch = new Group();
      for (const dz of [-1.6, 1.6]) {
        const pillar = new Mesh(new CylinderGeometry(0.28, 0.4, 6, seg(12, 6)), gateMat);
        pillar.position.set(o.x, baseY + sy * 3, dz);
        pillar.castShadow = true;
        pillar.movable = false;
        arch.add(pillar);
      }
      const bar = new Mesh(new BoxGeometry(0.6, 0.5, 3.8), gateMat);
      bar.position.set(o.x, baseY + sy * 6.1, 0);
      bar.castShadow = true;
      bar.movable = false;
      arch.add(bar);
      const swirl = new Mesh(new TorusGeometry(1.1, 0.05, seg(8, 4), seg(48, 16)), swirlMat);
      swirl.position.set(o.x, baseY + sy * 1.6, 0);
      swirl.rotation.y = PI / 2;
      arch.add(swirl);
      pulseRings.push(swirl);
      levelGroup.add(arch);
    }
  }
  if (edgePos.length) {
    const eg = new BufferGeometry();
    eg.setAttribute("position", new Float32BufferAttribute(edgePos, 3));
    const edges = new LineSegments(eg, new LineBasicMaterial({ color: new Color(0xffc56b).multiplyScalar(1.8) }));
    edges.movable = false;
    detailGroup.add(edges);
  }

  if (hasFlip) {
    const roof = new Mesh(new BoxGeometry(level.length + 40, 0.3, 4), surface({ color: 0x0f766e, emissive: 0x14b8a6, emissiveIntensity: 0.35, roughness: 0.4, transparent: true, opacity: 0.8 }));
    roof.position.set(level.length / 2, ROOF_Y + 0.15, 0);
    roof.movable = false;
    levelGroup.add(roof);
  }
  if (level.gatekeeper) {
    // the Gatekeeper: a looming dark crystal with a glowing eye behind the last wall
    const gk = new Group();
    const body = new Mesh(new OctahedronGeometry(3.2), surface({ color: 0x2e1065, emissive: 0x7c3aed, emissiveIntensity: 0.5, roughness: 0.3, clearcoat: 0.8 }));
    body.scale.set(0.8, 1.5, 0.8);
    const eye = new Mesh(new SphereGeometry(0.6, seg(16, 8), seg(12, 6)), new MeshBasicMaterial({ color: new Color(0xfb7185).multiplyScalar(1.8) }));
    eye.position.set(-2, 0.4, 0);
    gk.add(body, eye);
    gk.position.set(level.length + 3, GROUND_Y + 4.8, 0);
    gk.movable = false;
    levelGroup.add(gk);
  }

  // gems: spinning, gently bobbing octahedrons
  const gemMat = surface({ color: 0xfde047, emissive: 0xfde047, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  const gemGeo = new OctahedronGeometry(0.32);
  for (const g of level.gems) {
    const m = new Mesh(gemGeo, gemMat);
    const y = typeof g.y === "number" ? g.y : 1.6;
    m.position.set(g.x, y, 0);
    m.userData.baseY = y;
    m.castShadow = true;
    levelGroup.add(m);
    gemMeshes.push(m);
  }

  // checkpoints: vertical rings that pulse on the beat
  for (const c of level.checkpoints) {
    const ring = new Mesh(new TorusGeometry(2.2, 0.07, seg(8, 4), seg(64, 24)),
      new MeshBasicMaterial({ color: accent.clone().multiplyScalar(1.2), transparent: true, opacity: 0.6 }));
    ring.position.set(c, GROUND_Y + 2.4, 0);
    ring.rotation.y = PI / 2;
    levelGroup.add(ring);
    checkpointRings.push(ring);
  }

  // the finish beacon
  const fin = new Mesh(new CylinderGeometry(0.15, 0.15, 10, 8), new MeshBasicMaterial({ color: new Color(0xffffff).multiplyScalar(1.6) }));
  fin.position.set(level.length, GROUND_Y + 5, 0);
  fin.movable = false;
  levelGroup.add(fin);
  const finGlow = new Mesh(new CylinderGeometry(0.6, 0.6, 10, seg(16, 8), 1, true),
    new MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.18, blending: AdditiveBlending, depthWrite: false }));
  finGlow.position.copy(fin.position);
  finGlow.noAO = true;
  finGlow.movable = false;
  detailGroup.add(finGlow);

  // the timing-assist landing marker (shown per frame in update())
  assistMarker = new Mesh(new RingGeometry(0.9, 1.35, seg(32, 16)), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: DoubleSide }));
  assistMarker.rotation.x = -PI / 2;
  assistMarker.position.y = GROUND_Y + 0.02;
  assistMarker.visible = false;
  levelGroup.add(assistMarker);

  // beat particles (a pool for the top tier; the look's count is drawn). Decorative only.
  const pos = new Float32Array(PARTICLE_MAX * 3);
  for (let i = 0; i < PARTICLE_MAX; i++) {
    pos[i * 3] = hash01(i, 7) * level.length;
    pos[i * 3 + 1] = 0.2 + ((i * 37) % 50) / 10;
    pos[i * 3 + 2] = (((i * 53) % 100) / 100 - 0.5) * 16;
  }
  const pg = new BufferGeometry();
  pg.setAttribute("position", new BufferAttribute(pos, 3));
  particles = new Points(pg, new PointsMaterial({ color: p.accent, size: 0.3, map: spriteTex, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false }));
  levelGroup.add(particles);

  scene.add(levelGroup);
  applyDetail();
  applyParticles();
}

/** Hides the gem the runner just picked up (the nearest still-visible one). */
function consumeGems(count: number, px: number, py: number): void {
  for (let i = 0; i < count; i++) {
    let best: Mesh | null = null, bestD = Infinity;
    for (const m of gemMeshes) {
      if (!m.visible) continue;
      const dx = m.position.x - px, dy = (m.userData.baseY as number) - py;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = m; }
    }
    if (!best) return;
    best.visible = false;
  }
}

export function triggerShake(amount: number): void {
  if (!reducedMotion) shake = Math.min(shake + amount, 0.5);
}

const trailColor = new Color();
function updateTrail(px: number, py: number, glow: number): void {
  if (!trail.visible) return;
  trailPos.unshift(px, py);
  if (trailPos.length > TRAIL_MAX * 2) trailPos.length = TRAIL_MAX * 2;
  const pa = trail.geometry.getAttribute("position") as BufferAttribute, ca = trail.geometry.getAttribute("color") as BufferAttribute;
  trailColor.setHex(glow);
  const count = trailPos.length / 2, len = Math.min(TRAIL_MAX, look?.budget.trail ?? 0);
  for (let i = 0; i < len; i++) {
    const k = Math.min(i, count - 1);
    const f = i < count ? (1 - i / len) ** 2 * 0.8 : 0;
    pa.setXYZ(i, trailPos[k * 2]! - 0.05 * i, trailPos[k * 2 + 1]!, 0);
    ca.setXYZ(i, trailColor.r * f, trailColor.g * f, trailColor.b * f);
  }
  pa.needsUpdate = true; ca.needsUpdate = true;
}

/** Places the runner, camera and effects for one frame. */
function drawWorld(px: number, py: number, form: number, beatPhase: number, active: boolean, width: number, height: number): void {
  const pm = player.material as Std;
  const nova = form === FORM_NOVA, wisp = form === FORM_WISP;
  const glow = wisp ? 0xfde68a : nova ? 0xd946ef : pulseColor;
  pm.color.setHex(wisp ? 0xfffbeb : nova ? 0xf0abfc : pulseColor);
  pm.emissive.setHex(glow);
  playerLight.color.setHex(glow);
  playerHalo.material.color.setHex(glow);
  playerRing.scale.setScalar(nova ? 1.5 : 1);
  player.scale.setScalar(wisp ? WISP_RADIUS / PLAYER_RADIUS : 1);
  player.position.set(px, py, 0);
  player.rotation.z = -px * 0.8;

  // the beat pulse on rings (none under reduced motion)
  const pulse = reducedMotion ? 0 : Math.max(0, Math.sin(beatPhase * PI * 2)) * 0.25;
  for (const r of checkpointRings) r.scale.setScalar(1 + pulse);
  for (const r of pulseRings) r.rotation.x += reducedMotion ? 0 : 0.02;
  if (particles) {
    (particles.material as PointsMaterial).opacity = 0.4 + pulse;
    particles.position.y = reducedMotion ? 0 : Math.sin(time * 0.6) * 0.25;
  }
  playerHalo.material.opacity = 0.3 + pulse * 0.5;

  // spin and bob the gems near the runner
  if (!reducedMotion) {
    for (const g of gemMeshes) {
      if (Math.abs(g.position.x - px) < 40) {
        g.rotation.y += 0.05;
        g.position.y = (g.userData.baseY as number) + Math.sin(time * 2.4 + g.position.x) * 0.08;
      }
    }
  }
  updateTrail(px, py, glow);

  // the shadow box follows the runner, snapped to texels
  const ms = keyLight.shadow.mapSize;
  const texel = 28 / (typeof ms === "number" ? ms : ms.x);
  const cx = Math.round((px + 5) / texel) * texel;
  keyLight.target.position.set(cx, 0, 0);
  keyLight.position.set(cx + 6, 14, 8);

  // the authored chase camera, placed fresh from the interpolated position
  let sx = 0, sy = 0;
  if (active && shake > 0.001) {
    sx = (Math.random() - 0.5) * shake; sy = (Math.random() - 0.5) * shake;
    shake *= 0.85;
  }
  // narrow (portrait) frames: the camera slides forward less, sits farther out and looks less far ahead
  const aspect = width / height || 1.6;
  const k = Math.min(1, Math.max(0, (aspect - 0.55) / (1.3 - 0.55))); // 0 portrait → 1 wide
  const back = CAM_BACK * (0.15 + 0.85 * k);
  const side = CAM_SIDE * (2.4 - 1.4 * k);
  const ahead = LOOK_AHEAD * (0.6 + 0.4 * k);
  const up = CAM_UP * (1.3 - 0.3 * k);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  // a course with gravity gates lets the camera follow the runner up to the roof
  const rise = levelHasFlip ? Math.max(0, py - PLAYER_RADIUS) * 0.5 : 0;
  camera.position.set(px - back + sx, up + sy + rise, side + rise * 0.6);
  camera.lookAt(px + ahead, LOOK_UP + rise, 0);
  sky.position.copy(camera.position);
}

/** Advances the decorative clock (frozen under reduced motion). */
export function tick(dt: number): void {
  if (!reducedMotion) time += dt;
  skyU.uTime.value = look?.animatedSky ? time : 0;
}

/** A run frame: `state` / `prev` are rules snapshots, alpha the fraction of the step between them. */
export function drawRun(state: RunState, prev: RunState | null, alpha: number, beatPhase: number, width: number, height: number): void {
  if (!currentLevel) return;
  const px = prev ? prev.x + (state.x - prev.x) * alpha : state.x;
  const py = prev ? prev.y + (state.y - prev.y) * alpha : state.y;
  // collected gems leave the world so the pickup reads
  if (state.gemsCollected > lastGemsCollected) consumeGems(state.gemsCollected - lastGemsCollected, px, py);
  else if (state.gemsCollected < lastGemsCollected) for (const m of gemMeshes) m.visible = true; // restarted on the same level
  lastGemsCollected = state.gemsCollected;
  // timing assist: a ring at the recommended action point for the next obstacle (the solver's lead)
  if (assistMarker) {
    const next = timingAssist && state.phase === "active" ? currentLevel.obstacles.slice(state.obstacleIndex).find((o) => o.kind !== "flip") : undefined;
    if (next && next.x > state.x + 0.5) {
      const lead = (next.kind === "low" ? state.speed * 0.37 : next.kind === "beam" ? state.speed * 0.3 : state.speed * 0.5) - state.speed * timingOffsetMs / 1000;
      assistMarker.visible = true;
      assistMarker.position.set(Math.max(state.x + 1, next.x - lead), (state.gdir === -1 ? ROOF_Y - 0.02 : GROUND_Y + 0.02), 0);
      (assistMarker.material as MeshBasicMaterial).color.setHex(next.kind === "low" ? 0xf59e0b : next.kind === "beam" ? 0xfde68a : 0x8b5cf6);
    } else assistMarker.visible = false;
  }
  drawWorld(px, py, state.form, beatPhase, true, width, height);
}

/** The title backdrop: the runner drifts above the course; idleT in seconds of fixed steps (held under reduced motion). */
export function drawIdle(idleT: number, beatPhase: number, width: number, height: number): void {
  if (!currentLevel) return;
  if (assistMarker) assistMarker.visible = false;
  const span = Math.max(20, currentLevel.length - 20);
  const t = idleT;
  const px = 6 + ((t * 5) % span);
  const py = 2.4 + (reducedMotion ? 0 : Math.sin(t * 2) * 0.25);
  drawWorld(px, py, 1, beatPhase, false, width, height);
}
