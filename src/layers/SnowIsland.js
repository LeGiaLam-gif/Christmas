import * as THREE from 'three';
import { BLOOM_LAYER, SNOW_CONFIG, islandStyle, snow, tree } from '../config.js';

// ============================================================================
// Dimensions derived dynamically from config.js `tree.baseRadius` (no hardcoding)
// ============================================================================
const R = tree.baseRadius;
export const ISLAND_RADIUS = 1.6 * R;
const MOUND_HEIGHT = 0.18 * R;
const ROCK_DEPTH = 0.6 * R;

// Anchor the center snow peak (t = 0) to exact y = -3.56 so the untouched tree trunk
// remains seated firmly in the center of the snow mound with zero gap.
const CENTER_PEAK_Y = SNOW_CONFIG.groundY + 0.34; // -3.56
const RIM_BASE_Y = CENTER_PEAK_Y - MOUND_HEIGHT;

// Heightmap world-space half-extent covering full wavy snow island (up to ~1.82R)
const MAP_HALF_EXTENT = 1.9 * R;
const MAP_SIZE = 256;

// ============================================================================
// Deterministic 2D Perlin Gradient Noise (used for wind-warped drifts & craggy rock)
// ============================================================================
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fade5(t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

function gradDot(ix, iz, dx, dz) {
  const angle = hash2(ix, iz) * Math.PI * 2.0;
  return Math.cos(angle) * dx + Math.sin(angle) * dz;
}

function gradientNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const u = fade5(fx);
  const v = fade5(fz);

  const n00 = gradDot(ix, iz, fx, fz);
  const n10 = gradDot(ix + 1, iz, fx - 1.0, fz);
  const n01 = gradDot(ix, iz + 1, fx, fz - 1.0);
  const n11 = gradDot(ix + 1, iz + 1, fx - 1.0, fz - 1.0);

  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / Math.max(edge1 - edge0, 1e-6)));
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Deterministic 2D Voronoi cellular noise for angular rock facets & crisp V-shaped fracture cracks.
 * Returns nearest distance `f1` and crack-edge distance `edge = f2 - f1` (0 along sharp cracks).
 */
function voronoiRock2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  let f1 = 9.0;
  let f2 = 9.0;

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cz = iz + dz;
      const ox = 0.14 + 0.72 * hash2(cx * 13 + 7, cz * 29 + 11);
      const oz = 0.14 + 0.72 * hash2(cx * 31 + 19, cz * 17 + 5);
      const d = Math.hypot(cx + ox - x, cz + oz - z);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, edge: f2 - f1 };
}

// ============================================================================
// Gentle Flowing Snow Waves (zero circular hollows/craters — broad smooth winter snowdrifts)
// ============================================================================
const MOUND_SPECS = [
  // Broad gentle rolling snow swells merging smoothly across the snow apron
  { x: -0.96, z:  0.48, rx: 0.56, rz: 0.42, rot:  0.35, h: 0.082 },
  { x:  0.90, z:  0.58, rx: 0.54, rz: 0.40, rot: -0.32, h: 0.078 },
  { x:  0.06, z:  1.04, rx: 0.58, rz: 0.38, rot:  0.12, h: 0.066 },
  { x: -1.24, z: -0.24, rx: 0.50, rz: 0.36, rot:  0.75, h: 0.072 },
  { x:  1.22, z: -0.32, rx: 0.52, rz: 0.38, rot: -0.62, h: 0.076 },
  { x: -0.58, z: -0.96, rx: 0.56, rz: 0.42, rot: -0.22, h: 0.074 },
  { x:  0.66, z: -0.92, rx: 0.52, rz: 0.38, rot:  0.34, h: 0.070 },
  { x: -0.48, z:  0.52, rx: 0.42, rz: 0.32, rot:  0.48, h: 0.044 },
  { x:  0.50, z:  0.32, rx: 0.40, rz: 0.30, rot: -0.42, h: 0.040 },
  { x: -0.98, z:  0.96, rx: 0.44, rz: 0.32, rot:  0.55, h: 0.048 },
  { x:  1.02, z:  0.18, rx: 0.46, rz: 0.34, rot: -0.20, h: 0.052 },
  { x:  0.04, z: -0.56, rx: 0.46, rz: 0.34, rot:  0.16, h: 0.048 },
].map((m) => ({
  cx: m.x * R,
  cz: m.z * R,
  invRx2: 1.0 / (m.rx * R * m.rx * R),
  invRz2: 1.0 / (m.rz * R * m.rz * R),
  cosR: Math.cos(m.rot),
  sinR: Math.sin(m.rot),
  h: m.h * R,
}));

// ============================================================================
// Shared Geometry & Heightfield Functions (single source of truth for mesh & RGBA16F shader map)
// ============================================================================
export function getSnowRmax(a) {
  return (
    1.6 *
    R *
    (1.0 +
      0.055 * Math.sin(3.0 * a) +
      0.035 * Math.sin(7.0 * a + 1.3) +
      0.016 * Math.cos(11.0 * a - 0.6))
  );
}

function getRimElevationOffset(a) {
  return (
    R *
    (0.042 * Math.sin(4.0 * a - 0.55) +
      0.028 * Math.cos(3.0 * a + 1.15) +
      0.016 * Math.sin(7.0 * a + 0.4))
  );
}

function getDripDepth(a) {
  const mainLobe = Math.max(0.0, Math.sin(5.0 * a + 0.7));
  const subLobe = Math.max(0.0, Math.sin(8.0 * a - 1.2));
  const fineLobe = Math.max(0.0, Math.cos(13.0 * a + 0.4));
  return (
    0.10 * R +
    0.095 * R * mainLobe * mainLobe +
    0.042 * R * subLobe * subLobe +
    0.018 * R * fineLobe * fineLobe
  );
}

/**
 * Evaluates all snow height components at local (x, z):
 * - baseH: dome 0.18R*(1-t^2) + smooth undulating snowbank perimeter (relative to RIM_BASE_Y)
 * - bumpH: 12 wind-warped elliptical snow mounds - 4 hollows + wind-blown sastrugi streaks
 * - cavityAO: [0..1] darkness mask for hollows, wind troughs, and mound feet (extra 20% darkening)
 */
function sampleSnowField(x, z) {
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  const rMax = getSnowRmax(a);
  const t = Math.min(1.0, r / Math.max(rMax, 0.0001));

  // 1. Base dome + rim wave (keeps outer silhouette 100% preserved)
  const dome = MOUND_HEIGHT * (1.0 - t * t);
  const rimWave = getRimElevationOffset(a) * (t * t * (3.0 - 2.0 * t));
  const baseH = dome + rimWave;

  // Subtle organic domain warp so snowdrifts never look like geometric ovals
  const wx = x + gradientNoise2D((x / R) * 1.8 + 4.1, (z / R) * 1.8 - 2.3) * 0.11 * R;
  const wz = z + gradientNoise2D((x / R) * 1.8 - 3.7, (z / R) * 1.8 + 5.2) * 0.11 * R;

  // 2. Smooth broad rolling snow swells (zero circular hollows/craters)
  let moundSum = 0.0;
  for (let i = 0; i < MOUND_SPECS.length; i++) {
    const m = MOUND_SPECS[i];
    const dx = wx - m.cx;
    const dz = wz - m.cz;
    const lx = dx * m.cosR - dz * m.sinR;
    const lz = dx * m.sinR + dz * m.cosR;
    const normR2 = lx * lx * m.invRx2 + lz * lz * m.invRz2;
    if (normR2 < 1.0) {
      const u = 1.0 - normR2;
      moundSum += u * u * u * m.h;
    }
  }

  // 3. Soft flowing wind-blown snow ripples (gentle continuous waves, no pits)
  const qx = x / R;
  const qz = z / R;
  const flow1 = qx * 2.2 + qz * 1.15 + 0.42 * Math.sin(qz * 1.7 - 0.5);
  const flow2 = qx * 1.3 - qz * 1.9 + 0.32 * Math.cos(qx * 1.5 + 0.7);
  const wind = (Math.sin(flow1) * 0.018 + Math.sin(flow2 * 1.2 + 1.0) * 0.010) * R * Math.sin(Math.PI * t);

  // Broad organic pillow undulation connecting all drifts smoothly
  const softBed = gradientNoise2D(qx * 1.15 + 2.1, qz * 1.15 - 1.5) * 0.022 * R * Math.sin(Math.PI * t);

  // Fade relief smoothly near outer rim so the outer wavy lip stays 100% clean
  const edgeFade = 1.0 - smoothstep(0.84, 1.0, t);
  // Zero relief right at exact trunk center (0, 0) so trunk anchor stays fixed at -3.56
  const centerHold = smoothstep(0.06, 0.24, t);
  const bumpH = (moundSum * edgeFade + wind + softBed) * centerHold;

  // Ultra-subtle shading only in broad gentle wave troughs (zero dark crater rings!)
  const windDip = Math.max(0.0, Math.min(1.0, -(wind + softBed) / (0.045 * R))) * 0.45;
  const cavityAO = windDip * edgeFade * centerHold;

  return { baseH, bumpH, cavityAO, t };
}

/**
 * Shared height(x, z) used identically by snow cap mesh, surface sparkles, gift placement,
 * and the RGBA16F GPU heightmap sampled by the per-pixel shader & 16-step shadow raymarch.
 */
export function getIslandHeight(x = 0, z = 0) {
  const f = sampleSnowField(x, z);
  return RIM_BASE_Y + f.baseH + f.bumpH * (snow.bumpHeight ?? 1.0);
}

/**
 * Evaluates JS-side lighting & 16-step soft self-shadow at local (x, z)
 * so the 1,500 surface sparkles shine strongly on lit faces and dim nearly off inside shadows.
 */
function evalPointLitFactorJS(x, z) {
  const y = getIslandHeight(x, z);
  const eps = 0.032 * R;
  const hL = getIslandHeight(x - eps, z);
  const hR = getIslandHeight(x + eps, z);
  const hD = getIslandHeight(x, z - eps);
  const hU = getIslandHeight(x, z + eps);

  let nx = hL - hR;
  let ny = 2.0 * eps;
  let nz = hD - hU;
  const nLen = Math.hypot(nx, ny, nz) || 1.0;
  nx /= nLen;
  ny /= nLen;
  nz /= nLen;

  const lightY = CENTER_PEAK_Y + (snow.lightHeight ?? 0.55) * R;
  const lx = -x;
  const ly = lightY - y;
  const lz = -z;
  const dist = Math.hypot(lx, ly, lz) || 1.0;
  const rawDiff = Math.max(0.0, (nx * lx + ny * ly + nz * lz) / dist);
  const cShift = Math.max(-0.10, Math.min(0.18, ((snow.contrast ?? 1.0) - 1.0) * 0.14));
  const diff = smoothstep(0.05 + cShift, Math.max(0.22, 0.60 - cShift), rawDiff);

  let minShadow = 1.0;
  const softness = 4.8;
  const oy = y + 0.008 * R;
  for (let i = 1; i <= 16; i++) {
    const frac = (i - 0.35) / 16.0;
    const s = frac * (0.22 + 0.78 * frac);
    const sx = x + lx * s;
    const sy = oy + (lightY - oy) * s;
    const sz = z + lz * s;
    const th = getIslandHeight(sx, sz);
    const clearance = sy - th;
    const distAlong = Math.max(s * dist, 0.08);
    const pen = Math.max(0.0, Math.min(1.0, 0.5 + (clearance / distAlong) * softness));
    if (pen < minShadow) minShadow = pen;
  }
  const shadowVis = 1.0 + (smoothstep(0.0, 1.0, minShadow) - 1.0) * (snow.shadowStrength ?? 0.85);
  return diff * shadowVis;
}

