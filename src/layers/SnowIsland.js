import * as THREE from 'three';
import { BLOOM_LAYER, COLORS, SNOW_CONFIG, snow, tree } from '../config.js';

const ISLAND_VERTEX_SHADER = /* glsl */ `
  attribute float aTopMask;
  attribute float aRadialNorm;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vTopMask;
  varying float vRadialNorm;

  void main() {
    vLocalPos = position;
    vTopMask = aTopMask;
    vRadialNorm = aRadialNorm;

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ISLAND_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uWarmCenterColor;
  uniform vec3 uCoolEdgeColor;
  uniform vec3 uUndersideColor;
  uniform vec3 uSnowLitColor;
  uniform float uSnowBlend;
  uniform float uExplode;
  uniform float uLightBreath;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vTopMask;
  varying float vRadialNorm;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec2 p = vLocalPos.xz;
    float dist = length(p);

    // Subtle cool moonlit relief across the top snow dome & asymmetric drifts
    vec3 moonDir = normalize(vec3(-0.68, 0.54, 0.49));
    float ndl = clamp(dot(N, moonDir), 0.0, 1.0);
    float domeShade = smoothstep(0.18, 0.86, ndl);

    // Top snow cap: cool edge (#1A2B45) transitioning smoothly up into soft moonlit snow
    vec3 coolBase = uCoolEdgeColor * 0.92;
    vec3 litCrest = mix(uCoolEdgeColor, uSnowLitColor * 0.42, 0.72);
    vec3 topSnow = mix(coolBase, litCrest, domeShade * (1.0 - vRadialNorm * 0.45));

    // Warm golden candlelight pool (#FFBE76) at trunk center fading gracefully to cool rim (#1A2B45)
    // Modulated by the synchronized breathing factor (uLightBreath) strictly in TREE
    float treeActive = (1.0 - uExplode * 0.85) * (1.0 - uSnowBlend * 0.55);
    float innerWarm = exp(-(dist * dist) / 2.35);
    float midWarm = exp(-(dist * dist) / 7.2);
    float warmFactor = clamp((innerWarm * 0.92 + midWarm * 0.36) * uLightBreath * treeActive, 0.0, 1.0);

    vec3 warmTone = uWarmCenterColor * (0.44 * uLightBreath);
    topSnow = mix(topSnow, warmTone, warmFactor * 0.82);
    topSnow += uWarmCenterColor * innerWarm * 0.095 * uLightBreath * treeActive;

    // Gentle darkening near the outer cool snow rim (#1A2B45) so edges read cold and crisp (zero white blowout)
    float outerCoolMix = smoothstep(0.55, 0.98, vRadialNorm);
    topSnow = mix(topSnow, uCoolEdgeColor * 0.82, outerCoolMix * 0.68);

    // Deep sculpted underside (#1E3554) with subtle upward/downward curvature shading so the thick rounded rim has real volume
    float underShade = 0.55 + 0.45 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    float rimWrap = smoothstep(-0.35, 0.45, N.y);
    vec3 undersideCol = uUndersideColor * (0.58 + 0.42 * underShade);
    undersideCol = mix(undersideCol * 0.72, undersideCol * 1.05, rimWrap);

    // Blend seamlessly from thick dark underside (#1E3554) around the rounded snow lip onto the top snow cap
    vec3 finalCol = mix(undersideCol, topSnow, smoothstep(0.08, 0.88, vTopMask));
    // Never let snow blow out to harsh white or exceed the topper star
    finalCol = min(finalCol, vec3(0.46));

    // Solid opaque floating island in TREE/EXPLODE; smoothly feathers outer lip & hides underside in SNOW
    float snowPlaneAlpha = smoothstep(0.35, 0.85, vTopMask) * (1.0 - smoothstep(0.28, 0.85, vRadialNorm));
    float alpha = mix(1.0, snowPlaneAlpha * 0.90, uSnowBlend);

    if (alpha < 0.006) discard;
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

const MICRO_SNOW_VERTEX = /* glsl */ `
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

    // 2,000 ultra-fine snow grains twinkling randomly & out of phase
    float speed = mix(aSpeed, aSpeed * 0.25, uReducedMotion);
    float wave = 0.5 + 0.5 * sin(uTime * speed + aPhase);
    float glint = pow(wave, 5.5);
    vTwinkle = 0.22 + 0.78 * glint;
    vWarmth = aWarmth;

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    float px = clamp(aSize * distScale * (0.85 + 0.45 * glint), 1.0, 2.8);
    gl_PointSize = px * uPixelRatio;
  }
