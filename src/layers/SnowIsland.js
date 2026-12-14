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

    gl_FragColor = vec4(col, soft * vTwinkle * 0.88);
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
// Deterministic C2-smooth 2D Perlin Gradient Noise (quintic fade, zero facets)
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
 * Smooth organic snowdrift noise in [-1, 1] scaled cleanly to R.
 * Uses multi-lobe pillow dunes so gentle rolling hills catch clear directional relief.
 */
function snowNoise(x, z) {
  const sx = x / R;
  const sz = z / R;
  const n1 = gradientNoise2D(sx * 1.65 + 3.1, sz * 1.65 - 1.7);
  const n2 = gradientNoise2D(sx * 3.10 - 5.4, sz * 3.10 + 2.8);
  return Math.max(-1.0, Math.min(1.0, (n1 * 0.72 + n2 * 0.28) * 1.55));
}

/**
 * Part A — Irregular wavy outer snow-cap radius:
 * Rmax(a) = 1.6R * (1 + 0.05 sin(3a) + 0.03 sin(7a + 1.3))
 */
export function getSnowRmax(a) {
  return 1.6 * R * (1.0 + 0.05 * Math.sin(3.0 * a) + 0.03 * Math.sin(7.0 * a + 1.3));
}

/**
 * Part A — Uneven overhanging snow drip depth around the rolled perimeter:
 * depth(a) = 0.10R + 0.08R * max(0, sin(5a + 0.7))^2
 */
function getDripDepth(a) {
  const lobe = Math.max(0.0, Math.sin(5.0 * a + 0.7));
  return 0.10 * R + 0.08 * R * lobe * lobe;
}

/**
 * Part A — Exact top snow surface height at local (x, z):
 * y = RIM_BASE_Y + 0.18R * (1 - t^2) + noise(x, z) * 0.035R * sin(PI * t)
 */
export function getIslandHeight(x = 0, z = 0) {
  const r = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  const rMax = getSnowRmax(a);
  const t = Math.min(1.0, r / Math.max(rMax, 0.0001));
  const dome = MOUND_HEIGHT * (1.0 - t * t);
  const drift = snowNoise(x, z) * (0.035 * R) * Math.sin(Math.PI * t);
  return RIM_BASE_Y + dome + drift;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0.0, Math.min(1.0, (x - edge0) / Math.max(edge1 - edge0, 1e-6)));
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Sculpted Floating Snow Island (Parts A, B, C):
 * - Part A: Custom 160x40 circular snow cap with wavy Rmax(a), smooth mound + noise drifts,
 *           tangent-continuous rounded rim & uneven hanging snow drip skirt.
 * - Part B: Recessed craggy inverted rock underside tapering down 0.6R to an off-center point.
 * - Part C: MeshBasicMaterial (vertexColors, toneMapped: false) with exact warm-to-blue snow
 *           and deep rock color ramp + directional shading (0.75 + 0.25 * max(dot(N, L), 0)),
 *           zero bloom, plus 1,500 twinkling surface sparkles seated on exact y.
 */
export class SnowIsland {
  constructor() {
    this.group = new THREE.Group();
    this.radius = ISLAND_RADIUS;

    // Low raking moonlight direction so 0.75 + 0.25 * max(dot(N, L), 0) carves unmistakable
    // snowdrifts on the cap and dramatic craggy facets across the recessed rock underside
    this._lightDir = new THREE.Vector3(-0.82, 0.26, 0.51).normalize();

    this._buildSnowCap();
    this._buildRockUnderside();
    this._buildSurfaceSparkles();
  }

  /**
   * Part A + C — Snow cap (160 wedges x 40 top rings + 12 rounded overhang/drip rings + 5 tuck rings).
   */
  _buildSnowCap() {
    const radialSegs = 160;
    const topRings = 40;
    const lipSteps = 12;
    const tuckSteps = 5;

    const positions = [];
    const indices = [];
    const meta = []; // { kind: 0=top | 1=drip | 2=tuck, t: [0..1] }
    const ringStarts = [];

    // 1. Center top pole (vertex 0)
    positions.push(0, getIslandHeight(0, 0), 0);
    meta.push({ kind: 0, t: 0.0 });

    // 2. Top snow cap: 40 concentric rings (t = 1/40 .. 1)
    for (let rIdx = 1; rIdx <= topRings; rIdx++) {
      const t = rIdx / topRings;
      ringStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const r = rMax * t;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        positions.push(x, getIslandHeight(x, z), z);
        meta.push({ kind: 0, t });
      }
    }

    // 3. Smooth C1-continuous rounded rolled rim + uneven snow drip overhang
    // Matches the top dome's rim slope dy/dr = -2 * 0.18R / (1.6R) = -0.225 (phi0 = 0.22 rad)
    const phi0 = 0.22;
    const sinPhi0 = Math.sin(phi0);
    const cosPhi0 = Math.cos(phi0);
    const bulgeX = 0.044 * R;