// ============================================================================
// Custom Per-Pixel Snow Cap Shaders (GLSL3 with explicit textureLod -> zero HLSL warnings & 60 FPS!)
// Uses continuous aSurfaceT (0..1 top, 1..2 rolled lip, 2..3 underside tuck) -> ZERO rim seam!
// ============================================================================
const SNOW_CAP_VERTEX_SHADER = /* glsl */ `
  in float aSurfaceT; // 0..1 = top cap, 1..2 = rolled overhang drip lip, 2..3 = underside tuck

  out vec3 vLocalPos;
  out vec3 vLocalNormal;
  out float vSurfaceT;

  void main() {
    vLocalPos = position;
    vLocalNormal = normalize(normal);
    vSurfaceT = aSurfaceT;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SNOW_CAP_FRAGMENT_SHADER = /* glsl */ `
  #define MAX_GIFT_SHADOWS 8

  uniform sampler2D uHeightMap; // RGBA16F: r = baseH, g = bumpH, b = cavityAO, a = foliageDapple
  uniform float uInvMapSpan;
  uniform float uR;
  uniform float uRimBaseY;
  uniform vec3 uLightPos;
  uniform vec3 uCamLocalPos;
  uniform float uLightRange;
  uniform float uBumpHeight;
  uniform float uShadowStrength;
  uniform float uContrast;
  uniform float uSparkle;
  uniform float uLightBreath;
  uniform float uSnowBlend;
  uniform float uExplode;
  uniform float uTime;
  uniform float uReducedMotion;
  uniform float uIslandAlpha;

  uniform vec4 uGiftShadows[MAX_GIFT_SHADOWS]; // xy = local xz, z = radius, w = opacity
  uniform int uGiftCount;

  uniform vec3 uWarmLitColor;   // #ffe2b0
  uniform vec3 uWarmAmberColor; // #ffbe76 warm candlelight amber bounce
  uniform float uWarmGlow;      // configurable warm pool strength (snow.warmGlow)
  uniform vec3 uCoolLitColor;   // #b2c9ed
  uniform vec3 uShadowColor;    // #7f9bc8
  uniform vec3 uRimColor;       // #9fc4ff
  uniform vec3 uUnderRockColor; // #2c4268

  in vec3 vLocalPos;
  in vec3 vLocalNormal;
  in float vSurfaceT;

  out vec4 outColor;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float valueNoise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // Exact shared height(x, z) via explicit LOD-0 bilinear RGBA16F fetch (zero mip-gradient overhead/warnings!)
  float sampleSnowHeight(vec2 p) {
    vec2 uv = p * uInvMapSpan + 0.5;
    vec4 hm = textureLod(uHeightMap, uv, 0.0);
    return uRimBaseY + hm.r + hm.g * uBumpHeight;
  }

  // 16-step soft self-shadow raymarch on height() from pixel toward local uLightPos
  float traceSnowShadow(vec3 origin, vec3 lightPos) {
    vec3 dir = lightPos - origin;
    float maxDist = length(dir);
    if (maxDist < 0.06) return 1.0;

    float minShadow = 1.0;
    float softness = 4.8;

    for (int i = 1; i <= 16; i++) {
      float frac = (float(i) - 0.35) / 16.0;
      float s = frac * (0.22 + 0.78 * frac);
      vec3 samplePos = origin + dir * s;
      float terrainH = sampleSnowHeight(samplePos.xz);
      float clearance = samplePos.y - terrainH;
      float distAlong = max(s * maxDist, 0.08);
      float penumbra = clamp(0.5 + (clearance / distAlong) * softness, 0.0, 1.0);
      minShadow = min(minShadow, penumbra);
    }
    return smoothstep(0.0, 1.0, minShadow);
  }

  // Fast single-octave granular snow bump for fresh powdery snow tactility (3 noise fetches -> >=50 FPS)
  vec2 evalSnowGrainDelta(vec3 p) {
    vec2 q = (p.xz + vec2(p.y * 0.65, -p.y * 0.45)) * (22.0 / uR);
    float eps = 0.28;
    float c0 = valueNoise2D(q);
    float cx = valueNoise2D(q + vec2(eps, 0.0));
    float cz = valueNoise2D(q + vec2(0.0, eps));
    return vec2(c0 - cx, c0 - cz);
  }

  // Tiny micro-crystal snow sparkles: crisp pinpoints on illuminated slopes, nearly off in shadows
  float evalMicroSparkle(vec2 p, vec3 V, float litFactor) {
    if (uSparkle <= 0.001) return 0.0;
    vec2 grid = (p / uR) * 48.0;
    vec2 cell = floor(grid);
    vec2 f = fract(grid);

    float rnd = hash21(cell);
    if (rnd < 0.80) return 0.0;

    vec2 center = vec2(hash21(cell + vec2(17.1, 3.7)), hash21(cell + vec2(5.3, 29.4))) * 0.70 + 0.15;
    float d = length(f - center);
    float dotMask = smoothstep(0.16, 0.02, d);
    if (dotMask <= 0.001) return 0.0;

    float speed = mix(2.2, 0.35, uReducedMotion);
    float viewShift = dot(V.xz, vec2(cos(rnd * 25.0), sin(rnd * 25.0))) * 3.5;
    float glint = pow(0.5 + 0.5 * sin(uTime * speed + rnd * 42.0 + viewShift), 5.0);

    float litGate = mix(0.03, 1.0, pow(clamp(litFactor, 0.0, 1.0), 1.45));
    return dotMask * (0.28 + 0.72 * glint) * litGate * uSparkle;
  }

  void main() {
    // Dissolve smoothly into mist during 0.0-0.6s of EXPLODE -> SNOW transition
    float finalAlpha = uIslandAlpha;
    if (finalAlpha < 0.008) discard;

    vec3 P = vLocalPos;
    float radialDist = length(P.xz);
    vec3 V = normalize(uCamLocalPos - P);

    // Continuous smooth region weights (ZERO hard branch jump across the rolled rim!)
    float topWeight = 1.0 - smoothstep(0.90, 1.08, vSurfaceT);
    float lipFrac = clamp(vSurfaceT - 1.0, 0.0, 1.0);
    float tuckFrac = clamp(vSurfaceT - 2.0, 0.0, 1.0);

    vec4 hmCenter = textureLod(uHeightMap, P.xz * uInvMapSpan + 0.5, 0.0);

    // 1. Silky smooth macro surface normal (per-pixel heightmap normal on top cap, seamlessly blended to rolled lip normal)
    vec3 baseN = normalize(vLocalNormal);
    if (topWeight > 0.002) {
      float eps = 0.045 * uR;
      float hL = sampleSnowHeight(P.xz - vec2(eps, 0.0));
      float hR = sampleSnowHeight(P.xz + vec2(eps, 0.0));
      float hD = sampleSnowHeight(P.xz - vec2(0.0, eps));
      float hU = sampleSnowHeight(P.xz + vec2(0.0, eps));
      vec3 heightN = normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
      baseN = normalize(mix(baseN, heightN, topWeight));
    }

    // 2. Delicate velvety powdery snow grain (smooth normals without rough blotches)
    vec2 grainDelta = evalSnowGrainDelta(P);
    float grainStrength = mix(0.03, 0.085, topWeight) * (1.0 - tuckFrac * 0.6);
    vec3 N = normalize(baseN + vec3(grainDelta.x, 0.0, grainDelta.y) * grainStrength);

    // 3. Virtual local tree light diffuse with smoothstep(0.05, 0.6) contrast curve
    vec3 L = normalize(uLightPos - P);
    float rawDiff = max(dot(N, L), 0.0);
    float cShift = clamp((uContrast - 1.0) * 0.14, -0.10, 0.18);
    float diff = smoothstep(0.05 + cShift, max(0.22, 0.60 - cShift), rawDiff);

    // Smooth upper-lip wrap so the rolled snow edge transitions softly from top sky-blue to overhang shadow
    float lipSoftWrap = (1.0 - smoothstep(0.0, 0.62, lipFrac)) * (1.0 - topWeight) * 0.30;
    diff = max(diff, lipSoftWrap);

    // 4. 16-step soft self-shadow raymarch on height() toward local uLightPos (active in TREE; skips in EXPLODE/SNOW)
    float lipShadow = mix(0.68, 0.08, smoothstep(0.0, 0.78, lipFrac)) * (1.0 - tuckFrac);
    float shadowVis = lipShadow;
    float rayActive = topWeight * (1.0 - smoothstep(0.55, 0.92, max(uExplode, uSnowBlend)));
    if (rayActive > 0.002) {
      float rawShadow = traceSnowShadow(P + vec3(0.0, 0.008 * uR, 0.0), uLightPos);
      float topShadow = mix(1.0, rawShadow, clamp(uShadowStrength, 0.0, 1.0));
      shadowVis = mix(mix(lipShadow, 1.0, topWeight), topShadow, rayActive);
    } else if (topWeight > 0.002) {
      shadowVis = mix(lipShadow, 1.0, topWeight);
    }

    // 5. Soft contact shadows (trunk base + registered gift boxes) & subtle dappled foliage shadow
    float trunkShadow = 1.0 - 0.28 * exp(-(radialDist * radialDist) / ((0.135 * uR) * (0.135 * uR)));
    float giftShadow = 1.0;
    for (int i = 0; i < MAX_GIFT_SHADOWS; i++) {
      if (i >= uGiftCount) break;
      vec4 gs = uGiftShadows[i];
      vec2 gd = P.xz - gs.xy;
      float gRad = max(gs.z, 0.05);
      float gOcc = exp(-dot(gd, gd) / (gRad * gRad)) * gs.w;
      giftShadow *= (1.0 - gOcc);
    }
    float foliageDapple = mix(1.0, hmCenter.a, topWeight);

    float litFactor = diff * shadowVis * trunkShadow * giftShadow * foliageDapple;

    // 6. Warm-to-cool snow color palette (ACES-calibrated so #FFBE76 stays rich honey-gold, never whitewashed!):
    //    Center & gift cluster (r <= 1.25R): rich warm #FFBE76 candlelight amber
    //    Outer snow apron (r >= 1.36R): crisp cool winter ice-blue (#a8c4ec / #7492c4)
    float warmRange = max(0.30, uLightRange) * uR;
    float edgeCut = 1.0 - smoothstep(warmRange * 0.78, warmRange * 1.04, radialDist);
    float warmCore = exp(-(radialDist * radialDist) / ((0.78 * uR) * (0.78 * uR)));
    float warmSpread = exp(-(radialDist * radialDist) / ((1.22 * uR) * (1.22 * uR))) * edgeCut;
    float warmStrength = clamp((warmCore * 0.56 + warmSpread * 0.68) * uWarmGlow, 0.0, 1.0) * topWeight;

    // Keep linear intensity ~0.88-0.96 so ACESFilmic preserves rich #FFBE76 golden saturation instead of desaturating to white
    vec3 richWarm = mix(uWarmLitColor * 0.90, uWarmAmberColor * 0.98, 0.86);
    vec3 warmCol = richWarm * (0.94 + 0.12 * uLightBreath);
    vec3 litColor = mix(uCoolLitColor * 0.96, warmCol, warmStrength);

    // Warm candlelight bounce tints nearby shadows around trunk & gifts amber-warm while outer rim stays crisp cool blue
    vec3 shadowBase = mix(uShadowColor, uShadowColor * 0.72, smoothstep(0.28, 1.0, lipFrac));
    shadowBase = mix(shadowBase, uWarmAmberColor * 0.42, warmStrength * 0.62 * topWeight);
    shadowBase = mix(shadowBase, uUnderRockColor, tuckFrac * 0.85);

    vec3 surfaceCol = mix(shadowBase, litColor, litFactor);

    // Subtle rich #FFBE76 hearth-glow pool beneath trunk & gifts (respects trunk & gift contact shadows!)
    float spillPool = (warmCore * 0.11 + warmSpread * 0.065) * uWarmGlow * topWeight;
    surfaceCol += uWarmAmberColor * spillPool * trunkShadow * giftShadow * (0.94 + 0.10 * uLightBreath);

    // 7. Gentle wave-trough shading (subtle cool tint, zero dark craters)
    float cavityAO = hmCenter.b * topWeight * min(1.0, uBumpHeight);
    surfaceCol *= (1.0 - 0.12 * cavityAO);

    // 8. Continuous thin bright rim highlight (#9fc4ff) along outer snow perimeter to separate from dark sky
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    float outerEdgeMask = smoothstep(0.76, 1.04, vSurfaceT) * (1.0 - smoothstep(1.20, 1.72, vSurfaceT));
    surfaceCol += uRimColor * fresnel * outerEdgeMask * 0.56;

    // 9. Micro-crystal snow sparkles (vivid on illuminated slopes, nearly extinguished in cast shadows)
    float sparkleMask = 1.0 - smoothstep(1.05, 1.35, vSurfaceT);
    if (sparkleMask > 0.01) {
      float microGlint = evalMicroSparkle(P.xz, V, litFactor);
      vec3 glintTint = mix(vec3(0.90, 0.96, 1.0), vec3(1.0, 0.88, 0.66), warmStrength);
      surfaceCol += glintTint * microGlint * sparkleMask * 0.72;
    }

    outColor = vec4(surfaceCol, finalAlpha);
  }