`;

const MICRO_SNOW_FRAGMENT = /* glsl */ `
  varying float vTwinkle;
  varying float vWarmth;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.08, dist);
    vec3 coolIce = vec3(0.68, 0.80, 0.94);
    vec3 warmCream = vec3(0.96, 0.83, 0.64);
    vec3 col = mix(coolIce, warmCream, vWarmth);

    gl_FragColor = vec4(col * 0.88, soft * vTwinkle * 0.82);
  }
`;

const RING_DUST_VERTEX = /* glsl */ `
  attribute float aRadius;
  attribute float aBaseAngle;
  attribute float aSpeed;
  attribute float aYBase;
  attribute float aSize;
  attribute float aPhase;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;
  uniform float uReducedMotion;

  varying float vAlpha;

  void main() {
    float driftRate = mix(aSpeed, 0.0, uReducedMotion);
    float ang = aBaseAngle + uTime * driftRate;
    float bob = sin(uTime * 1.15 + aPhase) * 0.04 * (1.0 - uReducedMotion);

    vec3 pos = vec3(cos(ang) * aRadius, aYBase + bob, sin(ang) * aRadius);
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.55 + 0.45 * sin(uTime * 1.9 + aPhase * 3.0);
    vAlpha = uOpacity * twinkle;

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    gl_PointSize = clamp(aSize * distScale, 1.8, 4.4) * uPixelRatio;
  }
`;

const RING_DUST_FRAGMENT = /* glsl */ `
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.005) discard;
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = smoothstep(0.5, 0.04, dist);
    gl_FragColor = vec4(vec3(0.97, 0.89, 0.71), soft * soft * vAlpha);
  }
`;

const BOTTOM_DUST_VERTEX = /* glsl */ `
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

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    gl_PointSize = clamp(aSize * distScale, 1.2, 3.2) * uPixelRatio;
  }
`;

const BOTTOM_DUST_FRAGMENT = /* glsl */ `
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.004) discard;
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = smoothstep(0.5, 0.06, dist);
    gl_FragColor = vec4(vec3(0.545, 0.722, 0.839), soft * soft * vAlpha);
  }