    for (let k = 1; k <= lipSteps; k++) {
      const frac = k / lipSteps;
      const phi = phi0 + frac * (Math.PI - phi0);
      const dr = (Math.sin(phi) - sinPhi0) * bulgeX;

      ringStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const a = (s / radialSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const dripD = getDripDepth(a);
        const halfD = dripD / (1.0 + cosPhi0);
        const dy = (Math.cos(phi) - cosPhi0) * halfD;
        const r = rMax + dr;

        positions.push(Math.cos(a) * r, RIM_BASE_Y + dy, Math.sin(a) * r);
        meta.push({ kind: 1, t: frac });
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
        const lipBotR = rMax - sinPhi0 * bulgeX;
        const r = lipBotR * (1.0 - 0.24 * u);
        const y = RIM_BASE_Y - dripD + Math.sin(u * Math.PI * 0.5) * (0.045 * R);

        positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
        meta.push({ kind: 2, t: u });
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
      } else if (m.kind === 1) {
        const dripMix = smoothstep(0.0, 0.52, m.t);
        tmp.copy(c3).lerp(cDrip, dripMix);
      } else {
        tmp.copy(cDrip).lerp(cRockTop, m.t * 0.78);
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
    // Non-blooming: kept false in TREE so PostProcessing renders it as a black depth occluder
    // for any blooming rings behind the island (zero bloom on snow itself).
    this.snowCapMesh.userData.hideInBloom = false;
    this.group.add(this.snowCapMesh);
  }

  /**
   * Part B + C — Sculpted craggy inverted rock underside:
   * - Recessed inward inside the overhanging snow lip (rTop = 0.85 * Rmax)
   * - Extends down 0.6R to an off-center rocky tip with multi-octave craggy noise relief
   * - Vertex colored from #2c4268 (top) to #0d1830 (bottom) * (0.75 + 0.25 * max(dot(N, L), 0))
   */
  _buildRockUnderside() {
    const rockSegs = 96;
    const rockRings = 28;

    const positions = [];
    const indices = [];
    const depths = []; // normalized depth v in [0..1]
    const ringStarts = [];

    // Rock body extends a full 0.6R below the overhanging snow lip so its craggy inverted silhouette
    // & off-center pointed bottom read unmistakably beneath the wavy snow overhang
    const yBottom = RIM_BASE_Y - 0.15 * R - ROCK_DEPTH;
    const tipX = 0.24 * R;
    const tipZ = -0.12 * R;

    for (let rIdx = 0; rIdx < rockRings; rIdx++) {
      const v = rIdx / rockRings; // 0 = tucked top behind snow drip, 1 = bottom tip
      // Steeper sculpted cliff walls in upper half, then converging organically to the off-center rocky tip
      const taper = Math.pow(1.0 - v, 0.46) * (1.0 - 0.12 * v * v);
      const centerShift = v * v * (3.0 - 2.0 * v);
      const cx = tipX * centerShift;
      const cz = tipZ * centerShift;
      const cragEnv = Math.sin(v * Math.PI);

      ringStarts.push(positions.length / 3);
      for (let s = 0; s < rockSegs; s++) {
        const a = (s / rockSegs) * Math.PI * 2.0;
        const rMax = getSnowRmax(a);
        const dripD = getDripDepth(a);

        // Recessed clearly inward under the overhanging snow lip so the snow cap juts out
        const rTop = rMax * 0.90;
        const yTop = RIM_BASE_Y - dripD * 0.55;

        // Multi-octave craggy rock ridges, faceted cliffs & secondary ledges
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const nA = gradientNoise2D(ca * 2.8 + v * 2.0 + 7.2, sa * 2.8 - v * 1.7 + 2.1);
        const nB = gradientNoise2D(ca * 6.0 - v * 4.0 - 1.4, sa * 6.0 + v * 3.4 + 6.5);
        const nC = gradientNoise2D(ca * 10.2 + v * 5.6 + 12.1, sa * 10.2 - v * 4.8 - 4.3);
        const ridge = 1.0 - Math.abs(nA);

        const radialCrag = ((ridge - 0.44) * 0.34 + nB * 0.15 + nC * 0.06) * R * cragEnv;
        const verticalCrag = (nA * 0.09 + nB * 0.045) * R * cragEnv;

        const r = Math.max(0.03 * R, rTop * taper + radialCrag);
        const x = cx + ca * r;
        const z = cz + sa * r;
        const y = yTop + (yBottom - yTop) * Math.pow(v, 0.82) + verticalCrag;

        positions.push(x, y, z);
        depths.push(v);
      }
    }

    // Bottom off-center rocky tip pole
    const bottomPoleIdx = positions.length / 3;
    positions.push(tipX, yBottom, tipZ);
    depths.push(1.0);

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

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    // Part C — Rock vertex colors (#2c4268 top -> #0d1830 bottom) * (0.75 + 0.25 * max(dot(N, L), 0))
    const normals = geometry.getAttribute('normal');
    const vCount = depths.length;
    const colors = new Float32Array(vCount * 3);

    const cTop = new THREE.Color(0x2c4268);
    const cBot = new THREE.Color(0x0d1830);
    const tmp = new THREE.Color();
    const L = this._lightDir;

    for (let i = 0; i < vCount; i++) {
      const v = depths[i];
      tmp.copy(cTop).lerp(cBot, Math.pow(v, 0.85));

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