`;

// ============================================================================
// 1,500 Surface Snow Sparkles — bright on lit faces, nearly off inside cast shadows
// ============================================================================
const SPARKLE_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aWarmth;
  attribute float aLitFactor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uReducedMotion;
  uniform float uSparkle;
  uniform float uOpacity;

  varying float vAlpha;
  varying float vWarmth;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float speed = mix(aSpeed, aSpeed * 0.22, uReducedMotion);
    float wave = 0.5 + 0.5 * sin(uTime * speed + aPhase);
    float glint = pow(wave, 4.8);

    float litGate = mix(0.04, 1.0, pow(clamp(aLitFactor, 0.0, 1.0), 1.35));
    vAlpha = (0.28 + 0.72 * glint) * litGate * clamp(uSparkle, 0.0, 2.0) * uOpacity;
    vWarmth = aWarmth;

    float distScale = 14.0 / max(-mvPosition.z, 2.0);
    float px = clamp(aSize * distScale * (0.85 + 0.50 * glint) * mix(0.65, 1.10, litGate), 1.0, 3.2);
    gl_PointSize = px * uPixelRatio;
  }
`;

const SPARKLE_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  varying float vWarmth;

  void main() {
    if (vAlpha < 0.01) discard;
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.06, dist);
    vec3 iceSparkle = vec3(0.88, 0.95, 1.0);
    vec3 warmSparkle = vec3(1.0, 0.93, 0.78);
    vec3 col = mix(iceSparkle, warmSparkle, vWarmth);

    gl_FragColor = vec4(col, soft * vAlpha * 0.92);
  }
`;

// ============================================================================
// Aesthetic Luminous Rings — Anti-Aliased Liquid-Gold Core Filaments + Soft Aura Ribbon + Stardust
// (Rings & stardust stay stationary in world yaw; silky optical edge feathering eliminates jaggedness)
// ============================================================================
const RING_FILAMENT_VERTEX_SHADER = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vViewDir;
  varying float vAngle;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    // In TorusGeometry (rotated +PI/2 around X), local (x, y) maps to world (x, z)
    vAngle = atan(position.y, position.x);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RING_FILAMENT_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uPhaseOffset;
  uniform float uLightBreath;
  uniform float uGlow;
  uniform float uReducedMotion;
  uniform vec3 uHoneyGold;
  uniform vec3 uChampagneGold;
  uniform vec3 uIvoryCore;

  varying vec3 vViewNormal;
  varying vec3 vViewDir;
  varying float vAngle;

  void main() {
    // Zero discard -> keeps GPU Early-Z hardware culling 100% active behind the island!
    float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
    float feather = smoothstep(0.06, 0.86, ndv);
    float hotCore = ndv * ndv;

    // Graceful orbital liquid-gold sheen crests gliding slowly in opposite directions
    float rate = mix(uSpeed, uSpeed * 0.14, uReducedMotion);
    float arcPhase = vAngle - uTime * rate;
    float c1 = 0.5 + 0.5 * cos(arcPhase * 2.0 + uPhaseOffset);
    float c2 = 0.5 + 0.5 * cos(arcPhase * 3.0 - uTime * rate * 0.35 + 1.9);
    float sheen = 0.68 + 0.38 * (c1 * c1) + 0.16 * (c2 * c2 * c2);

    // Jewel-like luminance emphasis on sweeping left/right flanks & front crescent; delicately softer far back
    float absCos = abs(cos(vAngle));
    float flankGleam = 0.72 + 0.42 * (absCos * sqrt(absCos));
    float frontGrace = mix(0.50, 1.12, 0.5 + 0.5 * sin(vAngle));

    vec3 col = mix(uHoneyGold, uChampagneGold, feather);
    col = mix(col, uIvoryCore, hotCore * (0.48 + 0.38 * c1 * c1));

    float breath = 0.94 + 0.10 * uLightBreath;
    float intensity = feather * sheen * flankGleam * frontGrace * breath * uGlow;
    float alpha = clamp(uOpacity * intensity, 0.0, 1.0);

    gl_FragColor = vec4(col * (1.15 + 0.55 * hotCore) * uGlow, alpha);
  }
`;

const RING_HALO_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vViewDir;

  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RING_HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uR;
  uniform float uRInner;
  uniform float uROuter;
  uniform float uRMin;
  uniform float uRMax;
  uniform float uOpacity;
  uniform float uGlow;
  uniform float uLightBreath;
  uniform float uReducedMotion;
  uniform vec3 uHoneyGold;
  uniform vec3 uChampagneGold;

  varying vec3 vLocalPos;
  varying vec3 vViewDir;

  void main() {
    // Zero discard & zero atan() -> full Hardware Early-Z culling + blazing fast ALU!
    float r = max(length(vLocalPos.xz), 0.001);
    float ca = vLocalPos.x / r;
    float sa = vLocalPos.z / r;
    float absCa = abs(ca);

    float edgeMask =
      smoothstep(uRMin, uRMin + 0.09 * uR, r) *
      (1.0 - smoothstep(uRMax - 0.12 * uR, uRMax, r));

    // Tight, aristocratic velvet golden halo cradling each sleek filament
    float dIn = (r - uRInner) / (0.042 * uR);
    float dOut = (r - uROuter) / (0.046 * uR);
    float glowIn = exp(-dIn * dIn) * 0.34;
    float glowOut = exp(-dOut * dOut) * 0.22;

    // Fast trig double-angle orbital stardust mist hugging the sweeping left/right wings
    float tAnim = uTime * mix(1.0, 0.14, uReducedMotion);
    float midCenter = (uRInner + uROuter) * 0.5;
    float dMid = (r - midCenter) / max((uROuter - uRInner) * 0.55, 0.10 * uR);
    float bandMask = exp(-dMid * dMid);

    float cos2a = 2.0 * ca * ca - 1.0;
    float sin2a = 2.0 * sa * ca;
    float p1 = tAnim * 0.24 - (r - uRInner) * (4.6 / uR);
    float swirl1 = 0.5 + 0.5 * (sin2a * cos(p1) - cos2a * sin(p1));
    float wingFocus = absCa * absCa;
    float dustVeil = bandMask * (0.24 + 0.76 * swirl1) * (0.14 + 0.86 * wingFocus) * 0.16;

    float flankAccent = 0.60 + 0.60 * (absCa * sqrt(absCa));
    float frontAccent = mix(0.45, 1.08, 0.5 + 0.5 * sa);
    float tiltFade = smoothstep(0.02, 0.15, abs(vViewDir.y));

    float total = (glowIn + glowOut + dustVeil) * edgeMask * flankAccent * frontAccent * tiltFade;
    float breath = 0.94 + 0.08 * uLightBreath;

    vec3 col = mix(uHoneyGold, uChampagneGold, clamp((glowIn + glowOut) * 2.2, 0.0, 1.0));
    gl_FragColor = vec4(col * breath * uGlow * 1.15, clamp(total * uOpacity * uGlow, 0.0, 0.72));
  }
`;

// Multi-Scale Counter-Rotating Golden Stardust & Delicate 4-Point Cross-Star Glints
const RING_DUST_VERTEX_SHADER = /* glsl */ `
  attribute float aRadius;
  attribute float aBaseAngle;
  attribute float aSpeed;
  attribute float aYBase;
  attribute float aSize;
  attribute float aPhase;
  attribute float aBright;
  attribute float aStarKind;
  attribute float aWarmMix;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform float uReducedMotion;
  uniform float uGlow;

  varying float vAlpha;
  varying float vStarKind;
  varying float vWarmMix;

  void main() {
    float driftRate = mix(aSpeed, aSpeed * 0.14, uReducedMotion);
    float ang = aBaseAngle + uTime * driftRate;
    float bob = sin(uTime * 1.15 + aPhase) * 0.036 * (1.0 - uReducedMotion);

    vec3 pos = vec3(cos(ang) * aRadius, aYBase + bob, sin(ang) * aRadius);
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkleWave = 0.52 + 0.48 * sin(uTime * (aStarKind > 0.5 ? 2.6 : 1.9) + aPhase * 3.1);
    float glint = aStarKind > 0.5 ? pow(twinkleWave, 2.0) : twinkleWave;
    float twinkle = mix(glint, 0.84, uReducedMotion);

    // Sweeping wing emphasis matching the golden aura
    float wingBoost = 0.72 + 0.45 * pow(abs(cos(ang)), 1.15);
    vAlpha = uOpacity * aBright * twinkle * wingBoost * uGlow;
    vStarKind = aStarKind;
    vWarmMix = aWarmMix;

    float distScale = 19.0 / max(-mvPosition.z, 2.0);
    float minPx = aStarKind > 0.5 ? 3.8 : 1.65;
    float maxPx = aStarKind > 0.5 ? 8.8 : 3.8;
    gl_PointSize = clamp(aSize * distScale * (aStarKind > 0.5 ? (0.80 + 0.40 * glint) : 1.0), minPx, maxPx) * uPixelRatio;
  }
`;

const RING_DUST_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uAmberGold;
  uniform vec3 uChampagne;

  varying float vAlpha;
  varying float vStarKind;
  varying float vWarmMix;

  void main() {
    if (vAlpha < 0.005) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;

    float core = exp(-dist * dist * 20.0);
    float halo = smoothstep(0.5, 0.04, dist) * 0.48;
    float shape = core + halo;

    // Exquisite 4-point cross-star rays on hero sparkles
    if (vStarKind > 0.5) {
      float rayH = exp(-abs(uv.y) * 22.0) * exp(-abs(uv.x) * 4.4);
      float rayV = exp(-abs(uv.x) * 22.0) * exp(-abs(uv.y) * 4.4);
      float starCross = (rayH + rayV) * smoothstep(0.5, 0.08, dist);
      shape = max(shape, core * 1.25 + starCross * 1.05);
    }

    vec3 col = mix(uAmberGold, uChampagne, clamp(vWarmMix + core * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * (1.20 + 0.45 * core), min(1.0, shape) * vAlpha);
  }
`;

