import * as THREE from 'three';
import { SNOW_CONFIG, tree } from '../config.js';

const SPARKLE_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aWarmth;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uReducedMotion;

  varying float vTwinkle;
  varying float vWarmth;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float speed = mix(aSpeed, aSpeed * 0.22, uReducedMotion);
    float wave = 0.5 + 0.5 * sin(uTime * speed + aPhase);
    float glint = pow(wave, 5.0);
    vTwinkle = 0.24 + 0.76 * glint;
    vWarmth = aWarmth;

    float distScale = 14.0 / max(-mvPosition.z, 2.0);
    float px = clamp(aSize * distScale * (0.90 + 0.50 * glint), 1.2, 3.2);
    gl_PointSize = px * uPixelRatio;
  }
`;

const SPARKLE_FRAGMENT_SHADER = /* glsl */ `
  varying float vTwinkle;
  varying float vWarmth;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.08, dist);
    vec3 iceSparkle = vec3(0.86, 0.93, 1.0);
    vec3 warmSparkle = vec3(1.0, 0.94, 0.80);
    vec3 col = mix(iceSparkle, warmSparkle, vWarmth);

    gl_FragColor = vec4(col, soft * vTwinkle * 0.90);
  }
`;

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

// ============================================================================
// Deterministic C2-smooth 2D Perlin Gradient Noise & Ridged Crag FBM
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

/**
 * Multi-octave wind-sculpted snowdrift field in [-1, 1] creating organic snow pillows,
 * curved wind-blown dunes, and natural shallow troughs across the island surface.
 */
function snowDriftNoise(x, z) {
  const sx = x / R;
  const sz = z / R;
  // Primary pillowy dunes + medium snow ripples + fine natural wind texture
  const n1 = gradientNoise2D(sx * 1.45 + 2.7, sz * 1.45 - 1.4);
  const n2 = gradientNoise2D(sx * 2.95 - 5.1, sz * 2.95 + 3.2);
  const n3 = gradientNoise2D(sx * 5.60 + 8.3, sz * 5.60 - 6.1);
  return Math.max(-1.0, Math.min(1.0, (n1 * 0.60 + n2 * 0.28 + n3 * 0.12) * 1.65));
}

/**
 * Part A — Irregular wavy outer snow-cap radius:
 * Rmax(a) = 1.6R * (1 + 0.05 sin(3a) + 0.03 sin(7a + 1.3)) + subtle natural crinkle
 */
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

/**
 * Organic rim elevation wave so the snowbank perimeter itself rises into puffy pillows
 * and dips into soft hollows around the island edge (matches target snowbank silhouette).
 */
function getRimElevationOffset(a) {
  return (
    R *
    (0.042 * Math.sin(4.0 * a - 0.55) +
      0.028 * Math.cos(3.0 * a + 1.15) +
      0.016 * Math.sin(7.0 * a + 0.4))
  );
}

/**
 * Part A — Uneven overhanging snow drip depth around the rolled perimeter:
 * depth(a) = 0.10R + 0.08R * max(0, sin(5a + 0.7))^2 + secondary melting scallops
 */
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
 * Computes both exact top snow surface height `y` and normalized local relief `relief` in [-1, 1]
 * (for subtle ambient-occlusion tinting in valleys vs crests).
 */
function sampleTopSnow(x, z) {
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  const rMax = getSnowRmax(a);
  const t = Math.min(1.0, r / Math.max(rMax, 0.0001));

  // Base mound 0.18R * (1 - t^2)
  const dome = MOUND_HEIGHT * (1.0 - t * t);

  // Expressive wind-blown snow pillows around the clearing (t in 0.25..0.95) + natural rim swells
  const nVal = snowDriftNoise(x, z);
  const pillowRing = Math.sin(Math.PI * Math.pow(t, 0.85));
  const radialPillows =
    (0.068 * R * nVal +
      0.048 * R * Math.sin(5.0 * a + 0.65) * Math.sin(Math.PI * Math.max(0, (t - 0.28) / 0.72))) *
    pillowRing;

  // Perimeter bank undulation blending smoothly in toward t = 1 (zero at trunk center t = 0)
  const rimWave = getRimElevationOffset(a) * (t * t * (3.0 - 2.0 * t));

  const y = RIM_BASE_Y + dome + radialPillows + rimWave;
  const relief = Math.max(-1.0, Math.min(1.0, (radialPillows + rimWave * 0.65) / (0.11 * R)));
  return { y, t, relief };
}

/**
 * Part A — Exact top snow surface height at local (x, z).
 * Anchored at exact y = -3.56 at (0, 0) so the untouched tree trunk sits flush with zero gap.
 */
export function getIslandHeight(x = 0, z = 0) {
  return sampleTopSnow(x, z).y;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / Math.max(edge1 - edge0, 1e-6)));
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Sculpted Floating Snow Island (Parts A, B, C):
 * - Part A: Custom 160x40 circular snow cap with wavy Rmax(a), sculpted rolling snowdrifts & pillow
 *           banks, tangent-continuous rounded lip & uneven scalloped overhanging snow drips.
 * - Part B: Rugged craggy inverted rock underside recessed under the snow overhang, carved with
 *           ridged rock ribs, stratified ledges, crevices, and an off-center jagged rocky point.
 * - Part C: MeshBasicMaterial (vertexColors, toneMapped: false) with exact warm-to-blue snow
 *           and rock palette + directional relief shading (0.75 + 0.25 * max(dot(N, L), 0)),
 *           zero bloom, plus 1,500 twinkling surface sparkles seated on exact y.
 */
export class SnowIsland {
  constructor() {
    this.group = new THREE.Group();
    this.radius = ISLAND_RADIUS;

    // Sculptural raking moonlight direction to accentuate rolling snow pillows & craggy rock ledges
    this._lightDir = new THREE.Vector3(-0.78, 0.34, 0.52).normalize();

    this._buildSnowCap();
    this._buildRockUnderside();
    this._buildSurfaceSparkles();
  }

  /**
   * Part A + C — Snow cap (160 wedges x 40 top rings + 14 rounded overhang/drip rings + 5 tuck rings).
   */
  _buildSnowCap() {
    const radialSegs = 160;
    const topRings = 40;
    const lipSteps = 14;
    const tuckSteps = 5;

    const positions = [];
    const indices = [];
    const meta = []; // { kind: 0=top | 1=drip | 2=tuck, t: [0..1], relief: [-1..1] }
    const ringStarts = [];

    // 1. Center top pole (vertex 0)
    const centerSample = sampleTopSnow(0, 0);
    positions.push(0, centerSample.y, 0);
    meta.push({ kind: 0, t: 0.0, relief: 0.2 });

    // 2. Top snow cap: 40 concentric rings (t = 1/40 .. 1)
    const rimYPerSeg = new Float32Array(radialSegs);
    const rimReliefPerSeg = new Float32Array(radialSegs);

    for (let rIdx = 1; rIdx <= topRings; rIdx++) {
      const t = rIdx / topRings;
      ringStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const r = rMax * t;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const sample = sampleTopSnow(x, z);

        positions.push(x, sample.y, z);
        meta.push({ kind: 0, t, relief: sample.relief });

        if (rIdx === topRings) {
          rimYPerSeg[s] = sample.y;
          rimReliefPerSeg[s] = sample.relief;
        }
      }
    }

    // 3. Smooth C1-continuous rounded rolled rim + organic scalloped hanging snow drip overhang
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
        // Slightly plumper pillowy bulge where snow drips thicker
        const bulgeX = (0.044 + 0.018 * Math.max(0, Math.sin(5.0 * a + 0.7))) * R;
        const dr = (Math.sin(phi) - sinPhi0) * bulgeX;
        const dy = (Math.cos(phi) - cosPhi0) * halfD;
        // Subtle organic lip ripple so the hanging snow edge feels hand-sculpted
        const edgeMicro = gradientNoise2D(Math.cos(a) * 4.5 + 1.2, Math.sin(a) * 4.5 - 2.3) * 0.012 * R * Math.sin(frac * Math.PI);
        const r = rMax + dr + edgeMicro;

        positions.push(Math.cos(a) * r, rimYPerSeg[s] + dy, Math.sin(a) * r);
        meta.push({ kind: 1, t: frac, relief: rimReliefPerSeg[s] * (1.0 - frac) });
      }
    }

    // 4. Underside tuck-in shelf sealing smoothly behind the overhanging snow lip into the recessed rock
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
        meta.push({ kind: 2, t: u, relief: -0.6 });
      }
    }

    // Stitch top center fan (outward +Y normals)
    const firstRing = ringStarts[0];
    for (let s = 0; s < radialSegs; s++) {
      const ns = (s + 1) % radialSegs;
      indices.push(0, firstRing + ns, firstRing + s);
    }

    // Stitch all concentric rings seamlessly (no duplicate seam vertices -> smooth 360-deg normals)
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
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    // Part C — Exact vertex color ramp + directional relief shading: 0.75 + 0.25 * max(dot(N, L), 0)
    const normals = geometry.getAttribute('normal');
    const vCount = meta.length;
    const colors = new Float32Array(vCount * 3);

    const c0 = new THREE.Color(0xfff0d0); // t = 0.00 (warm gold at trunk base)
    const c1 = new THREE.Color(0xe8e4e4); // t = 0.35
    const c2 = new THREE.Color(0xc3d4ee); // t = 0.65
    const c3 = new THREE.Color(0x8fa9d4); // t = 1.00
    const cDrip = new THREE.Color(0x6c86b4); // overhanging snow drip skirt
    const cRockTop = new THREE.Color(0x2c4268); // deep shadow inside overhang recess
    const tmp = new THREE.Color();
    const L = this._lightDir;

    for (let i = 0; i < vCount; i++) {
      const m = meta[i];
      if (m.kind === 0) {
        const t = m.t;
        if (t <= 0.35) {
          tmp.copy(c0).lerp(c1, smoothstep(0.05, 0.35, t));
        } else if (t <= 0.65) {
          tmp.copy(c1).lerp(c2, (t - 0.35) / 0.30);
        } else {
          tmp.copy(c2).lerp(c3, (t - 0.65) / 0.35);
        }
        // Subtle snow-valley ambient tint: recessed troughs lean slightly toward #8fa9d4/#6c86b4
        // so rolling snowdrifts read with realistic three-dimensional depth
        if (m.relief < 0 && t > 0.22) {
          const valleyDepth = Math.min(1.0, -m.relief) * smoothstep(0.22, 0.65, t);
          tmp.lerp(cDrip, valleyDepth * 0.26);
        }
      } else if (m.kind === 1) {
        const dripMix = smoothstep(0.0, 0.50, m.t);
        tmp.copy(c3).lerp(cDrip, dripMix);
      } else {
        tmp.copy(cDrip).lerp(cRockTop, m.t * 0.80);
      }

      const nx = normals.getX(i);
      const ny = normals.getY(i);
      const nz = normals.getZ(i);
      const ndl = Math.max(0.0, nx * L.x + ny * L.y + nz * L.z);
      const shade = 0.75 + 0.25 * ndl;

      const i3 = i * 3;
      colors[i3] = tmp.r * shade;
      colors[i3 + 1] = tmp.g * shade;
      colors[i3 + 2] = tmp.b * shade;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.snowCapMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });

    this.snowCapMesh = new THREE.Mesh(geometry, this.snowCapMaterial);
    this.snowCapMesh.renderOrder = 1;
    this.snowCapMesh.userData.hideInBloom = false;
    this.group.add(this.snowCapMesh);
  }

  /**
   * Part B + C — Rugged craggy inverted rock underside:
   * - Recessed inward inside the overhanging snow lip so the wavy snow cap juts clearly outward
   * - Multi-scale ridged crags, vertical buttress ribs, stepped cliff strata, and recessed crevices
   * - Tapers asymmetrically down 0.6R below the snow overhang to an off-center rocky peak
   * - Non-indexed semi-crisp rock facets colored #2c4268 (ridges/top) -> #0d1830 (crevices/bottom)
   *   multiplied by (0.75 + 0.25 * max(dot(N, L), 0))
   */
  _buildRockUnderside() {
    const rockSegs = 96;
    const rockRings = 30;

    const positions = [];
    const indices = [];
    const meta = []; // { v, ridgeMask }
    const ringStarts = [];

    const yBottom = RIM_BASE_Y - 0.14 * R - ROCK_DEPTH * 1.12;
    const tipX = 0.26 * R;
    const tipZ = -0.14 * R;

    for (let rIdx = 0; rIdx < rockRings; rIdx++) {
      const v = rIdx / rockRings; // 0 = tucked top behind snow drip, 1 = bottom rocky peak
      // Rugged cliff profile: bold rocky shoulder + stepped strata + tapered off-center keel
      const baseTaper = Math.pow(1.0 - v, 0.50);
      const strataStep = Math.sin(v * Math.PI * 5.0) * 0.032 * Math.sin(v * Math.PI);
      const centerShift = v * v * (3.0 - 2.0 * v);
      const cx = tipX * centerShift;
      const cz = tipZ * centerShift;
      const cragEnv = Math.pow(Math.sin(v * Math.PI), 0.72);

      ringStarts.push(positions.length / 3);
      for (let s = 0; s < rockSegs; s++) {
        const a = (s / rockSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const dripD = getDripDepth(a);
        const rimY = RIM_BASE_Y + getRimElevationOffset(a);

        // Recessed clearly inward under the overhanging snow lip so snow juts out above the cliffs
        const rTop = rMax * 0.90;
        const yTop = rimY - dripD * 0.48;

        const ca = Math.cos(a);
        const sa = Math.sin(a);

        // 1. Broad rocky buttress ribs & deep recessed clefts (7 uneven vertical stone columns)
        const buttress =
          0.55 * Math.sin(7.0 * a + 0.4 + v * 1.4) +
          0.45 * Math.cos(11.0 * a - 1.1 - v * 1.9);

        // 2. Sharp ridged rock fracture noise (1 - |noise|)^1.7 creates crisp stone spines & crevices
        const n1 = gradientNoise2D(ca * 3.1 + v * 2.4 + 7.2, sa * 3.1 - v * 2.1 + 2.1);
        const n2 = gradientNoise2D(ca * 6.8 - v * 4.5 - 1.4, sa * 6.8 + v * 3.9 + 6.5);
        const n3 = gradientNoise2D(ca * 12.5 + v * 7.2 + 12.1, sa * 12.5 - v * 6.4 - 4.3);
        const sharpRidge1 = Math.pow(1.0 - Math.abs(n1), 1.75);
        const sharpRidge2 = Math.pow(1.0 - Math.abs(n2), 1.65);

        // Secondary protruding sub-crag rock spurs hanging on the underside flanks
        const spurMask = Math.max(0.0, Math.sin(3.0 * a - 0.8)) * Math.sin(v * Math.PI);
        const spurDrop = spurMask * 0.14 * R * sharpRidge1;

        const radialCrag =
          ((sharpRidge1 - 0.42) * 0.44 +
            (sharpRidge2 - 0.45) * 0.22 +
            buttress * 0.13 +
            n3 * 0.08) *
          R *
          cragEnv;
        const verticalCrag = ((sharpRidge1 - 0.45) * 0.14 + n2 * 0.08 + n3 * 0.035) * R * cragEnv;

        const r = Math.max(0.03 * R, rTop * (baseTaper + strataStep) + radialCrag);
        const x = cx + ca * r;
        const z = cz + sa * r;
        const y = yTop + (yBottom - yTop) * Math.pow(v, 0.84) - spurDrop + verticalCrag;

        // Ridge exposure mask [0 = deep crevice, 1 = protruding sharp rock ridge]
        const ridgeMask = Math.max(
          0.0,
          Math.min(1.0, 0.5 + (sharpRidge1 - 0.45) * 0.9 + buttress * 0.28 + n2 * 0.25)
        );

        positions.push(x, y, z);
        meta.push({ v, ridgeMask });
      }
    }

    // Bottom off-center rocky tip pole
    const bottomPoleIdx = positions.length / 3;
    positions.push(tipX, yBottom, tipZ);
    meta.push({ v: 1.0, ridgeMask: 0.25 });

    // Stitch rock rings (outward & downward normals)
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

    // Stitch bottom off-center tip fan
    const lastRing = ringStarts[ringStarts.length - 1];
    for (let s = 0; s < rockSegs; s++) {
      const ns = (s + 1) % rockSegs;
      indices.push(bottomPoleIdx, lastRing + s, lastRing + ns);
    }

    // Build smooth normals first, then convert to semi-faceted rock planes (blend 55% flat face normal
    // + 45% smooth normal) so rocky facets read genuinely chiseled & rugged instead of rubbery smooth!
    const indexedGeo = new THREE.BufferGeometry();
    indexedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    indexedGeo.setIndex(indices);
    indexedGeo.computeVertexNormals();
    const smoothNormAttr = indexedGeo.getAttribute('normal');

    const triCount = indices.length / 3;
    const outPos = new Float32Array(triCount * 9);
    const outNorm = new Float32Array(triCount * 9);
    const outCol = new Float32Array(triCount * 9);

    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const pC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const faceN = new THREE.Vector3();
    const vN = new THREE.Vector3();

    const cTop = new THREE.Color(0x2c4268);
    const cBot = new THREE.Color(0x0d1830);
    const tmp = new THREE.Color();
    const L = this._lightDir;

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
        const outBase = (t * 3 + k) * 3;

        outPos[outBase] = p.x;
        outPos[outBase + 1] = p.y;
        outPos[outBase + 2] = p.z;

        // Semi-chiseled rock normal: 58% flat cliff facet + 42% smooth normal
        vN.set(
          smoothNormAttr.getX(idx) * 0.42 + faceN.x * 0.58,
          smoothNormAttr.getY(idx) * 0.42 + faceN.y * 0.58,
          smoothNormAttr.getZ(idx) * 0.42 + faceN.z * 0.58
        ).normalize();

        outNorm[outBase] = vN.x;
        outNorm[outBase + 1] = vN.y;
        outNorm[outBase + 2] = vN.z;

        // Rock color: #2c4268 (top/protruding ridges) -> #0d1830 (crevices/bottom tip)
        // Crevices pull toward #0d1830 while exposed ridges retain crisp #2c4268
        const m = meta[idx];
        const depthT = Math.pow(m.v, 0.92);
        const creviceDarken = (1.0 - m.ridgeMask) * 0.36;
        const rockMix = Math.min(1.0, depthT * 0.85 + creviceDarken);
        tmp.copy(cTop).lerp(cBot, rockMix);

        const ndl = Math.max(0.0, vN.x * L.x + vN.y * L.y + vN.z * L.z);
        const shade = 0.75 + 0.25 * ndl;

        outCol[outBase] = tmp.r * shade;
        outCol[outBase + 1] = tmp.g * shade;
        outCol[outBase + 2] = tmp.b * shade;
      }
    }

    indexedGeo.dispose();

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(outCol, 3));

    this.rockMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
    });

    this.rockMesh = new THREE.Mesh(geometry, this.rockMaterial);
    this.rockMesh.renderOrder = 1;
    this.rockMesh.userData.hideInBloom = false;
    this.group.add(this.rockMesh);
  }

  /**
   * Part C — 1,500 small twinkling snow sparkles seated strictly on exact y = getIslandHeight(x, z).
   */
  _buildSurfaceSparkles() {
    const count = 1500;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const warmths = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const t = 0.04 + 0.92 * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2.0;
      const r = getSnowRmax(a) * t;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = getIslandHeight(x, z) + 0.015;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.25 + Math.random() * 1.30;
      phases[i] = Math.random() * Math.PI * 2.0;
      speeds[i] = 0.50 + Math.random() * 1.05;
      warmths[i] = Math.max(0.0, 1.0 - t / 0.45);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aWarmth', new THREE.BufferAttribute(warmths, 1));

    this.sparkleMaterial = new THREE.ShaderMaterial({
      vertexShader: SPARKLE_VERTEX_SHADER,
      fragmentShader: SPARKLE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uReducedMotion: { value: 0 },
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

  onResize() {
    const pr = Math.min(window.devicePixelRatio, 2);
    this.sparkleMaterial.uniforms.uPixelRatio.value = pr;
  }

  update(elapsedTime, snowBlend = 0, _explodeProgress = 0, _lightBreath = 1.0, reducedMotion = false) {
    // Keep solid & opaque in TREE/EXPLODE/PHOTO; hide rock underside cleanly when wide SNOW plain takes over
    const inSnowScene = snowBlend > 0.35;
    this.rockMesh.visible = !inSnowScene;
    this.snowCapMesh.userData.hideInBloom = inSnowScene;
    this.rockMesh.userData.hideInBloom = inSnowScene;

    this.sparkleMaterial.uniforms.uTime.value = elapsedTime;
    this.sparkleMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
  }
}