`;

/**
 * Island nominal radius (~26-30% wider than foliage base `tree.baseRadius`).
 */
export const ISLAND_RADIUS = tree.baseRadius * 1.26; // ~4.08

function getAsymmetricRimRadius(ang) {
  return (
    ISLAND_RADIUS *
    (1.0 +
      0.042 * Math.sin(ang * 2.0 + 0.55) +
      0.028 * Math.cos(ang * 3.0 - 0.85) +
      0.014 * Math.sin(ang * 5.0 + 1.1))
  );
}

/**
 * Gentle spherical dome top surface height (highest right at the trunk base (0, 0) = -3.56,
 * tapering smoothly thinner toward the rounded rim, with subtle asymmetric drifts).
 */
function rawTopDomeHeight(x, z) {
  const r = Math.hypot(x, z);
  const ang = Math.atan2(z, x);
  const rimR = getAsymmetricRimRadius(ang);
  const u = Math.min(1.0, r / Math.max(rimR, 0.001));

  // Gentle convex spherical cap: peaks cleanly at center (u=0 -> +0.44), slopes gently to rim (u=1 -> 0.0)
  const capDome = 0.44 * Math.sqrt(Math.max(0.0, 1.0 - u * u * 0.92));

  // Asymmetric organic snowdrifts fading cleanly to 0 right at the center and rim
  const midMask = Math.sin(u * Math.PI);
  const driftA = 0.16 * Math.exp(-(((x - 1.65) * (x - 1.65)) / 1.8 + ((z - 0.75) * (z - 0.75)) / 1.6));
  const driftB = 0.14 * Math.exp(-(((x + 1.75) * (x + 1.75)) / 2.0 + ((z + 1.15) * (z + 1.15)) / 1.7));
  const driftC = 0.11 * Math.exp(-(((x + 0.45) * (x + 0.45)) / 1.6 + ((z - 1.95) * (z - 1.95)) / 1.5));
  const dip = -0.08 * Math.exp(-(((x + 1.35) * (x + 1.35)) / 1.3 + ((z - 1.2) * (z - 1.2)) / 1.2));

  return capDome + (driftA + driftB + driftC + dip) * midMask;
}

const TOP_CENTER_BIAS = rawTopDomeHeight(0, 0) - 0.34;

/**
 * Exact world-space local height of the top snow surface at (x, z).
 * Anchored at exact y = -3.56 at (0, 0) so the untouched ChristmasTree's trunk embeds with zero gap.
 */
export function getIslandHeight(x = 0, z = 0) {
  const r2 = x * x + z * z;
  return SNOW_CONFIG.groundY + rawTopDomeHeight(x, z) - TOP_CENTER_BIAS * Math.exp(-r2 / 3.2);
}

function getIslandRimY(ang) {
  const rimR = getAsymmetricRimRadius(ang);
  return getIslandHeight(Math.cos(ang) * rimR, Math.sin(ang) * rimR);
}

/**
 * Floating Music-Box Snow Island (Layer 1 — Solid 3D Snow Dome + Thick Rounded Rim + Dark #1E3554 Underside
 * + 2,000 Micro-Sparkling Snow Particles + 5 Snow-Embedded Gifts).
 */
export class SnowIsland {
  constructor() {
    this.group = new THREE.Group();
    this.radius = ISLAND_RADIUS;

    this._buildSolidSnowDome();
    this._buildMicroSnowSparkles();
    this._buildMusicBoxRings();
    this._buildBottomDust();
    this._buildBaseWarmLight();
    this._buildIslandGifts();
  }

  /**
   * Builds a watertight closed 3D volumetric snow island:
   * - Top spherical cap (highest at trunk base, subtle asymmetric snowdrifts)
   * - Thick rounded overhanging snow lip (zero flat cut edges)
   * - Gently tapering sculpted dark underside (#1E3554)
   */
  _buildSolidSnowDome() {
    const radialSegs = 96;
    const topRings = 22;
    const rimArcSteps = 8;
    const bottomRings = 14;
    const rimHalfThick = 0.22; // Total thick rounded edge ~0.44 units

    const positions = [];
    const topMasks = [];
    const radialNorms = [];
    const indices = [];

    const ringVertexStarts = [];

    // 1. Center top pole vertex (index 0)
    positions.push(0, getIslandHeight(0, 0), 0);
    topMasks.push(1.0);
    radialNorms.push(0.0);

    // 2. Top snow cap rings (u from 0 -> 1)
    for (let rIdx = 1; rIdx <= topRings; rIdx++) {
      const u = rIdx / topRings;
      ringVertexStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const ang = (s / radialSegs) * Math.PI * 2.0;
        const rimR = getAsymmetricRimRadius(ang);
        const r = rimR * u;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        positions.push(x, getIslandHeight(x, z), z);
        topMasks.push(1.0);
        radialNorms.push(u);
      }
    }

    // 3. Thick rounded snow lip rolling continuously from top rim to underside (theta in (0..PI))
    for (let k = 1; k <= rimArcSteps; k++) {
      const frac = k / rimArcSteps; // 0 = top edge, 0.5 = outermost bulge, 1.0 = bottom lip start
      const theta = frac * Math.PI;
      const outBulge = Math.sin(theta) * rimHalfThick * 0.92;
      const yDrop = (1.0 - Math.cos(theta)) * rimHalfThick; // drops smoothly from 0 to 2*rimHalfThick
      const mask = Math.max(0.0, 1.0 - frac * 1.15);

      ringVertexStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const ang = (s / radialSegs) * Math.PI * 2.0;
        const rimR = getAsymmetricRimRadius(ang);
        const rimY = getIslandRimY(ang);
        const r = rimR + outBulge;
        positions.push(Math.cos(ang) * r, rimY - yDrop, Math.sin(ang) * r);
        topMasks.push(mask);
        radialNorms.push(1.0);
      }
    }

    // 4. Sculpted dark underside (#1E3554) curving smoothly down & inward toward floating base center
    const bottomCenterY = SNOW_CONFIG.groundY - 0.86;
    for (let bIdx = 1; bIdx < bottomRings; bIdx++) {
      const t = bIdx / bottomRings; // 0 = outer underside lip, 1 = center bottom
      const rFrac = 1.0 - t;
      ringVertexStarts.push(positions.length / 3);
      for (let s = 0; s < radialSegs; s++) {
        const ang = (s / radialSegs) * Math.PI * 2.0;
        const rimR = getAsymmetricRimRadius(ang);
        const rimBottomY = getIslandRimY(ang) - rimHalfThick * 2.0;
        const r = rimR * rFrac;
        // Smooth rounded floating bowl curvature + subtle organic under-hull carving
        const bowlCurve = Math.sin(t * Math.PI * 0.5);
        const underNoise =
          (0.045 * Math.sin(ang * 3.0 + t * 2.5) + 0.03 * Math.cos(ang * 5.0 - t * 3.0)) *
          Math.sin(t * Math.PI);
        const y = rimBottomY + (bottomCenterY - rimBottomY) * bowlCurve + underNoise;
        positions.push(Math.cos(ang) * r, y, Math.sin(ang) * r);
        topMasks.push(0.0);
        radialNorms.push(rFrac);
      }
    }

    // 5. Center bottom pole vertex
    const bottomPoleIdx = positions.length / 3;
    positions.push(0, bottomCenterY, 0);
    topMasks.push(0.0);
    radialNorms.push(0.0);

    // Stitch top center fan
    const firstRing = ringVertexStarts[0];
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs;
      indices.push(0, firstRing + next, firstRing + s);
    }

    // Stitch all concentric rings continuously across top -> rounded lip -> underside
    for (let i = 0; i < ringVertexStarts.length - 1; i++) {
      const curr = ringVertexStarts[i];
      const nxt = ringVertexStarts[i + 1];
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

    // Stitch bottom pole fan (outward-facing downward normals)
    const lastRing = ringVertexStarts[ringVertexStarts.length - 1];
    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs;
      indices.push(bottomPoleIdx, lastRing + s, lastRing + next);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aTopMask', new THREE.Float32BufferAttribute(topMasks, 1));
    geometry.setAttribute('aRadialNorm', new THREE.Float32BufferAttribute(radialNorms, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    this.islandMaterial = new THREE.ShaderMaterial({
      vertexShader: ISLAND_VERTEX_SHADER,
      fragmentShader: ISLAND_FRAGMENT_SHADER,
      uniforms: {
        uWarmCenterColor: { value: new THREE.Color(0xffbe76) },
        uCoolEdgeColor: { value: new THREE.Color(0x1a2b45) },
        uUndersideColor: { value: new THREE.Color(0x1e3554) },
        uSnowLitColor: { value: new THREE.Color(COLORS.snowLit) },
        uSnowBlend: { value: 0 },
        uExplode: { value: 0 },
        uLightBreath: { value: 1.0 },
      },
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
    });

    this.islandMesh = new THREE.Mesh(geometry, this.islandMaterial);
    this.islandMesh.renderOrder = 1;
    // In TREE, keep hideInBloom=false so PostProcessing uses darkMaterial to occlude the back half of the music-box rings
    // without blooming the snow itself; hide in bloom pass only when feathered translucent in SNOW
    this.islandMesh.userData.hideInBloom = false;
    this.group.add(this.islandMesh);
  }

  /**
   * ~2,000 ultra-fine snow grains scattered on the spherical cap, twinkling randomly out of phase.
   */
  _buildMicroSnowSparkles() {
    const count = 2000;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const warmths = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const u = Math.pow(Math.random(), 0.62);
      const ang = Math.random() * Math.PI * 2.0;
      const r = 0.25 + u * (getAsymmetricRimRadius(ang) * 0.96 - 0.25);
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getIslandHeight(x, z) + 0.018 + Math.random() * 0.014;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.05 + Math.random() * 1.15;
      phases[i] = Math.random() * Math.PI * 2.0;
      speeds[i] = 0.45 + Math.random() * 0.95;
      warmths[i] = Math.exp(-(r * r) / 5.2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aWarmth', new THREE.BufferAttribute(warmths, 1));

    this.microSnowMaterial = new THREE.ShaderMaterial({
      vertexShader: MICRO_SNOW_VERTEX,
      fragmentShader: MICRO_SNOW_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uReducedMotion: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.microSnowPoints = new THREE.Points(geo, this.microSnowMaterial);
    this.microSnowPoints.frustumCulled = false;
    this.microSnowPoints.renderOrder = 2;
    this.microSnowPoints.userData.hideInBloom = true;
    this.group.add(this.microSnowPoints);
  }

  /**
   * Layer 2 — Music-box rim rings:
   * - Inner ring (#F7E3B5, opacity 0.35) hugging right outside the rounded island edge
   * - Outer ring (#F7E3B5, +15% wider, slightly lower, opacity 0.25)
   * - Both enabled on BLOOM_LAYER at subtle radiance so ONLY a delicate halo blooms
   * - 26 golden stardust motes drifting slowly along both rings
   * - Fades out cleanly (opacity -> 0, visible = false) when leaving TREE state
   */
  _buildMusicBoxRings() {
    this.ringsGroup = new THREE.Group();

    const rInner = this.radius * 1.09;         // ~4.45 hugging outside thick rounded snow rim
    const rOuter = rInner * 1.15;              // exact +15% wider (~5.12)
    const yInner = SNOW_CONFIG.groundY - 0.16; // -4.06 cleanly around island rim, never intersecting trunk
    const yOuter = yInner - 0.24;              // -4.30 slightly lower than inner ring

    const ringBaseColor = new THREE.Color(0xf7e3b5).multiplyScalar(0.92);

    this.innerRingBaseOpacity = 0.35;
    this.outerRingBaseOpacity = 0.25;

    this.innerRingMat = new THREE.MeshBasicMaterial({
      color: ringBaseColor,
      transparent: true,
      opacity: this.innerRingBaseOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(rInner, 0.015, 12, 128),
      this.innerRingMat
    );
    this.innerRing.rotation.x = Math.PI * 0.5;
    this.innerRing.position.y = yInner;
    this.innerRing.layers.enable(BLOOM_LAYER);

    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: ringBaseColor,
      transparent: true,
      opacity: this.outerRingBaseOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(rOuter, 0.012, 12, 144),
      this.outerRingMat
    );
    this.outerRing.rotation.x = Math.PI * 0.5;
    this.outerRing.position.y = yOuter;
    this.outerRing.layers.enable(BLOOM_LAYER);

    // 26 stardust motes (within 20–30) drifting slowly along both music-box rings
    const dustCount = 26;
    const dummyPos = new Float32Array(dustCount * 3);
    const radii = new Float32Array(dustCount);
    const baseAngles = new Float32Array(dustCount);
    const speeds = new Float32Array(dustCount);
    const yBases = new Float32Array(dustCount);
    const sizes = new Float32Array(dustCount);
    const phases = new Float32Array(dustCount);

    for (let i = 0; i < dustCount; i++) {
      const onInner = i < 14;
      const baseR = onInner ? rInner : rOuter;
      const baseY = onInner ? yInner : yOuter;
      const r = baseR + (Math.random() - 0.5) * 0.14;
      const ang = (i / (onInner ? 14 : 12)) * Math.PI * 2.0 + Math.random() * 0.35;
      const y = baseY + (Math.random() - 0.5) * 0.10;

      radii[i] = r;
      baseAngles[i] = ang;
      speeds[i] = (onInner ? 0.14 : -0.10) * (0.75 + Math.random() * 0.5);
      yBases[i] = y;
      sizes[i] = 2.0 + Math.random() * 1.4;
      phases[i] = Math.random() * Math.PI * 2.0;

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

    this.ringDustMaterial = new THREE.ShaderMaterial({
      vertexShader: RING_DUST_VERTEX,
      fragmentShader: RING_DUST_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.78 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uReducedMotion: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.ringDustPoints = new THREE.Points(dustGeo, this.ringDustMaterial);
    this.ringDustPoints.frustumCulled = false;
    this.ringDustPoints.renderOrder = 3;
    this.ringDustPoints.userData.hideInBloom = true;

    this.ringsGroup.add(this.innerRing, this.outerRing, this.ringDustPoints);
    this.group.add(this.ringsGroup);
  }

  /**
   * Layer 3 — ~150 sparse pale-blue dust motes (#8BB8D6) hanging softly beneath the floating island,
   * progressively fading out the further down they hang (non-blooming; hidden outside TREE).
   */
  _buildBottomDust() {
    const count = 150;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const depthFades = new Float32Array(count);
    const phases = new Float32Array(count);

    const undersideTopY = SNOW_CONFIG.groundY - 0.56;
    const maxDrop = 0.86;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const dropFrac = Math.pow(Math.random(), 0.85); // 0 = near underside, 1 = deepest faint mist
      const ang = Math.random() * Math.PI * 2.0;
      // Gently tapers narrower as dust trails downward beneath the floating island
      const maxRAtDepth = this.radius * (0.94 - dropFrac * 0.36);
      const r = Math.sqrt(Math.random()) * maxRAtDepth;

      const bowlOffset = Math.cos((r / Math.max(this.radius, 0.1)) * Math.PI * 0.45) * 0.24;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = undersideTopY - bowlOffset - dropFrac * maxDrop;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = (1.35 + Math.random() * 1.25) * (1.0 - dropFrac * 0.35);
      // Progressively fainter downward ("càng xuống càng mờ")
      depthFades[i] = Math.pow(1.0 - dropFrac, 1.85) * (0.42 + Math.random() * 0.24);
      phases[i] = Math.random() * Math.PI * 2.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aDepthFade', new THREE.BufferAttribute(depthFades, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.bottomDustMaterial = new THREE.ShaderMaterial({
      vertexShader: BOTTOM_DUST_VERTEX,
      fragmentShader: BOTTOM_DUST_FRAGMENT,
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
   * Short-range warm #FFBE76 PointLight tucked right at the trunk base (0, -3.50, 0).
   * Cutoff distance (2.35) illuminates the island center & 5 nearby gifts (r = 1.43..1.67)
   * while reaching 0.000 before the lowest tree baubles (dist >= 2.86), so tree colors never shift.
   * Fades strictly to 0 and disables outside TREE.
   */
  _buildBaseWarmLight() {
    this.baseWarmLightBaseIntensity = 2.2;
    this.baseWarmLight = new THREE.PointLight(0xffbe76, this.baseWarmLightBaseIntensity, 2.35, 2.0);
    this.baseWarmLight.position.set(0, -3.50, 0);
    this.group.add(this.baseWarmLight);
  }

  _buildIslandGifts() {
    this.giftsGroup = new THREE.Group();
    this.giftsGroup.visible = Boolean(snow.gifts);

    const goldRibbonMat = new THREE.MeshStandardMaterial({
      color: COLORS.giftRibbonGold,
      metalness: 0.55,
      roughness: 0.32,
    });
    const creamRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xf4ead4,
      metalness: 0.12,
      roughness: 0.52,
    });

    // 5 small handcrafted gifts (gold, warm brown, cream) seated cleanly on the new spherical dome height,
    // kept at r = 1.15..1.65 so NONE cover the trunk and NONE float or sink out of sight
    const giftSpecs = [
      { x: -1.16, z: 0.96, w: 0.36, h: 0.29, d: 0.34, color: 0x6b4126, ribbon: goldRibbonMat, rotY: 0.44 },
      { x: -0.72, z: 1.24, w: 0.28, h: 0.33, d: 0.28, color: 0xeee4cf, ribbon: goldRibbonMat, rotY: -0.38 },
      { x: 1.14, z: 1.04, w: 0.35, h: 0.26, d: 0.33, color: 0xd2a442, ribbon: creamRibbonMat, rotY: 0.62 },
      { x: 1.52, z: -0.68, w: 0.33, h: 0.31, d: 0.31, color: 0xe9dec8, ribbon: goldRibbonMat, rotY: -0.72 },
      { x: -1.38, z: -0.92, w: 0.38, h: 0.26, d: 0.34, color: 0x5c3720, ribbon: goldRibbonMat, rotY: 0.95 },
    ];

    const bowLoopGeo = new THREE.TorusGeometry(0.052, 0.014, 8, 18);
    const knotGeo = new THREE.SphereGeometry(0.025, 10, 8);
    const tailGeo = new THREE.BoxGeometry(0.022, 0.008, 0.088);

    const eps = 0.08;
    const up = new THREE.Vector3(0, 1, 0);
    const slopeNormal = new THREE.Vector3();
    const tiltQuat = new THREE.Quaternion();
    const yawQuat = new THREE.Quaternion();

    for (const g of giftSpecs) {
      const boxGroup = new THREE.Group();
      const isMetallicBox = g.color === 0xd2a442;
      const boxMat = new THREE.MeshStandardMaterial({
        color: g.color,
        roughness: isMetallicBox ? 0.38 : 0.66,
        metalness: isMetallicBox ? 0.35 : 0.06,
      });

      const body = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), boxMat);
      body.position.y = g.h * 0.5;
      boxGroup.add(body);

      const lidH = g.h * 0.22;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(g.w * 1.05, lidH, g.d * 1.05), boxMat);
      lid.position.y = g.h - lidH * 0.38;
      boxGroup.add(lid);

      const bandW = 0.042;
      const bandX = new THREE.Mesh(
        new THREE.BoxGeometry(g.w * 1.07, g.h + 0.015, bandW),
        g.ribbon
      );
      bandX.position.y = g.h * 0.5 + 0.004;

      const bandZ = new THREE.Mesh(
        new THREE.BoxGeometry(bandW, g.h + 0.015, g.d * 1.07),
        g.ribbon
      );
      bandZ.position.y = g.h * 0.5 + 0.004;
      boxGroup.add(bandX, bandZ);

      const bowGroup = new THREE.Group();
      bowGroup.position.y = g.h + lidH * 0.14;

      const loopL = new THREE.Mesh(bowLoopGeo, g.ribbon);
      loopL.scale.set(1.22, 0.72, 0.8);
      loopL.position.set(-0.05, 0.03, 0);
      loopL.rotation.set(0.28, 0.25, 0.42);

      const loopR = new THREE.Mesh(bowLoopGeo, g.ribbon);
      loopR.scale.set(1.22, 0.72, 0.8);
      loopR.position.set(0.05, 0.03, 0);
      loopR.rotation.set(-0.28, -0.25, -0.42);

      const knot = new THREE.Mesh(knotGeo, g.ribbon);
      knot.position.y = 0.022;

      const tailL = new THREE.Mesh(tailGeo, g.ribbon);
      tailL.position.set(-0.035, 0.008, 0.046);
      tailL.rotation.set(0.18, -0.45, 0);

      const tailR = new THREE.Mesh(tailGeo, g.ribbon);
      tailR.position.set(0.035, 0.008, 0.046);
      tailR.rotation.set(0.18, 0.45, 0);

      bowGroup.add(loopL, loopR, knot, tailL, tailR);
      boxGroup.add(bowGroup);

      // Compute exact surface height & local dome slope normal so gift rests naturally embedded (~14% sink)
      const snowY = getIslandHeight(g.x, g.z);
      const hL = getIslandHeight(g.x - eps, g.z);
      const hR = getIslandHeight(g.x + eps, g.z);
      const hD = getIslandHeight(g.x, g.z - eps);
      const hU = getIslandHeight(g.x, g.z + eps);
      slopeNormal.set(hL - hR, 2.0 * eps, hD - hU).normalize();
      tiltQuat.setFromUnitVectors(up, slopeNormal);
      yawQuat.setFromAxisAngle(up, g.rotY);

      boxGroup.position.set(g.x, snowY - g.h * 0.14, g.z);
      boxGroup.quaternion.copy(tiltQuat).multiply(yawQuat);
      this.giftsGroup.add(boxGroup);
    }

    this.group.add(this.giftsGroup);
  }

  onResize() {
    const pr = Math.min(window.devicePixelRatio, 2);
    this.microSnowMaterial.uniforms.uPixelRatio.value = pr;
    this.ringDustMaterial.uniforms.uPixelRatio.value = pr;
    this.bottomDustMaterial.uniforms.uPixelRatio.value = pr;
  }

  update(elapsedTime, snowBlend = 0, explodeProgress = 0, lightBreath = 1.0, reducedMotion = false) {
    const treeOnly = Math.max(0.0, 1.0 - Math.max(snowBlend, explodeProgress) * 1.25);

    this.islandMaterial.uniforms.uSnowBlend.value = snowBlend;
    this.islandMaterial.uniforms.uExplode.value = explodeProgress;
    this.islandMaterial.uniforms.uLightBreath.value = lightBreath;
    this.islandMaterial.depthWrite = snowBlend < 0.35;
    this.islandMesh.userData.hideInBloom = snowBlend > 0.25;

    this.microSnowMaterial.uniforms.uTime.value = elapsedTime;
    this.microSnowMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;

    // Layer 2 rings & stardust strictly visible only in TREE (completely gone in EXPLODE/PHOTO/SNOW)
    this.ringsGroup.visible = treeOnly > 0.01;
    if (this.ringsGroup.visible) {
      this.innerRingMat.opacity = this.innerRingBaseOpacity * treeOnly;
      this.outerRingMat.opacity = this.outerRingBaseOpacity * treeOnly;
      this.ringDustMaterial.uniforms.uTime.value = elapsedTime;
      this.ringDustMaterial.uniforms.uOpacity.value = 0.78 * treeOnly;
      this.ringDustMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
    }

    // Layer 3 sparse #8BB8D6 underside dust strictly visible only in TREE
    this.bottomDustPoints.visible = treeOnly > 0.01;
    if (this.bottomDustPoints.visible) {
      this.bottomDustMaterial.uniforms.uTime.value = elapsedTime;
      this.bottomDustMaterial.uniforms.uOpacity.value = treeOnly;
      this.bottomDustMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
    }

    // Short-range base #FFBE76 PointLight strictly active in TREE (zero leftover light in EXPLODE/PHOTO/SNOW)
    this.baseWarmLight.visible = treeOnly > 0.01;
    this.baseWarmLight.intensity = this.baseWarmLightBaseIntensity * lightBreath * treeOnly;

    this.giftsGroup.visible = Boolean(snow.gifts);
  }
}