// ============================================================================
// Rugged, Chiseled, Dark Twilight-Slate Rock Underside Per-Pixel Shader (GLSL3, >=55 FPS!)
// (True linear THREE.Color uniforms, single-fetch dFdx/dFdy micro-crag normal grain,
//  sweeping moonlight specular, underside fill, warm gold ring bounce & icy Fresnel rim)
// ============================================================================
const ROCK_UNDERSIDE_VERTEX_SHADER = /* glsl */ `
  in float aDepth;
  in float aCrevice;
  in float aRidge;

  out vec3 vLocalPos;
  out vec3 vLocalNormal;
  out float vDepth;
  out float vCrevice;
  out float vRidge;

  void main() {
    vLocalPos = position;
    vLocalNormal = normalize(normal);
    vDepth = aDepth;
    vCrevice = aCrevice;
    vRidge = aRidge;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ROCK_UNDERSIDE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCamLocalPos;
  uniform vec3 uKeyLightLocal;
  uniform vec3 uFillLightLocal;
  uniform float uR;
  uniform float uRingY;
  uniform float uLightBreath;
  uniform float uRingGlow;
  uniform float uIslandAlpha;

  uniform vec3 uUpperSlate;
  uniform vec3 uMidBasalt;
  uniform vec3 uDeepAbyss;
  uniform vec3 uCreviceCol;
  uniform vec3 uFrostTint;
  uniform vec3 uGoldBounce;
  uniform vec3 uRimCol;

  in vec3 vLocalPos;
  in vec3 vLocalNormal;
  in float vDepth;
  in float vCrevice;
  in float vRidge;

  out vec4 outColor;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec3 P = vLocalPos;
    vec3 V = normalize(uCamLocalPos - P);
    vec3 baseN = normalize(vLocalNormal);

    // Ultra-fast 1-sample ridged slate micro-grain using hardware dFdx/dFdy (zero multi-sample GPU tax!)
    vec2 grainUV = vec2(P.x + P.z * 0.72, P.y * 1.35 - P.z * 0.58) * (5.2 / uR);
    float g1 = 1.0 - abs(vNoise2(grainUV) * 2.0 - 1.0);
    float crackSample = g1 * g1;
    vec3 surfDX = dFdx(P);
    vec3 surfDY = dFdy(P);
    vec3 bumpDelta = surfDX * dFdx(crackSample) + surfDY * dFdy(crackSample);
    vec3 N = normalize(baseN - bumpDelta * 3.2);

    // Rich dark nocturnal slate/basalt palette (TRUE linear values supplied by THREE.Color uniforms!)
    vec3 baseCol = mix(uUpperSlate, uMidBasalt, smoothstep(0.06, 0.54, vDepth));
    baseCol = mix(baseCol, uDeepAbyss, smoothstep(0.48, 1.00, vDepth));

    float microCrevice = smoothstep(0.28, 0.88, 1.0 - crackSample);
    float totalCrevice = clamp(vCrevice * 0.80 + microCrevice * 0.34, 0.0, 1.0);
    baseCol = mix(baseCol, uCreviceCol, totalCrevice * 0.80);
    baseCol *= (0.78 + 0.42 * vRidge);

    // Delicate frost traces tucked only right beneath the snow lip
    float frostBand = (1.0 - smoothstep(0.02, 0.16, vDepth)) * smoothstep(0.22, 0.80, N.y + 0.35);
    baseCol = mix(baseCol, uFrostTint, frostBand * 0.24 * (1.0 - totalCrevice * 0.7));

    // 1. Crisp Key Moonlight (bold facet contrast + sharp chiseled slate specular)
    vec3 Lk = normalize(uKeyLightLocal);
    float ndlKey = max(dot(N, Lk), 0.0);
    float keyFacet = smoothstep(0.02, 0.88, ndlKey);
    vec3 Hk = normalize(Lk + V);
    float nh = max(dot(N, Hk), 0.0);
    float nh2 = nh * nh;
    float nh4 = nh2 * nh2;
    float nh16 = nh4 * nh4 * nh4 * nh4;
    float slateSpec = nh16 * (1.0 - totalCrevice * 0.8) * 0.18;

    // 2. Underside Cool Fill Light (keeps dark jagged fangs legible when looking up from -28 deg)
    vec3 Lf = normalize(uFillLightLocal);
    float ndlFill = max(dot(N, Lf), 0.0);

    // 3. Delicate Whisper of Warm Champagne-Gold Ring Bounce strictly kissing sharp outer ridges near ring height
    float dRing = (P.y - uRingY) / (0.20 * uR);
    float ringProx = exp(-dRing * dRing);
    float radialOuter = smoothstep(0.45 * uR, 1.15 * uR, length(P.xz));
    float outwardFacing = clamp(dot(normalize(vec2(N.x, N.z) + vec2(1e-5)), normalize(P.xz + vec2(1e-5))), 0.0, 1.0);
    float goldBounce = ringProx * radialOuter * outwardFacing * (vRidge * vRidge) * uRingGlow;

    // 4. Cool Moonlight Fresnel Silhouette Rim (separates dark jagged stone crisply from night sky)
    float oneMinusNdv = 1.0 - max(dot(N, V), 0.0);
    float fresnel = oneMinusNdv * oneMinusNdv * oneMinusNdv;
    vec3 rimGlow = uRimCol * fresnel * (1.0 - totalCrevice * 0.55) * 0.42;

    vec3 lit =
      baseCol * (0.28 + 1.18 * keyFacet) +
      baseCol * vec3(0.72, 0.94, 1.32) * (0.64 * ndlFill) +
      uRimCol * slateSpec +
      uGoldBounce * goldBounce * 0.065 * (0.94 + 0.08 * uLightBreath) +
      rimGlow;

    // Solid opaque top 78% for crisp jagged silhouette & clean ring occlusion; dissolves cleanly into mist in Stage 1
    float alpha = (1.0 - smoothstep(0.76, 1.0, vDepth) * 0.58) * uIslandAlpha;
    if (alpha < 0.006) discard;
    outColor = vec4(lit, alpha);
  }
`;

// ============================================================================
// Part E — 150 Sparse Pale-Blue Bottom Dust Motes (#8bb8d6) Under Rock Base
// ============================================================================
const BOTTOM_DUST_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aDepthFade;
  attribute float aPhase;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform float uReducedMotion;

  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float sway = (1.0 - uReducedMotion);
    pos.x += sin(uTime * 0.55 + aPhase) * 0.06 * sway;
    pos.y += cos(uTime * 0.48 + aPhase * 1.3) * 0.05 * sway;
    pos.z += sin(uTime * 0.50 + aPhase * 0.8) * 0.06 * sway;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.65 + 0.35 * sin(uTime * 1.2 + aPhase * 2.5);
    vAlpha = aDepthFade * uOpacity * twinkle;

    float distScale = 15.0 / max(-mvPosition.z, 2.0);
    gl_PointSize = clamp(aSize * distScale, 1.4, 3.6) * uPixelRatio;
  }
`;

const BOTTOM_DUST_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.004) discard;
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = smoothstep(0.5, 0.06, dist);
    // Exact #8bb8d6 pale winter-sky dust
    gl_FragColor = vec4(vec3(0.545, 0.722, 0.839), soft * soft * vAlpha);
  }
`;

/**
 * Sculpted Floating Snow Island with Per-Pixel Ray-Marched Snow Shader (60 FPS):
 * - Preserves outer wavy snow silhouette, scalloped hanging drip lip, and rugged craggy rock underside.
 * - Single shared height(x, z) function drives mesh vertices, surface sparkles, gift height, and a
 *   256x256 RGBA16F GPU heightmap for zero-overhead per-pixel normals & 16-step soft self-shadows.
 */
export class SnowIsland {
  constructor() {
    this.group = new THREE.Group();
    this.radius = ISLAND_RADIUS;

    this._rockKeyWorld = new THREE.Vector3(-0.68, 0.36, 0.64).normalize();
    this._rockFillWorld = new THREE.Vector3(0.56, -0.74, 0.38).normalize();
    this._rockKeyLocal = this._rockKeyWorld.clone();
    this._rockFillLocal = this._rockFillWorld.clone();
    this._invWorldQuat = new THREE.Quaternion();
    this._camLocalTemp = new THREE.Vector3(0, 4, 18);
    this._giftShadowUniforms = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0.25, 0));

    this._buildHeightMapTexture();
    this._buildSnowCap();
    this._buildRockUnderside();
    this._buildSurfaceSparkles();
    this._buildMusicBoxRings();
    this._buildIslandGifts();
    this._buildBottomDust();
  }

  /**
   * Registers soft contact shadows beneath gift boxes (called when gifts are placed).
   * @param {Array<{x: number, z: number, radius: number, strength?: number}>} shadows
   */
  setGiftContactShadows(shadows = []) {
    const count = Math.min(8, shadows.length);
    for (let i = 0; i < 8; i++) {
      if (i < count) {
        const s = shadows[i];
        this._giftShadowUniforms[i].set(s.x, s.z, s.radius || 0.26, s.strength ?? 0.52);
      } else {
        this._giftShadowUniforms[i].set(0, 0, 0.25, 0);
      }
    }
    if (this.snowCapMaterial) {
      this.snowCapMaterial.uniforms.uGiftCount.value = count;
    }
  }

  /**
   * Generates a 256x256 RGBA16F DataTexture directly from the exact shared JS height(x, z):
   * - R: base dome + rim elevation offset (relative to RIM_BASE_Y)
   * - G: unscaled mound/hollow/wind relief bump offset (scaled live by uBumpHeight)
   * - B: cavityAO mask [0..1] (hollows, wind troughs & mound feet for extra 20% darkening)
   * - A: subtle dappled pine canopy shadow multiplier around the trunk (r in 0.08R..1.06R)
   */
  _buildHeightMapTexture() {
    const data = new Uint16Array(MAP_SIZE * MAP_SIZE * 4);
    const toHalf = THREE.DataUtils.toHalfFloat;

    for (let iz = 0; iz < MAP_SIZE; iz++) {
      const v = (iz + 0.5) / MAP_SIZE;
      const z = (v - 0.5) * 2.0 * MAP_HALF_EXTENT;
      for (let ix = 0; ix < MAP_SIZE; ix++) {
        const u = (ix + 0.5) / MAP_SIZE;
        const x = (u - 0.5) * 2.0 * MAP_HALF_EXTENT;

        const field = sampleSnowField(x, z);

        // Subtle dappled foliage shadow under the 8-tier pine boughs around the trunk
        const radialNorm = Math.hypot(x, z) / R;
        const ringMask =
          smoothstep(0.08, 0.24, radialNorm) * (1.0 - smoothstep(0.72, 1.06, radialNorm));
        let foliageDapple = 1.0;
        if (ringMask > 0.005) {
          const ang = Math.atan2(z, x);
          const boughs = 0.5 + 0.5 * Math.sin(ang * 8.0 + radialNorm * 4.0);
          const n1 = 0.5 + 0.5 * gradientNoise2D((x / R) * 6.8 + 3.1, (z / R) * 6.8 - 2.4);
          const n2 = 0.5 + 0.5 * gradientNoise2D((x / R) * 14.2 - 4.7, (z / R) * 14.2 + 6.2);
          const blotch = smoothstep(0.34, 0.76, boughs * 0.42 + n1 * 0.38 + n2 * 0.20);
          foliageDapple = 1.0 - blotch * ringMask * 0.14;
        }

        const idx = (iz * MAP_SIZE + ix) * 4;
        data[idx] = toHalf(field.baseH);
        data[idx + 1] = toHalf(field.bumpH);
        data[idx + 2] = toHalf(field.cavityAO);
        data[idx + 3] = toHalf(foliageDapple);
      }
    }

    this.heightMapTexture = new THREE.DataTexture(
      data,
      MAP_SIZE,
      MAP_SIZE,
      THREE.RGBAFormat,
      THREE.HalfFloatType
    );
    this.heightMapTexture.minFilter = THREE.LinearFilter;
    this.heightMapTexture.magFilter = THREE.LinearFilter;
    this.heightMapTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.heightMapTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.heightMapTexture.needsUpdate = true;
  }

  /**
   * Snow cap mesh (160 wedges x 40 top rings + 14 rounded overhang/drip rings + 5 tuck rings)
   * using continuous aSurfaceT (0..1 -> 1..2 -> 2..3) for zero rim discontinuity.
   */
  _buildSnowCap() {
    const radialSegs = 160;
    const topRings = 40;
    const lipSteps = 14;
    const tuckSteps = 5;

    const positions = [];
    const surfaceTs = [];
    const indices = [];
    const ringStarts = [];

    // 1. Center top pole (vertex 0)
    positions.push(0, getIslandHeight(0, 0), 0);
    surfaceTs.push(0.0);

    // 2. Top snow cap: 40 concentric rings (aSurfaceT in 0..1)
    const rimYPerSeg = new Float32Array(radialSegs);

    for (let rIdx = 1; rIdx <= topRings; rIdx++) {
      const t = rIdx / topRings;
      ringStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const r = rMax * t;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = getIslandHeight(x, z);

        positions.push(x, y, z);
        surfaceTs.push(t);

        if (rIdx === topRings) {
          rimYPerSeg[s] = y;
        }
      }
    }

    // 3. Smooth C1-continuous rounded rolled rim + organic scalloped hanging snow drip overhang (aSurfaceT in 1..2)
    const phi0 = 0.22;
    const sinPhi0 = Math.sin(phi0);
    const cosPhi0 = Math.cos(phi0);

    for (let k = 1; k <= lipSteps; k++) {
      const frac = k / lipSteps;
      const phi = phi0 + frac * (Math.PI - phi0);

      ringStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const dripD = getDripDepth(a);
        const halfD = dripD / (1.0 + cosPhi0);
        const bulgeX = (0.044 + 0.018 * Math.max(0, Math.sin(5.0 * a + 0.7))) * R;
        const dr = (Math.sin(phi) - sinPhi0) * bulgeX;
        const dy = (Math.cos(phi) - cosPhi0) * halfD;
        const edgeMicro =
          gradientNoise2D(Math.cos(a) * 4.5 + 1.2, Math.sin(a) * 4.5 - 2.3) *
          0.012 *
          R *
          Math.sin(frac * Math.PI);
        const r = rMax + dr + edgeMicro;

        positions.push(Math.cos(a) * r, rimYPerSeg[s] + dy, Math.sin(a) * r);
        surfaceTs.push(1.0 + frac);
      }
    }

    // 4. Underside tuck-in shelf sealing smoothly behind the overhanging snow lip (aSurfaceT in 2..3)
    for (let k = 1; k <= tuckSteps; k++) {
      const u = k / tuckSteps;
      ringStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const dripD = getDripDepth(a);
        const bulgeX = (0.044 + 0.018 * Math.max(0, Math.sin(5.0 * a + 0.7))) * R;
        const lipBotR = rMax - sinPhi0 * bulgeX;
        const r = lipBotR * (1.0 - 0.26 * u);
        const y = rimYPerSeg[s] - dripD + Math.sin(u * Math.PI * 0.5) * (0.045 * R);

        positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
        surfaceTs.push(2.0 + u);
      }
    }

    const firstRing = ringStarts[0];
    for (let s = 0; s < radialSegs; s++) {
      const ns = (s + 1) % radialSegs;
      indices.push(0, firstRing + ns, firstRing + s);
    }

    for (let i = 0; i < ringStarts.length - 1; i++) {
      const curr = ringStarts[i];
      const nxt = ringStarts[i + 1];
      for (let s = 0; s < radialSegs; s++) {
        const ns = (s + 1) % radialSegs;
        const a = curr + s;
        const b = curr + ns;
        const c = nxt + s;
        const d = nxt + ns;
        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aSurfaceT', new THREE.Float32BufferAttribute(surfaceTs, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    this.snowCapMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SNOW_CAP_VERTEX_SHADER,
      fragmentShader: SNOW_CAP_FRAGMENT_SHADER,
      uniforms: {
        uHeightMap: { value: this.heightMapTexture },
        uInvMapSpan: { value: 1.0 / (2.0 * MAP_HALF_EXTENT) },
        uR: { value: R },
        uRimBaseY: { value: RIM_BASE_Y },
        uLightPos: { value: new THREE.Vector3(0, CENTER_PEAK_Y + (snow.lightHeight ?? 0.55) * R, 0) },
        uCamLocalPos: { value: this._camLocalTemp.clone() },
        uLightRange: { value: snow.lightRange ?? 1.3 },
        uBumpHeight: { value: snow.bumpHeight ?? 1.0 },
        uShadowStrength: { value: snow.shadowStrength ?? 0.85 },
        uContrast: { value: snow.contrast ?? 1.0 },
        uSparkle: { value: snow.sparkle ?? 1.0 },
        uLightBreath: { value: 1.0 },
        uSnowBlend: { value: 0.0 },
        uExplode: { value: 0.0 },
        uTime: { value: 0.0 },
        uReducedMotion: { value: 0.0 },
        uIslandAlpha: { value: 1.0 },

        uGiftShadows: { value: this._giftShadowUniforms },
        uGiftCount: { value: 0 },

        uWarmLitColor: { value: new THREE.Color(0xffe2b0) },
        uWarmAmberColor: { value: new THREE.Color(0xffbe76) },
        uWarmGlow: { value: snow.warmGlow ?? 1.0 },
        uCoolLitColor: { value: new THREE.Color(0xa9c5ec) },
        uShadowColor: { value: new THREE.Color(0x7492c4) },
        uRimColor: { value: new THREE.Color(0x9fc4ff) },
        uUnderRockColor: { value: new THREE.Color(0x2c4268) },
      },
      transparent: true,
      depthWrite: true,
    });

    this.snowCapMesh = new THREE.Mesh(geometry, this.snowCapMaterial);
    this.snowCapMesh.renderOrder = 1;
    this.snowCapMesh.userData.hideInBloom = false;
    this.group.add(this.snowCapMesh);
  }

  /**
   * Sculpted Chunky, Angular, Craggy Dark-Slate Rock Underside:
   * - Bold chiseled cliff topology (64x24) with cohesive Voronoi rock slabs, sharp V-fissures,
   *   terraced overhanging cliff shelves, and 5 chunky hanging stone crags (zero paper-thin spikes,
   *   strictly tucked inside snow overhang from top-down view!).
   * - True linear twilight-slate colors + fast GLSL3 dFdx/dFdy micro-crag shader (>=55 FPS).
   */
  _buildRockUnderside() {
    const rockSegs = 64;
    const rockRings = 24;

    const rough = islandStyle.rockRoughness ?? 1.18;
    const depthScale = islandStyle.rockDepthScale ?? 1.12;

    const positions = [];
    const indices = [];
    const meta = [];
    const ringStarts = [];

    // 5 chunky angular hanging stone crags / inverted cliff spurs (in units of R)
    const rockFangs = [
      { x:  0.18, z: -0.08, rad: 0.62, drop: 0.30, jut: 0.10 }, // off-center solid main spire
      { x: -0.62, z:  0.42, rad: 0.56, drop: 0.24, jut: 0.11 }, // front-left craggy rock mass
      { x:  0.66, z:  0.38, rad: 0.52, drop: 0.22, jut: 0.10 }, // front-right angular buttress
      { x: -0.52, z: -0.54, rad: 0.56, drop: 0.24, jut: 0.11 }, // back-left cliff spur
      { x:  0.68, z: -0.34, rad: 0.50, drop: 0.20, jut: 0.10 }, // side-right faceted block
    ];

    const evalFangs = (px, pz) => {
      let drop = 0.0;
      let jut = 0.0;
      for (let i = 0; i < rockFangs.length; i++) {
        const f = rockFangs[i];
        const d = Math.hypot(px - f.x, pz - f.z);
        if (d < f.rad) {
          const w = Math.pow(1.0 - d / f.rad, 1.45);
          drop += w * f.drop;
          jut += w * f.jut;
        }
      }
      return { drop, jut };
    };

    const yBottom = RIM_BASE_Y - 0.14 * R - ROCK_DEPTH * 1.42 * depthScale;
    const tipX = 0.18 * R;
    const tipZ = -0.08 * R;

    for (let rIdx = 0; rIdx < rockRings; rIdx++) {
      const v = rIdx / rockRings;
      // Chunky inverted-mountain cliff taper
      const baseTaper = Math.pow(1.0 - v, 0.72);
      const centerShift = v * v * (3.0 - 2.0 * v);
      const cx = tipX * centerShift;
      const cz = tipZ * centerShift;
      const cragEnv = smoothstep(0.0, 0.16, v);
      const tipTaper = 1.0 - smoothstep(0.76, 1.0, v) * 0.55;

      ringStarts.push(positions.length / 3);
      for (let s = 0; s < rockSegs; s++) {
        const a = (s / rockSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const dripD = getDripDepth(a);
        const rimY = RIM_BASE_Y + getRimElevationOffset(a);

        const rTop = rMax * 0.87;
        const yTop = rimY - dripD * 0.44;

        const ca = Math.cos(a);
        const sa = Math.sin(a);

        // Stepped angular cliff strata ledges (bold solid stone shelves with shadowed undercuts)
        const strataWarp = gradientNoise2D(ca * 1.6 + 1.3, sa * 1.6 - 0.9) * 0.48;
        const strataPhase = v * 3.4 + strataWarp;
        const strataFrac = strataPhase - Math.floor(strataPhase);
        const ledgeShape =
          (strataFrac < 0.28 ? strataFrac / 0.28 : 1.0 - (strataFrac - 0.28) / 0.72) - 0.5;
        const strataStep = ledgeShape * 0.068 * rough * Math.sin(v * Math.PI);

        // Cohesive mid-frequency Voronoi cliff slabs + clear V-shaped fissures (zero thin spikes!)
        const voro1 = voronoiRock2D(ca * 2.15 + v * 1.5 + 4.3, sa * 2.15 - v * 1.4 + 1.7);
        const voro2 = voronoiRock2D(ca * 3.9 - v * 2.3 - 2.1, sa * 3.9 + v * 2.4 + 5.2);
        const crack1 = 1.0 - smoothstep(0.0, 0.24, voro1.edge);
        const crack2 = 1.0 - smoothstep(0.0, 0.20, voro2.edge);
        const blockOut = (0.54 - voro1.f1) * 0.24 - crack1 * 0.17 - crack2 * 0.07;

        // Bold ridged cliff buttresses & angular stone ribs
        const n1 = gradientNoise2D(ca * 2.4 + v * 1.2 + 7.2, sa * 2.4 - v * 1.1 + 2.1);
        const sharpSpine1 = Math.pow(1.0 - Math.abs(n1), 2.05);
        const buttress =
          0.60 * Math.sin(5.0 * a + 0.4 + v * 0.8) +
          0.40 * Math.cos(9.0 * a - 1.1 - v * 1.1);
        const spineOut = (sharpSpine1 - 0.36) * 0.26 + buttress * 0.095;

        const rBase = Math.max(0.04 * R, rTop * (baseTaper + strataStep));
        const px = (cx + ca * rBase) / R;
        const pz = (cz + sa * rBase) / R;
        const fangs = evalFangs(px, pz);

        const radialCrag = (blockOut + spineOut + fangs.jut) * R * rough * cragEnv * tipTaper;
        // Strict radial envelope: stone ALWAYS stays safely tucked under the snow overhang from top-down!
        const maxSafeR = rMax * (0.905 - 0.14 * v);
        const r = Math.min(maxSafeR, Math.max(0.03 * R, rBase + radialCrag));

        const x = cx + ca * r;
        const z = cz + sa * r;

        const verticalCrag =
          ((sharpSpine1 - 0.42) * 0.10 - crack1 * 0.075 + (0.50 - voro2.f1) * 0.055) *
            R *
            rough *
            cragEnv -
          fangs.drop * R * Math.min(1.25, rough) * cragEnv;

        const y = yTop + (yBottom - yTop) * Math.pow(v, 0.86) + verticalCrag;

        const crevice = Math.max(
          0.0,
          Math.min(1.0, crack1 * 0.76 + crack2 * 0.38 + Math.max(0.0, -ledgeShape) * 0.52)
        );
        const ridge = Math.max(
          0.0,
          Math.min(
            1.0,
            sharpSpine1 * 0.56 +
              (1.0 - Math.min(1.0, voro1.f1)) * 0.38 +
              fangs.jut * 2.0 +
              Math.max(0.0, ledgeShape) * 0.42
          )
        );

        positions.push(x, y, z);
        meta.push({ v, crevice, ridge });
      }
    }

    // Off-center angular main pinnacle tip
    const tipFangs = evalFangs(tipX / R, tipZ / R);
    const bottomPoleIdx = positions.length / 3;
    const poleY = yBottom - tipFangs.drop * R * Math.min(1.25, rough) * 0.84;
    positions.push(tipX, poleY, tipZ);
    meta.push({ v: 1.0, crevice: 0.32, ridge: 0.62 });

    for (let i = 0; i < ringStarts.length - 1; i++) {
      const curr = ringStarts[i];
      const nxt = ringStarts[i + 1];
      for (let s = 0; s < rockSegs; s++) {
        const ns = (s + 1) % rockSegs;
        const a = curr + s;
        const b = curr + ns;
        const c = nxt + s;
        const d = nxt + ns;
        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }

    const lastRing = ringStarts[ringStarts.length - 1];
    for (let s = 0; s < rockSegs; s++) {
      const ns = (s + 1) % rockSegs;
      indices.push(bottomPoleIdx, lastRing + s, lastRing + ns);
    }

    const indexedGeo = new THREE.BufferGeometry();
    indexedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    indexedGeo.setIndex(indices);
    indexedGeo.computeVertexNormals();
    const smoothNormAttr = indexedGeo.getAttribute('normal');

    const triCount = indices.length / 3;
    const outPos = new Float32Array(triCount * 9);
    const outNorm = new Float32Array(triCount * 9);
    const outDepth = new Float32Array(triCount * 3);
    const outCrevice = new Float32Array(triCount * 3);
    const outRidge = new Float32Array(triCount * 3);

    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const pC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const faceN = new THREE.Vector3();
    const vN = new THREE.Vector3();

    for (let t = 0; t < triCount; t++) {
      const ia = indices[t * 3];
      const ib = indices[t * 3 + 1];
      const ic = indices[t * 3 + 2];

      pA.set(positions[ia * 3], positions[ia * 3 + 1], positions[ia * 3 + 2]);
      pB.set(positions[ib * 3], positions[ib * 3 + 1], positions[ib * 3 + 2]);
      pC.set(positions[ic * 3], positions[ic * 3 + 1], positions[ic * 3 + 2]);

      e1.subVectors(pB, pA);
      e2.subVectors(pC, pA);
      faceN.crossVectors(e1, e2).normalize();

      const verts = [
        { idx: ia, p: pA },
        { idx: ib, p: pB },
        { idx: ic, p: pC },
      ];

      for (let k = 0; k < 3; k++) {
        const idx = verts[k].idx;
        const p = verts[k].p;
        const vOut = t * 3 + k;
        const outBase = vOut * 3;

        outPos[outBase] = p.x;
        outPos[outBase + 1] = p.y;
        outPos[outBase + 2] = p.z;

        // Crisp 76% chiseled facet normal + 24% smooth blend for solid angular stone planes
        vN.set(
          smoothNormAttr.getX(idx) * 0.24 + faceN.x * 0.76,
          smoothNormAttr.getY(idx) * 0.24 + faceN.y * 0.76,
          smoothNormAttr.getZ(idx) * 0.24 + faceN.z * 0.76
        ).normalize();

        outNorm[outBase] = vN.x;
        outNorm[outBase + 1] = vN.y;
        outNorm[outBase + 2] = vN.z;

        const m = meta[idx];
        outDepth[vOut] = m.v;
        outCrevice[vOut] = m.crevice;
        outRidge[vOut] = m.ridge;
      }
    }

    indexedGeo.dispose();

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
    geometry.setAttribute('aDepth', new THREE.BufferAttribute(outDepth, 1));
    geometry.setAttribute('aCrevice', new THREE.BufferAttribute(outCrevice, 1));
    geometry.setAttribute('aRidge', new THREE.BufferAttribute(outRidge, 1));

    this._rockLowestY = poleY;

    this.rockMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: ROCK_UNDERSIDE_VERTEX_SHADER,
      fragmentShader: ROCK_UNDERSIDE_FRAGMENT_SHADER,
      uniforms: {
        uCamLocalPos: { value: this._camLocalTemp.clone() },
        uKeyLightLocal: { value: this._rockKeyLocal.clone() },
        uFillLightLocal: { value: this._rockFillLocal.clone() },
        uR: { value: R },
        uRingY: { value: RIM_BASE_Y - 0.16 * R },
        uLightBreath: { value: 1.0 },
        uRingGlow: { value: islandStyle.ringGlow ?? 1.0 },
        uIslandAlpha: { value: 1.0 },
        // True linear twilight-slate palette (auto-converted from sRGB hex by THREE.Color)
        uUpperSlate: { value: new THREE.Color(0x233d66) },
        uMidBasalt: { value: new THREE.Color(0x132443) },
        uDeepAbyss: { value: new THREE.Color(0x081326) },
        uCreviceCol: { value: new THREE.Color(0x040914) },
        uFrostTint: { value: new THREE.Color(0x5676a6) },
        uGoldBounce: { value: new THREE.Color(0xf2be68) },
        uRimCol: { value: new THREE.Color(0x4f78b2) },
      },
      transparent: true,
      depthWrite: true,
    });

    this.rockMesh = new THREE.Mesh(geometry, this.rockMaterial);
    this.rockMesh.renderOrder = 1;
    this.rockMesh.userData.hideInBloom = false;
    this.group.add(this.rockMesh);
  }

  /**
   * 1,500 fine surface snow sparkles seated on exact height(x, z),
   * bright on illuminated slopes and nearly extinguished inside cast shadows.
   */
  _buildSurfaceSparkles() {
    const count = 1500;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const warmths = new Float32Array(count);
    const litFactors = new Float32Array(count);

    const warmRange = Math.max(0.2, snow.lightRange ?? 1.3) * R;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const t = 0.05 + 0.90 * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2.0;
      const r = getSnowRmax(a) * t;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getIslandHeight(x, z) + 0.014;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.15 + Math.random() * 1.25;
      phases[i] = Math.random() * Math.PI * 2.0;
      speeds[i] = 0.55 + Math.random() * 1.10;
      warmths[i] = Math.max(0.0, 1.0 - r / warmRange);
      litFactors[i] = evalPointLitFactorJS(x, z);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aWarmth', new THREE.BufferAttribute(warmths, 1));
    geo.setAttribute('aLitFactor', new THREE.BufferAttribute(litFactors, 1));

    this.sparkleMaterial = new THREE.ShaderMaterial({
      vertexShader: SPARKLE_VERTEX_SHADER,
      fragmentShader: SPARKLE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uReducedMotion: { value: 0 },
        uSparkle: { value: snow.sparkle ?? 1.0 },
        uOpacity: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.sparklePoints = new THREE.Points(geo, this.sparkleMaterial);
    this.sparklePoints.frustumCulled = false;
    this.sparklePoints.renderOrder = 2;
    this.sparklePoints.userData.hideInBloom = true;
    this.group.add(this.sparklePoints);
  }

  /**
   * Aesthetic Luminous Rings + Velvety Golden Aura Ribbon + Multi-Scale Stardust & 4-Point Glints:
   * - 2 silky anti-aliased spun-gold core filaments (BLOOM_LAYER) with counter-rotating light waves.
   * - 1 sloped horizontal golden mist & swirling stardust aura ribbon hugging both rings & bridge band.
   * - 380 crisp golden stardust motes & tiny 4-point star glints drifting in opposite directions.
   * Exposed as `this.ringsGroup` (added directly to Scene so rings & stardust NEVER rotate with islandGroup).
   */
  _buildMusicBoxRings() {
    this.ringsGroup = new THREE.Group();

    const rInner = (islandStyle.innerRingRadius ?? 1.84) * R;
    const rOuter = (islandStyle.outerRingRadius ?? 2.26) * R;
    const tubeInner = 0.0086 * R;
    const tubeOuter = 0.0068 * R;
    const yInner = RIM_BASE_Y - 0.13 * R;
    const yOuter = RIM_BASE_Y - 0.20 * R;
    const glow = islandStyle.ringGlow ?? 1.0;

    // True linear warm gold palette (converted from sRGB hex by THREE.Color -> zero milky whitewash!)
    const colHoneyGold = new THREE.Color(0xd98f32);
    const colChampagneGold = new THREE.Color(0xf8cb72);
    const colIvoryCore = new THREE.Color(0xfff1cc);

    this.innerRingBaseOpacity = 0.90;
    this.outerRingBaseOpacity = 0.68;

    // 1. Sleek Anti-Aliased Liquid-Gold Core Filaments (BLOOM_LAYER, depth-occluded cleanly behind island)
    this.innerRingMat = new THREE.ShaderMaterial({
      vertexShader: RING_FILAMENT_VERTEX_SHADER,
      fragmentShader: RING_FILAMENT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: this.innerRingBaseOpacity },
        uSpeed: { value: 0.34 }, // counter-clockwise golden sheen
        uPhaseOffset: { value: 0.4 },
        uLightBreath: { value: 1.0 },
        uGlow: { value: glow },
        uReducedMotion: { value: 0 },
        uHoneyGold: { value: colHoneyGold },
        uChampagneGold: { value: colChampagneGold },
        uIvoryCore: { value: colIvoryCore },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(rInner, tubeInner, 10, 220),
      this.innerRingMat
    );
    this.innerRing.rotation.x = Math.PI * 0.5;
    this.innerRing.position.y = yInner;
    this.innerRing.renderOrder = 3;
    this.innerRing.layers.enable(BLOOM_LAYER);

    this.outerRingMat = new THREE.ShaderMaterial({
      vertexShader: RING_FILAMENT_VERTEX_SHADER,
      fragmentShader: RING_FILAMENT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: this.outerRingBaseOpacity },
        uSpeed: { value: -0.25 }, // clockwise golden sheen
        uPhaseOffset: { value: 2.1 },
        uLightBreath: { value: 1.0 },
        uGlow: { value: glow },
        uReducedMotion: { value: 0 },
        uHoneyGold: { value: colHoneyGold },
        uChampagneGold: { value: colChampagneGold },
        uIvoryCore: { value: colIvoryCore },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(rOuter, tubeOuter, 10, 220),
      this.outerRingMat
    );
    this.outerRing.rotation.x = Math.PI * 0.5;
    this.outerRing.position.y = yOuter;
    this.outerRing.renderOrder = 3;
    this.outerRing.layers.enable(BLOOM_LAYER);

    // 2. Sloped Velvety Golden Aura & Swirling Stardust Mist Ribbon (1 draw call, zero hard edges)
    const rMin = rInner - 0.14 * R;
    const rMax = rOuter + 0.20 * R;
    const haloRadii = [rMin, rInner, rOuter, rMax];
    const haloYs = [yInner, yInner, yOuter, yOuter];
    const haloSegs = 128;
    const haloPos = [];
    const haloIdx = [];

    for (let k = 0; k < haloRadii.length; k++) {
      const rk = haloRadii[k];
      const yk = haloYs[k];
      for (let s = 0; s < haloSegs; s++) {
        const a = (s / haloSegs) * Math.PI * 2.0;
        haloPos.push(Math.cos(a) * rk, yk, Math.sin(a) * rk);
      }
    }
    for (let k = 0; k < haloRadii.length - 1; k++) {
      const rowA = k * haloSegs;
      const rowB = (k + 1) * haloSegs;
      for (let s = 0; s < haloSegs; s++) {
        const ns = (s + 1) % haloSegs;
        haloIdx.push(rowA + s, rowB + s, rowB + ns);
        haloIdx.push(rowA + s, rowB + ns, rowA + ns);
      }
    }
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloPos, 3));
    haloGeo.setIndex(haloIdx);

    this.ringHaloMat = new THREE.ShaderMaterial({
      vertexShader: RING_HALO_VERTEX_SHADER,
      fragmentShader: RING_HALO_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uR: { value: R },
        uRInner: { value: rInner },
        uROuter: { value: rOuter },
        uRMin: { value: rMin },
        uRMax: { value: rMax },
        uOpacity: { value: 0.64 },
        uGlow: { value: glow },
        uLightBreath: { value: 1.0 },
        uReducedMotion: { value: 0 },
        uHoneyGold: { value: colHoneyGold },
        uChampagneGold: { value: colChampagneGold },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.ringHaloMesh = new THREE.Mesh(haloGeo, this.ringHaloMat);
    this.ringHaloMesh.renderOrder = 2;
    this.ringHaloMesh.userData.hideInBloom = true;
    this.ringHaloMesh.userData.ignoreInFraming = true;

    // 3. Multi-Scale Counter-Rotating Golden Stardust & Tiny 4-Point Star Glints
    const dustCount = Math.max(80, Math.round(islandStyle.ringDustCount ?? 380));
    const innerCount = Math.round(dustCount * 0.38);
    const outerCount = Math.round(dustCount * 0.34);

    const dummyPos = new Float32Array(dustCount * 3);
    const radii = new Float32Array(dustCount);
    const baseAngles = new Float32Array(dustCount);
    const speeds = new Float32Array(dustCount);
    const yBases = new Float32Array(dustCount);
    const sizes = new Float32Array(dustCount);
    const phases = new Float32Array(dustCount);
    const brights = new Float32Array(dustCount);
    const starKinds = new Float32Array(dustCount);
    const warmMixes = new Float32Array(dustCount);

    for (let i = 0; i < dustCount; i++) {
      let baseR;
      let baseY;
      let ang;
      let speed;
      let radialScatter;
      let trailFrac;

      if (i < innerCount) {
        baseR = rInner;
        baseY = yInner;
        const clusterId = i % 3;
        const clusterHead = (clusterId / 3.0) * Math.PI * 2.0 + 0.25;
        trailFrac = Math.pow(Math.random(), 1.50);
        ang = clusterHead - trailFrac * 1.85 + (Math.random() - 0.5) * 0.24;
        radialScatter = (Math.random() - 0.5) * (0.09 + 0.12 * trailFrac) * R;
        speed = 0.26;
      } else if (i < innerCount + outerCount) {
        const localIdx = i - innerCount;
        baseR = rOuter;
        baseY = yOuter;
        const clusterId = localIdx % 3;
        const clusterHead = (clusterId / 3.0) * Math.PI * 2.0 + 1.35;
        trailFrac = Math.pow(Math.random(), 1.50);
        ang = clusterHead + trailFrac * 1.85 + (Math.random() - 0.5) * 0.24;
        radialScatter = (Math.random() - 0.5) * (0.10 + 0.14 * trailFrac) * R;
        speed = -0.19;
      } else {
        // Gossamer stardust veil suspended gracefully between inner & outer rings (left/right crescent bias)
        const bridgeT = Math.random();
        baseR = rInner + (rOuter - rInner) * bridgeT;
        baseY = yInner + (yOuter - yInner) * bridgeT;
        const wingBias = i % 2 === 0 ? 0.0 : Math.PI;
        trailFrac = Math.random();
        ang = wingBias + (Math.random() - 0.5) * 2.15;
        radialScatter = (Math.random() - 0.5) * 0.15 * R;
        speed = i % 2 === 0 ? 0.13 : -0.11;
      }

      const r = baseR + radialScatter;
      const y = baseY + (Math.random() - 0.5) * (0.09 * R);
      const isHeroStar = Math.random() < 0.14;

      radii[i] = r;
      baseAngles[i] = ang;
      speeds[i] = speed;
      yBases[i] = y;
      sizes[i] = isHeroStar
        ? 5.8 + Math.random() * 3.8
        : 1.9 + (1.0 - trailFrac) * 1.45 + Math.random() * 0.75;
      phases[i] = Math.random() * Math.PI * 2.0;
      brights[i] = isHeroStar
        ? 0.90 + Math.random() * 0.22
        : (0.46 + 0.54 * (1.0 - trailFrac * 0.65)) * (i < innerCount ? 1.0 : 0.88);
      starKinds[i] = isHeroStar ? 1.0 : 0.0;
      warmMixes[i] = isHeroStar ? 0.76 + Math.random() * 0.24 : Math.random() * 0.72;

      const i3 = i * 3;
      dummyPos[i3] = Math.cos(ang) * r;
      dummyPos[i3 + 1] = y;
      dummyPos[i3 + 2] = Math.sin(ang) * r;
    }

    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    dustGeo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    dustGeo.setAttribute('aBaseAngle', new THREE.BufferAttribute(baseAngles, 1));
    dustGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    dustGeo.setAttribute('aYBase', new THREE.BufferAttribute(yBases, 1));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    dustGeo.setAttribute('aBright', new THREE.BufferAttribute(brights, 1));
    dustGeo.setAttribute('aStarKind', new THREE.BufferAttribute(starKinds, 1));
    dustGeo.setAttribute('aWarmMix', new THREE.BufferAttribute(warmMixes, 1));

    this.ringDustMaterial = new THREE.ShaderMaterial({
      vertexShader: RING_DUST_VERTEX_SHADER,
      fragmentShader: RING_DUST_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.98 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uReducedMotion: { value: 0 },
        uGlow: { value: glow },
        uAmberGold: { value: new THREE.Color(0xe6a140) },
        uChampagne: { value: new THREE.Color(0xfff0c4) },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.ringDustPoints = new THREE.Points(dustGeo, this.ringDustMaterial);
    this.ringDustPoints.frustumCulled = false;
    this.ringDustPoints.renderOrder = 4;
    this.ringDustPoints.userData.hideInBloom = true;
    this.ringDustPoints.userData.ignoreInFraming = true;

    this.ringsGroup.add(this.ringHaloMesh, this.innerRing, this.outerRing, this.ringDustPoints);
    // Intentionally NOT added to this.group: added to scene in main.js so rings & stardust do NOT rotate with island!
  }

  /**
   * Part E — 5 cream & gold gift boxes with golden bows placed along the front snow apron
   * (r = 1.05R .. 1.25R), bottoms touching exact getIslandHeight(x, z), warm emissive lift so
   * shadow faces never turn dark/black, batched into just 2 draw calls for steady >=50 FPS,
   * and soft contact shadows wired directly into the snow shader.
   */
  _buildIslandGifts() {
    this.giftsGroup = new THREE.Group();
    const showGifts = Boolean(snow.gifts);
    this.giftsGroup.visible = showGifts;

    // 5 front-arc gifts strictly between r = 1.05R and 1.25R (ang in ~56..140 deg, z > 0)
    const giftSpecs = [
      { ang: 1.00, rMul: 1.12, w: 0.40, h: 0.34, d: 0.38, color: 0xf4ead3, rotY:  0.42 },
      { ang: 1.36, rMul: 1.19, w: 0.34, h: 0.28, d: 0.34, color: 0xe6bf65, rotY: -0.35 },
      { ang: 1.72, rMul: 1.10, w: 0.33, h: 0.39, d: 0.33, color: 0xfaf2df, rotY:  0.24 },
      { ang: 2.06, rMul: 1.23, w: 0.42, h: 0.30, d: 0.38, color: 0xdcb04c, rotY: -0.58 },
      { ang: 2.40, rMul: 1.07, w: 0.36, h: 0.33, d: 0.35, color: 0xf2e5cb, rotY:  0.65 },
    ];

    const boxPositions = [];
    const boxNormals = [];
    const boxColors = [];
    const ribbonPositions = [];
    const ribbonNormals = [];

    const appendGeo = (rawGeo, mat4, dstPos, dstNorm, dstCol, colorObj) => {
      const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
      g.applyMatrix4(mat4);
      const posAttr = g.getAttribute('position');
      const normAttr = g.getAttribute('normal');
      for (let i = 0; i < posAttr.count; i++) {
        dstPos.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
        dstNorm.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
        if (dstCol && colorObj) {
          dstCol.push(colorObj.r, colorObj.g, colorObj.b);
        }
      }
      g.dispose();
    };

    const bowLoopProto = new THREE.TorusGeometry(0.056, 0.015, 8, 18);
    const knotProto = new THREE.SphereGeometry(0.027, 10, 8);
    const tailProto = new THREE.BoxGeometry(0.024, 0.008, 0.092);

    const eps = 0.08;
    const up = new THREE.Vector3(0, 1, 0);
    const slopeNormal = new THREE.Vector3();
    const tiltQuat = new THREE.Quaternion();
    const yawQuat = new THREE.Quaternion();
    const giftQuat = new THREE.Quaternion();
    const giftMat = new THREE.Matrix4();
    const localMat = new THREE.Matrix4();
    const partMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpEuler = new THREE.Euler();
    const boxCol = new THREE.Color();

    const contactShadows = [];

    for (const g of giftSpecs) {
      const r = g.rMul * R;
      const gx = Math.cos(g.ang) * r;
      const gz = Math.sin(g.ang) * r;

      const snowY = getIslandHeight(gx, gz);
      const hL = getIslandHeight(gx - eps, gz);
      const hR = getIslandHeight(gx + eps, gz);
      const hD = getIslandHeight(gx, gz - eps);
      const hU = getIslandHeight(gx, gz + eps);
      slopeNormal.set(hL - hR, 2.0 * eps, hD - hU).normalize();
      tiltQuat.setFromUnitVectors(up, slopeNormal);
      yawQuat.setFromAxisAngle(up, g.rotY);
      giftQuat.copy(tiltQuat).multiply(yawQuat);

      // Subtle 0.028 nestle ensures all 4 bottom corners touch curved snow with zero floating gap
      giftMat.compose(tmpPos.set(gx, snowY - 0.028, gz), giftQuat, tmpScale.set(1, 1, 1));
      boxCol.setHex(g.color);

      const addPart = (proto, px, py, pz, rx, ry, rz, sx, sy, sz, isRibbon) => {
        tmpEuler.set(rx, ry, rz);
        tmpQuat.setFromEuler(tmpEuler);
        localMat.compose(tmpPos.set(px, py, pz), tmpQuat, tmpScale.set(sx, sy, sz));
        partMat.multiplyMatrices(giftMat, localMat);
        if (isRibbon) {
          appendGeo(proto, partMat, ribbonPositions, ribbonNormals, null, null);
        } else {
          appendGeo(proto, partMat, boxPositions, boxNormals, boxColors, boxCol);
        }
      };

      const bodyGeo = new THREE.BoxGeometry(g.w, g.h, g.d);
      addPart(bodyGeo, 0, g.h * 0.5, 0, 0, 0, 0, 1, 1, 1, false);
      bodyGeo.dispose();

      const lidH = g.h * 0.22;
      const lidGeo = new THREE.BoxGeometry(g.w * 1.05, lidH, g.d * 1.05);
      addPart(lidGeo, 0, g.h - lidH * 0.38, 0, 0, 0, 0, 1, 1, 1, false);
      lidGeo.dispose();

      const bandW = 0.046;
      const bandXGeo = new THREE.BoxGeometry(g.w * 1.07, g.h + 0.015, bandW);
      addPart(bandXGeo, 0, g.h * 0.5 + 0.004, 0, 0, 0, 0, 1, 1, 1, true);
      bandXGeo.dispose();

      const bandZGeo = new THREE.BoxGeometry(bandW, g.h + 0.015, g.d * 1.07);
      addPart(bandZGeo, 0, g.h * 0.5 + 0.004, 0, 0, 0, 0, 1, 1, 1, true);
      bandZGeo.dispose();

      const bowY = g.h + lidH * 0.14;
      addPart(bowLoopProto, -0.052, bowY + 0.032, 0, 0.28, 0.25, 0.42, 1.22, 0.72, 0.8, true);
      addPart(bowLoopProto,  0.052, bowY + 0.032, 0, -0.28, -0.25, -0.42, 1.22, 0.72, 0.8, true);
      addPart(knotProto,     0.0,   bowY + 0.024, 0, 0, 0, 0, 1, 1, 1, true);
      addPart(tailProto,    -0.038, bowY + 0.009, 0.048, 0.18, -0.45, 0, 1, 1, 1, true);
      addPart(tailProto,     0.038, bowY + 0.009, 0.048, 0.18,  0.45, 0, 1, 1, 1, true);

      contactShadows.push({
        x: gx,
        z: gz,
        radius: Math.max(g.w, g.d) * 0.82,
        strength: 0.42,
      });
    }

    bowLoopProto.dispose();
    knotProto.dispose();
    tailProto.dispose();

    const mergedBoxGeo = new THREE.BufferGeometry();
    mergedBoxGeo.setAttribute('position', new THREE.Float32BufferAttribute(boxPositions, 3));
    mergedBoxGeo.setAttribute('normal', new THREE.Float32BufferAttribute(boxNormals, 3));
    mergedBoxGeo.setAttribute('color', new THREE.Float32BufferAttribute(boxColors, 3));

    const mergedBoxMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x7a4f22,
      emissiveIntensity: 0.42,
      roughness: 0.46,
      metalness: 0.12,
      transparent: true,
      opacity: 1.0,
    });
    this.giftBoxesMesh = new THREE.Mesh(mergedBoxGeo, mergedBoxMat);
    this.giftsGroup.add(this.giftBoxesMesh);

    const mergedRibbonGeo = new THREE.BufferGeometry();
    mergedRibbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribbonPositions, 3));
    mergedRibbonGeo.setAttribute('normal', new THREE.Float32BufferAttribute(ribbonNormals, 3));

    const mergedRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xe9be56,
      emissive: 0x8a581c,
      emissiveIntensity: 0.48,
      metalness: 0.36,
      roughness: 0.28,
      transparent: true,
      opacity: 1.0,
    });
    this.giftRibbonsMesh = new THREE.Mesh(mergedRibbonGeo, mergedRibbonMat);
    this.giftsGroup.add(this.giftRibbonsMesh);

    this.group.add(this.giftsGroup);
    this.setGiftContactShadows(showGifts ? contactShadows : []);
  }

  /**
   * Section 3 — 48 delicate small pale-blue dust motes (#8bb8d6) fading progressively downward below the jagged crags.
   */
  _buildBottomDust() {
    const count = 48;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const depthFades = new Float32Array(count);
    const phases = new Float32Array(count);

    const rockBottomY = this._rockLowestY ?? (RIM_BASE_Y - 0.14 * R - ROCK_DEPTH * 1.48);
    const dustStartY = RIM_BASE_Y - 0.42 * R;
    const maxDrop = 0.68 * R;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const dropFrac = Math.pow(Math.random(), 0.85);
      const ang = Math.random() * Math.PI * 2.0;
      const maxRAtDepth = ISLAND_RADIUS * (0.78 - dropFrac * 0.44);
      const r = Math.sqrt(Math.random()) * maxRAtDepth;

      const centerConeOffset = (1.0 - r / Math.max(ISLAND_RADIUS, 0.1)) * (dustStartY - rockBottomY) * 0.76;
      const x = Math.cos(ang) * r + 0.12 * R * dropFrac;
      const z = Math.sin(ang) * r - 0.06 * R * dropFrac;
      const y = dustStartY - centerConeOffset - dropFrac * maxDrop;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = (1.65 + Math.random() * 1.45) * (1.0 - dropFrac * 0.25);
      depthFades[i] = Math.pow(1.0 - dropFrac, 1.65) * (0.76 + Math.random() * 0.24);
      phases[i] = Math.random() * Math.PI * 2.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aDepthFade', new THREE.BufferAttribute(depthFades, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.bottomDustMaterial = new THREE.ShaderMaterial({
      vertexShader: BOTTOM_DUST_VERTEX_SHADER,
      fragmentShader: BOTTOM_DUST_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1.0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uReducedMotion: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.bottomDustPoints = new THREE.Points(geo, this.bottomDustMaterial);
    this.bottomDustPoints.frustumCulled = false;
    this.bottomDustPoints.renderOrder = 0;
    this.bottomDustPoints.userData.hideInBloom = true;
    this.group.add(this.bottomDustPoints);
  }

  /**
   * Returns clickable meshes for the snow island & 2 luminous rings (used in EXPLODE after viewedCount >= 1).
   */
  getInteractiveMeshes() {
    return [this.snowCapMesh, this.rockMesh, this.ringHaloMesh];
  }

  onResize() {
    const pr = Math.min(window.devicePixelRatio, 2);
    this.sparkleMaterial.uniforms.uPixelRatio.value = pr;
    this.ringDustMaterial.uniforms.uPixelRatio.value = pr;
    this.bottomDustMaterial.uniforms.uPixelRatio.value = pr;
  }

  update(
    elapsedTime,
    snowBlend = 0,
    explodeProgress = 0,
    lightBreath = 1.0,
    reducedMotion = false,
    camera = null,
    islandDissolve = 0
  ) {
    // Island + 2 rings stay visible in TREE & EXPLODE/PHOTO, then gently sink & dissolve into mist over 0.0-0.6s into SNOW
    const islandAlpha = Math.max(0.0, Math.min(1.0, 1.0 - islandDissolve));
    const isVisible = islandAlpha > 0.01;
    const sinkY = reducedMotion ? 0 : -0.62 * islandDissolve;
    this.ringsSinkY = sinkY;

    this.group.visible = isVisible;
    this.group.position.y = sinkY;
    this.ringsGroup.visible = isVisible;

    if (!isVisible) {
      return;
    }

    const fullyOpaque = islandAlpha > 0.92;
    this.rockMesh.visible = true;
    this.snowCapMesh.userData.hideInBloom = !fullyOpaque;
    this.rockMesh.userData.hideInBloom = !fullyOpaque;

    if (camera) {
      this._camLocalTemp.copy(camera.position);
      this.group.worldToLocal(this._camLocalTemp);
      this.snowCapMaterial.uniforms.uCamLocalPos.value.copy(this._camLocalTemp);
      this.rockMaterial.uniforms.uCamLocalPos.value.copy(this._camLocalTemp);
    }

    // Rotate world-space moonlight & underside fill into local island space so light sweeps across jagged rock facets as island spins
    this.group.getWorldQuaternion(this._invWorldQuat).invert();
    this._rockKeyLocal.copy(this._rockKeyWorld).applyQuaternion(this._invWorldQuat);
    this._rockFillLocal.copy(this._rockFillWorld).applyQuaternion(this._invWorldQuat);
    const ringGlow = islandStyle.ringGlow ?? 1.0;
    this.rockMaterial.uniforms.uKeyLightLocal.value.copy(this._rockKeyLocal);
    this.rockMaterial.uniforms.uFillLightLocal.value.copy(this._rockFillLocal);
    this.rockMaterial.uniforms.uLightBreath.value = lightBreath;
    this.rockMaterial.uniforms.uRingGlow.value = ringGlow * islandAlpha;
    this.rockMaterial.uniforms.uIslandAlpha.value = islandAlpha;
    this.rockMaterial.depthWrite = islandAlpha > 0.5;

    const u = this.snowCapMaterial.uniforms;
    u.uLightPos.value.y = CENTER_PEAK_Y + (snow.lightHeight ?? 0.55) * R;
    u.uLightRange.value = snow.lightRange ?? 1.46;
    u.uWarmGlow.value = snow.warmGlow ?? 1.0;
    u.uBumpHeight.value = snow.bumpHeight ?? 1.0;
    u.uShadowStrength.value = snow.shadowStrength ?? 0.85;
    u.uContrast.value = snow.contrast ?? 1.0;
    u.uSparkle.value = snow.sparkle ?? 1.0;
    u.uLightBreath.value = lightBreath;
    u.uSnowBlend.value = snowBlend;
    u.uExplode.value = explodeProgress;
    u.uTime.value = elapsedTime;
    u.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
    u.uIslandAlpha.value = islandAlpha;
    this.snowCapMaterial.depthWrite = islandAlpha > 0.5;

    this.sparkleMaterial.uniforms.uTime.value = elapsedTime;
    this.sparkleMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
    this.sparkleMaterial.uniforms.uSparkle.value = snow.sparkle ?? 1.0;
    this.sparkleMaterial.uniforms.uOpacity.value = islandAlpha;

    // Aesthetic rings, golden mist aura & multi-scale stardust fade cleanly with the island during 0.0-0.6s into SNOW
    const reducedVal = reducedMotion ? 1.0 : 0.0;
    const uIn = this.innerRingMat.uniforms;
    uIn.uTime.value = elapsedTime;
    uIn.uOpacity.value = this.innerRingBaseOpacity * islandAlpha;
    uIn.uLightBreath.value = lightBreath;
    uIn.uGlow.value = ringGlow;
    uIn.uReducedMotion.value = reducedVal;

    const uOut = this.outerRingMat.uniforms;
    uOut.uTime.value = elapsedTime;
    uOut.uOpacity.value = this.outerRingBaseOpacity * islandAlpha;
    uOut.uLightBreath.value = lightBreath;
    uOut.uGlow.value = ringGlow;
    uOut.uReducedMotion.value = reducedVal;

    const uHalo = this.ringHaloMat.uniforms;
    uHalo.uTime.value = elapsedTime;
    uHalo.uOpacity.value = 0.64 * islandAlpha;
    uHalo.uLightBreath.value = lightBreath;
    uHalo.uGlow.value = ringGlow;
    uHalo.uReducedMotion.value = reducedVal;

    this.ringDustMaterial.uniforms.uTime.value = elapsedTime;
    this.ringDustMaterial.uniforms.uOpacity.value = 0.98 * islandAlpha;
    this.ringDustMaterial.uniforms.uGlow.value = ringGlow;
    this.ringDustMaterial.uniforms.uReducedMotion.value = reducedVal;

    this.bottomDustPoints.visible = isVisible;
    this.bottomDustMaterial.uniforms.uTime.value = elapsedTime;
    this.bottomDustMaterial.uniforms.uOpacity.value = islandAlpha;
    this.bottomDustMaterial.uniforms.uReducedMotion.value = reducedVal;

    this.giftsGroup.visible = Boolean(snow.gifts) && isVisible;
    if (this.giftsGroup.visible) {
      this.giftBoxesMesh.material.opacity = islandAlpha;
      this.giftBoxesMesh.material.depthWrite = islandAlpha > 0.5;
      this.giftRibbonsMesh.material.opacity = islandAlpha;
      this.giftRibbonsMesh.material.depthWrite = islandAlpha > 0.5;
    }
  }
}
