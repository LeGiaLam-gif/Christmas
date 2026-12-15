import * as THREE from 'three';
import { BLOOM_LAYER, COLORS, TREE_CONFIG, tree } from '../config.js';
import { getSnowMoundHeight } from '../core/SceneManager.js';

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aTreePos;
  attribute vec3 aScatterPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aAlpha;

  uniform float uMorph;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uMinSize;
  uniform float uMaxSize;
  uniform float uIsTrunk;
  uniform float uOpacityScale;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float t = clamp(uMorph, 0.0, 1.0);
    vec3 pos = mix(aTreePos, aScatterPos, t);

    // Subtle organic breathing in TREE, dreamy cosmic drift in EXPLODE
    float floatAmp = mix(uIsTrunk > 0.5 ? 0.008 : 0.018, 0.22, t);
    pos.x += sin(uTime * 1.1 + aPhase * 6.283185) * floatAmp;
    pos.y += cos(uTime * 0.9 + aPhase * 4.712389) * floatAmp * 0.85;
    pos.z += sin(uTime * 0.8 + aPhase * 3.141593) * floatAmp;

    // Smooth spiral swirl mid-transition (returns to exact 0 at t=0 and t=1)
    float arc = sin(t * 3.14159265) * 0.65;
    float angle = arc * (0.35 + aPhase * 0.85);
    float c = cos(angle);
    float s = sin(angle);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float shimmer = 0.88 + 0.14 * sin(uTime * 2.0 + aPhase * 24.0);
    vColor = aColor * shimmer;
    vAlpha = aAlpha * uOpacityScale * mix(1.0, 1.18, t);

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    float px = clamp(aSize * distScale * mix(1.0, 1.15, t), uMinSize, uMaxSize);
    gl_PointSize = px * uPixelRatio;
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    // Crisp solid center with tight anti-aliased edge so fine 1-2 px needles stay vivid even over snow
    float edge = smoothstep(0.5, 0.22, dist);
    gl_FragColor = vec4(vColor, edge * vAlpha);
  }
`;

const RIBBON_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aScatterOffset;
  attribute float aPhase;

  uniform float uMorph;
  uniform float uTime;

  varying float vAlong;
  varying float vMorph;

  void main() {
    float t = clamp(uMorph, 0.0, 1.0);
    vec3 pos = position + aScatterOffset * t;

    // Graceful helical swirl mid-explosion; exact 0 at t=0 so ribbon reassembles seamlessly
    float arc = sin(t * 3.14159265) * 0.55;
    float angle = arc * (0.4 + aPhase * 0.8);
    float c = cos(angle);
    float s = sin(angle);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    // Gentle floating drift only when exploded
    float drift = t * 0.16;
    pos.x += sin(uTime * 1.05 + aPhase * 6.283185) * drift;
    pos.y += cos(uTime * 0.92 + aPhase * 5.1) * drift;

    vAlong = uv.x;
    vMorph = t;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const RIBBON_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uHoverBoost;

  varying float vAlong;
  varying float vMorph;

  void main() {
    float shimmer = 0.94 + 0.12 * sin(vAlong * 26.0 - uTime * 2.2);
    float alpha = mix(0.96, 0.52, vMorph);
    gl_FragColor = vec4(uColor * (1.18 * shimmer * uHoverBoost), alpha);
  }
`;

// Soft golden radial halo behind the 8-pointed topper star
const STAR_HALO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STAR_HALO_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uBreath;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;

    float innerGlow = exp(-r2 * 6.5);
    float outerAura = exp(-r2 * 2.2) * 0.42;
    float edgeFade = smoothstep(1.0, 0.35, r2);
    float intensity = (innerGlow + outerAura) * edgeFade * uBreath;

    vec3 coreCol = vec3(1.0, 0.95, 0.80);
    vec3 auraCol = vec3(1.0, 0.82, 0.46);
    vec3 col = mix(auraCol, coreCol, innerGlow);

    gl_FragColor = vec4(col * intensity * 0.82, clamp(intensity, 0.0, 1.0) * uOpacity);
  }
`;

// 4 slender tapered starburst rays radiating vertically & horizontally from the 8-pointed star
const STAR_RAYS_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uBreath;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float ax = abs(p.x);
    float ay = abs(p.y);
    float r = length(p);
    if (r > 1.0) discard;

    // 4 razor-slender tapered rays (+Y, -Y, +X, -X)
    float vRay = exp(-ax * 38.0) * pow(max(0.0, 1.0 - ay), 2.15);
    float hRay = exp(-ay * 38.0) * pow(max(0.0, 1.0 - ax), 2.35) * 0.88;
    float rays = max(vRay, hRay) * smoothstep(1.0, 0.15, r);

    vec3 rayCol = vec3(1.0, 0.92, 0.70);
    gl_FragColor = vec4(rayCol * (0.95 * uBreath), rays * uOpacity * 0.92);
  }
`;

/**
 * 8-tier scalloped conical profile radius derived dynamically from config.js `tree.baseRadius`.
 */
export function getTieredConeRadius(u, angle = 0) {
  const clamped = Math.max(0, Math.min(0.995, u));
  const tiers = TREE_CONFIG.foliageTiers; // 8 tiers
  const tierPos = clamped * tiers;
  const tierIdx = Math.floor(tierPos);
  const tierFrac = tierPos - tierIdx;

  // Each of the 8 evergreen tiers flares gracefully outward at its bottom rim
  const tierWave = 0.78 + 0.24 * Math.pow(1.0 - tierFrac, 1.35);
  const lobes = 7.0 + Math.floor((1.0 - clamped) * 5.0);
  const scallop = 1.0 + 0.08 * Math.sin(angle * lobes + tierIdx * 1.35);
  const envelope = Math.pow(1.0 - clamped, 0.94);

  return tree.baseRadius * envelope * tierWave * scallop;
}

/**
 * Computes trunk radius at normalized height uTrunk in [0, 1].
 * Base = 7% of foliage base width, Top = 1%, with gentle flared roots at bottom.
 */
export function getTrunkRadiusAt(uTrunk, angle = 0) {
  const baseWidth = tree.baseRadius * 2.0;
  const rBase = baseWidth * TREE_CONFIG.trunkBaseRadiusRatio;
  const rTop = baseWidth * TREE_CONFIG.trunkTopRadiusRatio;

  const linearR = rBase * Math.pow(1.0 - uTrunk, 1.05) + rTop * uTrunk;

  if (uTrunk < 0.14) {
    const f = 1.0 - uTrunk / 0.14;
    const rootLobes = 1.0 + 0.28 * Math.sin(angle * 5.0 + 0.4);
    return linearR + f * f * 0.22 * rootLobes;
  }
  return linearR;
}

function sampleGalaxyPoint(out, scatterRadius) {
  const rGal = scatterRadius * (0.24 + 0.76 * Math.cbrt(Math.random()));
  const theta = Math.random() * Math.PI * 2.0;
  const phi = Math.acos(2.0 * Math.random() - 1.0);
  const sinPhi = Math.sin(phi);
  out.set(
    rGal * sinPhi * Math.cos(theta) * 1.14,
    rGal * Math.cos(phi) * 0.74,
    Math.min(4.6, rGal * sinPhi * Math.sin(theta) * 0.88 - 0.5)
  );
  return out;
}

/**
 * Builds a smooth cumulative distribution table for vertical foliage height u in [0, 1]
 * controlled directly by `tree.bottomDensity` so the lower 1/3 is richly populated
 * without creating any visible seam line and while keeping the apex bright and defined.
 */
function buildFoliageHeightCdf(bottomDensity) {
  const bins = 256;
  const cdf = new Float32Array(bins + 1);
  let sum = 0;

  for (let i = 1; i <= bins; i++) {
    const u = (i - 0.5) / bins;
    // Smooth cone surface weighting + gentle apex richness + smooth boost in bottom 1/3 (u < 0.36)
    const coneArea = 0.28 + 0.72 * (1.0 - u);
    const lowerT = Math.max(0, Math.min(1, (0.40 - u) / 0.40));
    const smoothLower = lowerT * lowerT * (3.0 - 2.0 * lowerT);
    const lowerBoost = 1.0 + Math.max(0, bottomDensity - 1.0) * smoothLower;
    const apexKeep = 1.0 + 0.45 * Math.pow(u, 2.2);
    sum += coneArea * lowerBoost * apexKeep;
    cdf[i] = sum;
  }

  for (let i = 1; i <= bins; i++) {
    cdf[i] /= sum;
  }
  return cdf;
}

function sampleFromCdf(cdf) {
  const r = Math.random();
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] < r) lo = mid + 1;
    else hi = mid;
  }
  const idx = Math.max(1, lo);
  const prev = cdf[idx - 1];
  const curr = cdf[idx];
  const frac = curr > prev ? (r - prev) / (curr - prev) : 0.5;
  return (idx - 1 + frac) / (cdf.length - 1);
}

/**
 * Particle Christmas Tree:
 * - All foliage bounds, density, and trunk opacity driven exclusively from `config.js` (`tree.*`)
 * - Baubles, golden cubes, tapered spiral ribbon, and topper star auto-computed from `tree.*`
 */
export class ChristmasTree {
  constructor() {
    this.group = new THREE.Group();
    this._dummy = new THREE.Object3D();
    this._tempVec = new THREE.Vector3();

    this._buildParticleFoliage();
    this._buildParticleTrunk();
    this._buildInstancedOrnaments();
    this._buildTaperedSpiralRibbon();
    this._buildTopperStarAndHalo();
  }

  _buildParticleFoliage() {
    const count = tree.leafCount;
    const yMin = tree.foliageBottomY;
    const yMax = tree.topY;
    const foliageHeight = yMax - yMin;
    const scatterRadius = TREE_CONFIG.scatterRadius;
    const heightCdf = buildFoliageHeightCdf(tree.bottomDensity);

    const positions = new Float32Array(count * 3);
    const treePos = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const alphas = new Float32Array(count);

    const cLight = new THREE.Color(COLORS.foliageLight); // #4fd8c0
    const cDeep = new THREE.Color(COLORS.foliageDeep);   // #2fa896
    const tempColor = new THREE.Color();
    const gal = new THREE.Vector3();

    const trunkTopY = tree.topY - 0.02;
    const trunkSpanY = trunkTopY - TREE_CONFIG.trunkBottomY;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;

      const u = sampleFromCdf(heightCdf);
      const angle = Math.random() * Math.PI * 2.0;
      const coneR = getTieredConeRadius(u, angle);

      // 80% along scalloped outer boughs (clear 8-tier pine form), 20% airy interior volume
      const isOuter = Math.random() < 0.80;
      const shell = isOuter
        ? 0.72 + 0.28 * Math.pow(Math.random(), 0.48)
        : 0.34 + 0.40 * Math.random();

      const yRaw = yMin + u * foliageHeight;
      const uTrunk = Math.max(0, Math.min(1, (yRaw - TREE_CONFIG.trunkBottomY) / trunkSpanY));
      const trunkClearance = getTrunkRadiusAt(uTrunk, angle) + 0.14;

      const r = Math.max(trunkClearance * (1.0 - u * 0.45), coneR * shell);

      // Gentle bough skirt droop on each tier's outer tips (clamped above snow surface)
      const tierFrac = (u * TREE_CONFIG.foliageTiers) % 1.0;
      const droop = Math.pow(shell, 2.0) * 0.13 * (1.0 - tierFrac) * (1.0 - u * 0.55);

      const tx = Math.cos(angle) * r + (Math.random() - 0.5) * 0.05;
      const tz = Math.sin(angle) * r + (Math.random() - 0.5) * 0.05;
      const snowFloor = getSnowMoundHeight(tx, tz) + 0.14;
      const ty = Math.max(snowFloor, yRaw - droop + (Math.random() - 0.5) * 0.06);

      positions[i3] = tx;
      positions[i3 + 1] = ty;
      positions[i3 + 2] = tz;
      treePos[i3] = tx;
      treePos[i3 + 1] = ty;
      treePos[i3 + 2] = tz;

      sampleGalaxyPoint(gal, scatterRadius);
      scatterPos[i3] = gal.x;
      scatterPos[i3 + 1] = gal.y;
      scatterPos[i3 + 2] = gal.z;

      const tipBonus = (1.0 - tierFrac) * 0.28 * (isOuter ? 1.0 : 0.3);
      const brightBias = Math.min(
        1.0,
        Math.max(0.0, u * 0.55 + tipBonus + (shell - 0.52) * 0.42 + (Math.random() - 0.5) * 0.25)
      );
      tempColor.copy(cDeep).lerp(cLight, brightBias);

      // Keep foliage richly legible down through the lower 1/3 while brightest at apex;
      // deepen inner lower-third particles slightly so needles hold strong contrast against the snow behind
      const innerDepthShade = (!isOuter && u < 0.36) ? 0.72 : 1.0;
      const apexBoost = (0.90 + 0.20 * Math.pow(u, 1.35)) * innerDepthShade;
      colors[i3] = Math.min(1.0, tempColor.r * apexBoost);
      colors[i3 + 1] = Math.min(1.0, tempColor.g * apexBoost);
      colors[i3 + 2] = Math.min(1.0, tempColor.b * apexBoost);

      sizes[i] = (u < 0.36 ? 1.62 : 1.28) + Math.random() * 0.82;
      // High crisp readability across the bottom 1/3 without over-stacking into white patches
      const lowerLift = u < 0.38 ? 0.28 * (1.0 - u / 0.38) : 0.0;
      alphas[i] = Math.min(0.96, (0.58 + lowerLift + 0.24 * Math.pow(u, 1.1)) * (0.84 + Math.random() * 0.16));
      phases[i] = Math.random();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aTreePos', new THREE.BufferAttribute(treePos, 3));
    geometry.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPos, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    this.foliageMaterial = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uMorph: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uMinSize: { value: 1.15 },
        uMaxSize: { value: 2.45 },
        uIsTrunk: { value: 0.0 },
        uOpacityScale: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.foliagePoints = new THREE.Points(geometry, this.foliageMaterial);
    this.foliagePoints.frustumCulled = false;
    this.foliagePoints.renderOrder = 1;
    this.foliagePoints.userData.hideInBloom = true;
    this.group.add(this.foliagePoints);
  }

  _buildParticleTrunk() {
    const count = TREE_CONFIG.trunkCount;
    const yMin = TREE_CONFIG.trunkBottomY;
    const yMax = tree.topY - 0.02;
    const spanY = yMax - yMin;
    const scatterRadius = TREE_CONFIG.scatterRadius;

    const positions = new Float32Array(count * 3);
    const treePos = new Float32Array(count * 3);
    const scatterPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const alphas = new Float32Array(count);

    const cAmber = new THREE.Color(COLORS.trunkAmber);        // #c8873a
    const cLightGold = new THREE.Color(COLORS.trunkLightGold);// #e0a85a
    const cBronze = new THREE.Color(COLORS.trunkDeepBronze);  // #8a5526
    const tempColor = new THREE.Color();
    const gal = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;

      // Grounded density at the exposed ~8% root stub + continuous taper all the way up to the star
      const u = Math.random() < 0.18
        ? Math.pow(Math.random(), 1.2) * 0.22
        : Math.pow(Math.random(), 0.78);
      const angle = Math.random() * Math.PI * 2.0;
      const maxR = getTrunkRadiusAt(u, angle);

      const radialFrac = Math.random() < 0.66
        ? 0.58 + 0.42 * Math.random()
        : Math.sqrt(Math.random()) * 0.58;
      const r = maxR * radialFrac;

      const tx = Math.cos(angle) * r;
      const tz = Math.sin(angle) * r;
      let ty = yMin + u * spanY;

      const groundAtRoot = getSnowMoundHeight(tx, tz);
      if (u < 0.15) {
        const sinkFrac = 1.0 - u / 0.15;
        ty = Math.max(groundAtRoot + 0.015 - sinkFrac * 0.035, ty);
      }

      positions[i3] = tx;
      positions[i3 + 1] = ty;
      positions[i3 + 2] = tz;
      treePos[i3] = tx;
      treePos[i3 + 1] = ty;
      treePos[i3 + 2] = tz;

      sampleGalaxyPoint(gal, scatterRadius);
      scatterPos[i3] = gal.x;
      scatterPos[i3 + 1] = gal.y;
      scatterPos[i3 + 2] = gal.z;

      const pick = Math.random();
      if (ty < tree.foliageBottomY + 0.25 && pick < 0.48) {
        tempColor.copy(cBronze).lerp(cAmber, Math.random() * 0.52);
      } else if (pick < 0.48) {
        tempColor.copy(cAmber).lerp(cBronze, Math.random() * 0.35);
      } else if (pick < 0.74) {
        tempColor.copy(cLightGold).lerp(cAmber, Math.random() * 0.45);
      } else {
        tempColor.copy(cBronze).lerp(cAmber, Math.random() * 0.35);
      }

      // Restrained wood-amber tone so trunk reads softly through foliage and NEVER shines brighter than leaves
      const toneCap = 0.68 + (1.0 - radialFrac) * 0.14;
      colors[i3] = tempColor.r * toneCap;
      colors[i3 + 1] = tempColor.g * toneCap;
      colors[i3 + 2] = tempColor.b * toneCap;

      sizes[i] = (ty < tree.foliageBottomY + 0.18 ? 1.85 : 1.55) + Math.random() * 0.85;

      // Exposed 8% root stub stays grounded while trunk inside foliage softens gracefully via tree.trunkOpacity
      const isExposedBase = ty < tree.foliageBottomY + 0.12;
      const localWeight = isExposedBase ? 1.38 : (0.98 - u * 0.18);
      alphas[i] = localWeight * (0.85 + Math.random() * 0.15);
      phases[i] = Math.random();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aTreePos', new THREE.BufferAttribute(treePos, 3));
    geometry.setAttribute('aScatterPos', new THREE.BufferAttribute(scatterPos, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    this.trunkMaterial = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uMorph: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uMinSize: { value: 1.35 },
        uMaxSize: { value: 2.55 },
        uIsTrunk: { value: 1.0 },
        uOpacityScale: { value: tree.trunkOpacity },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.trunkPoints = new THREE.Points(geometry, this.trunkMaterial);
    this.trunkPoints.frustumCulled = false;
    // Soft translucent core visible gently through the foliage from any rotation angle without overpowering leaves
    this.trunkPoints.renderOrder = 2;
    this.trunkPoints.userData.hideInBloom = true;
    this.group.add(this.trunkPoints);
  }

  _buildInstancedOrnaments() {
    const baubleGeo = new THREE.SphereGeometry(0.095, 16, 14);
    const redMat = new THREE.MeshStandardMaterial({
      color: COLORS.baubleRed,
      metalness: 0.6,
      roughness: 0.3,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: COLORS.baubleGold,
      metalness: 0.6,
      roughness: 0.3,
    });

    const cubeGeo = new THREE.BoxGeometry(0.145, 0.145, 0.145);
    const cubeMat = new THREE.MeshStandardMaterial({
      color: COLORS.giftGold,
      metalness: 0.6,
      roughness: 0.3,
    });

    this.redBaubles = new THREE.InstancedMesh(baubleGeo, redMat, TREE_CONFIG.redBaubleCount);
    this.goldBaubles = new THREE.InstancedMesh(baubleGeo, goldMat, TREE_CONFIG.goldBaubleCount);
    this.goldCubes = new THREE.InstancedMesh(cubeGeo, cubeMat, TREE_CONFIG.goldCubeCount);

    // Positions computed automatically from tree.foliageBottomY, tree.topY, and tree.baseRadius
    this.redBaubleData = this._generateOrnamentData(TREE_CONFIG.redBaubleCount, 0.03, 0.74, 0.0, false);
    this.goldBaubleData = this._generateOrnamentData(TREE_CONFIG.goldBaubleCount, 0.04, 0.74, 1.35, false);
    this.cubeData = this._generateOrnamentData(TREE_CONFIG.goldCubeCount, 0.03, 0.52, 2.5, true);

    this.redBaubles.frustumCulled = false;
    this.goldBaubles.frustumCulled = false;
    this.goldCubes.frustumCulled = false;

    this.group.add(this.redBaubles, this.goldBaubles, this.goldCubes);
    this._updateInstancedGroup(this.redBaubles, this.redBaubleData, 0, 0);
    this._updateInstancedGroup(this.goldBaubles, this.goldBaubleData, 0, 0);
    this._updateInstancedGroup(this.goldCubes, this.cubeData, 0, 0);
  }

  _generateOrnamentData(count, minU, maxU, angleOffset, isCube) {
    const data = [];
    const yMin = tree.foliageBottomY;
    const foliageHeight = tree.topY - yMin;
    const trunkTopY = tree.topY - 0.02;
    const trunkSpanY = trunkTopY - TREE_CONFIG.trunkBottomY;
    const scatterRadius = TREE_CONFIG.scatterRadius * 0.92;

    const a = (1.0 - minU) * (1.0 - minU);
    const b = (1.0 - maxU) * (1.0 - maxU);

    for (let i = 0; i < count; i++) {
      const stratT = (i + 0.5) / count;
      const u = 1.0 - Math.sqrt(Math.max(0, a - stratT * (a - b)));
      const y = yMin + u * foliageHeight;

      const angle = angleOffset + i * 2.399963 + (Math.random() - 0.5) * 0.24;
      const coneR = getTieredConeRadius(u, angle);

      const uTrunk = Math.max(0, Math.min(1, (y - TREE_CONFIG.trunkBottomY) / trunkSpanY));
      const minClearR = getTrunkRadiusAt(uTrunk, angle) + 0.48;
      const radius = Math.max(minClearR, coneR * (0.86 + Math.random() * 0.14));

      const tx = Math.cos(angle) * radius;
      const tz = Math.sin(angle) * radius;
      const safeY = Math.max(getSnowMoundHeight(tx, tz) + 0.22, y);
      const treePos = new THREE.Vector3(tx, safeY, tz);
      const scatterPos = sampleGalaxyPoint(new THREE.Vector3(), scatterRadius);

      const jitter = 0.75 + Math.random() * 0.50;
      const heightNorm = (u - minU) / Math.max(maxU - minU, 0.001);
      const scale = isCube
        ? jitter * (0.95 - 0.15 * heightNorm)
        : jitter * (1.05 - 0.24 * heightNorm);

      data.push({
        treePos,
        scatterPos,
        baseScale: scale,
        baseRot: new THREE.Euler(
          Math.random() * Math.PI * 2.0,
          Math.random() * Math.PI * 2.0,
          Math.random() * Math.PI * 2.0
        ),
        phase: Math.random() * Math.PI * 2.0,
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.25,
          (Math.random() - 0.5) * 0.9
        ),
      });
    }

    return data;
  }

  /**
   * Single continuous tapered golden spiral ribbon auto-computed from `tree.foliageBottomY`,
   * `tree.topY`, and `tree.baseRadius`.
   */
  _buildTaperedSpiralRibbon() {
    const turns = TREE_CONFIG.ribbonTurns;
    const yMin = tree.foliageBottomY + 0.14;
    const yMax = tree.topY - 0.12;
    const spanY = yMax - yMin;
    const baseRadius = tree.baseRadius;

    const sampleCount = 280;
    const curvePts = [];
    for (let i = 0; i <= sampleCount; i++) {
      const s = i / sampleCount;
      const angle = s * turns * Math.PI * 2.0;
      const y = yMin + s * spanY;
      const radius = baseRadius * Math.pow(1.0 - s * 0.94, 0.94) * 0.96 + 0.06;
      curvePts.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
    }

    const curve = new THREE.CatmullRomCurve3(curvePts);
    const totalRings = 256;
    const chunkCount = 32;
    const ringsPerChunk = totalRings / chunkCount;
    const radialSegments = 8;

    const frames = curve.computeFrenetFrames(totalRings, false);
    const centerPts = curve.getSpacedPoints(totalRings);

    const positions = [];
    const scatterOffsets = [];
    const uvs = [];
    const phases = [];
    const indices = [];

    const normal = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const vertex = new THREE.Vector3();
    const galTarget = new THREE.Vector3();

    let vertexOffset = 0;

    for (let c = 0; c < chunkCount; c++) {
      const startRing = c * ringsPerChunk;
      const midIdx = Math.min(totalRings, startRing + Math.floor(ringsPerChunk * 0.5));
      const midCenter = centerPts[midIdx];
      sampleGalaxyPoint(galTarget, TREE_CONFIG.scatterRadius * 0.95);
      const offsetX = galTarget.x - midCenter.x;
      const offsetY = galTarget.y - midCenter.y;
      const offsetZ = galTarget.z - midCenter.z;
      const chunkPhase = (c / chunkCount) + Math.random() * 0.08;

      const localRingCount = ringsPerChunk + 1;
      for (let lr = 0; lr < localRingCount; lr++) {
        const rIdx = startRing + lr;
        const s = rIdx / totalRings;
        const tubeR =
          TREE_CONFIG.ribbonBottomRadius * (1.0 - s) +
          TREE_CONFIG.ribbonTopRadius * s;

        const P = centerPts[rIdx];
        normal.copy(frames.normals[rIdx]);
        binormal.copy(frames.binormals[rIdx]);

        for (let j = 0; j <= radialSegments; j++) {
          const v = (j / radialSegments) * Math.PI * 2.0;
          const cosV = Math.cos(v);
          const sinV = Math.sin(v);

          vertex.set(
            P.x + tubeR * (cosV * normal.x + sinV * binormal.x),
            P.y + tubeR * (cosV * normal.y + sinV * binormal.y),
            P.z + tubeR * (cosV * normal.z + sinV * binormal.z)
          );

          positions.push(vertex.x, vertex.y, vertex.z);
          scatterOffsets.push(offsetX, offsetY, offsetZ);
          uvs.push(s, j / radialSegments);
          phases.push(chunkPhase);
        }
      }

      const stride = radialSegments + 1;
      for (let lr = 0; lr < ringsPerChunk; lr++) {
        for (let j = 0; j < radialSegments; j++) {
          const a = vertexOffset + lr * stride + j;
          const b = vertexOffset + (lr + 1) * stride + j;
          const d = vertexOffset + (lr + 1) * stride + (j + 1);
          const e = vertexOffset + lr * stride + (j + 1);
          indices.push(a, b, e);
          indices.push(b, d, e);
        }
      }

      vertexOffset += localRingCount * stride;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aScatterOffset', new THREE.Float32BufferAttribute(scatterOffsets, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geometry.setIndex(indices);

    this.ribbonMaterial = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERTEX_SHADER,
      fragmentShader: RIBBON_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: new THREE.Color(COLORS.ribbonGold) },
        uMorph: { value: 0 },
        uTime: { value: 0 },
        uHoverBoost: { value: 1.0 },
      },
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    this.ribbonMesh = new THREE.Mesh(geometry, this.ribbonMaterial);
    this.ribbonMesh.frustumCulled = false;
    this.ribbonMesh.layers.enable(BLOOM_LAYER);
    this.group.add(this.ribbonMesh);
  }

  /**
   * Section 5 — Golden 8-pointed faceted Bethlehem star + soft warm radial halo + 4 slender light rays.
   */
  _buildTopperStarAndHalo() {
    this.topperGroup = new THREE.Group();
    this.topperBaseY = tree.topY + 0.30;
    this.topperGroup.position.set(0, this.topperBaseY, 0);

    // 1. 3D Faceted 8-pointed star (4 long cardinal points + 4 medium diagonal points + raised front/back apex)
    const pointsCount = 8;
    const perimeterSteps = pointsCount * 2; // 16 alternating tips & valleys
    const rMajor = 0.44;
    const rMinor = 0.27;
    const rInner = 0.088;
    const apexZ = 0.075;

    const positions = [];
    const colors = [];
    const indices = [];

    const cCore = new THREE.Color(0xfffef2);
    const cMid = new THREE.Color(0xffe7a0);
    const cTip = new THREE.Color(0xffcd62);

    // Center front (idx 0) and center back (idx 1)
    positions.push(0, 0, apexZ, 0, 0, -apexZ);
    colors.push(cCore.r, cCore.g, cCore.b, cCore.r, cCore.g, cCore.b);

    for (let i = 0; i < perimeterSteps; i++) {
      // Start at +Y (PI/2) so 4 major points align vertically & horizontally
      const ang = Math.PI * 0.5 + (i / perimeterSteps) * Math.PI * 2.0;
      let r = rInner;
      let col = cMid;
      if (i % 4 === 0) {
        r = rMajor;
        col = cTip;
      } else if (i % 2 === 0) {
        r = rMinor;
        col = cTip;
      }
      positions.push(Math.cos(ang) * r, Math.sin(ang) * r, 0);
      colors.push(col.r, col.g, col.b);
    }

    for (let i = 0; i < perimeterSteps; i++) {
      const curr = 2 + i;
      const next = 2 + ((i + 1) % perimeterSteps);
      // Front face (+Z) and back face (-Z)
      indices.push(0, curr, next);
      indices.push(1, next, curr);
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    starGeo.setIndex(indices);
    starGeo.computeVertexNormals();

    this._starBaseColor = new THREE.Color(0xffffff).multiplyScalar(0.96);
    this.topperMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      color: this._starBaseColor.clone(),
      transparent: true,
      opacity: 1.0,
    });

    this.topperStar = new THREE.Mesh(starGeo, this.topperMaterial);
    this.topperStar.renderOrder = 5;
    this.topperStar.layers.enable(BLOOM_LAYER);
    this.topperGroup.add(this.topperStar);

    // 2. Soft warm radial golden glow halo behind the 8-pointed star (non-blooming so it stays velvety soft)
    this.starHaloMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_HALO_VERTEX,
      fragmentShader: STAR_HALO_FRAGMENT,
      uniforms: {
        uOpacity: { value: 0.92 },
        uBreath: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.starHaloMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), this.starHaloMaterial);
    this.starHaloMesh.position.z = -0.04;
    this.starHaloMesh.renderOrder = 3;
    this.starHaloMesh.userData.hideInBloom = true;
    this.starHaloMesh.userData.ignoreInFraming = true;
    this.topperGroup.add(this.starHaloMesh);

    // 3. 4 slender tapered golden starburst light rays (+Y, -Y, +X, -X)
    this.starRaysMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_HALO_VERTEX,
      fragmentShader: STAR_RAYS_FRAGMENT,
      uniforms: {
        uOpacity: { value: 0.95 },
        uBreath: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.starRaysMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 2.05), this.starRaysMaterial);
    this.starRaysMesh.position.z = -0.02;
    this.starRaysMesh.renderOrder = 4;
    this.starRaysMesh.layers.enable(BLOOM_LAYER);
    this.starRaysMesh.userData.ignoreInFraming = true;
    this.topperGroup.add(this.starRaysMesh);

    this.group.add(this.topperGroup);
  }

  _updateInstancedGroup(instancedMesh, data, morph, elapsedTime) {
    const dummy = this._dummy;

    for (let i = 0; i < data.length; i++) {
      const item = data[i];
      dummy.position.lerpVectors(item.treePos, item.scatterPos, morph);

      const floatAmp = 0.008 + 0.18 * morph;
      dummy.position.y += Math.sin(elapsedTime * 1.15 + item.phase) * floatAmp;
      dummy.position.x += Math.cos(elapsedTime * 0.8 + item.phase) * floatAmp * 0.45;

      dummy.rotation.set(
        item.baseRot.x + elapsedTime * item.rotSpeed.x * morph,
        item.baseRot.y + elapsedTime * item.rotSpeed.y * morph,
        item.baseRot.z + elapsedTime * item.rotSpeed.z * morph
      );

      dummy.scale.setScalar(item.baseScale * (1.0 - 0.1 * morph));
      dummy.updateMatrix();
      instancedMesh.setMatrixAt(i, dummy.matrix);
    }

    instancedMesh.instanceMatrix.needsUpdate = true;
  }

  onResize() {
    const pr = Math.min(window.devicePixelRatio, 2);
    this.foliageMaterial.uniforms.uPixelRatio.value = pr;
    this.trunkMaterial.uniforms.uPixelRatio.value = pr;
  }

  update(
    elapsedTime,
    morph,
    worldRotY = 0,
    lightBreath = 1.0,
    ribbonHoverBoost = 1.0,
    reducedMotion = false,
    camPitchRad = 0
  ) {
    const animTime = reducedMotion ? elapsedTime * 0.08 : elapsedTime;
    // Under prefers-reduced-motion: fade softly in place without flying/scattering particles
    const effectiveMorph = reducedMotion ? 0.0 : morph;
    const reducedFade = reducedMotion ? Math.max(0.16, 1.0 - morph * 0.84) : 1.0;

    this.foliageMaterial.uniforms.uMorph.value = effectiveMorph;
    this.foliageMaterial.uniforms.uTime.value = animTime;
    this.foliageMaterial.uniforms.uOpacityScale.value = reducedFade;

    this.trunkMaterial.uniforms.uMorph.value = effectiveMorph;
    this.trunkMaterial.uniforms.uTime.value = animTime;
    this.trunkMaterial.uniforms.uOpacityScale.value = tree.trunkOpacity * reducedFade;

    this.ribbonMaterial.uniforms.uMorph.value = effectiveMorph;
    this.ribbonMaterial.uniforms.uTime.value = animTime;
    this.ribbonMaterial.uniforms.uHoverBoost.value = ribbonHoverBoost * reducedFade;

    const topperFade = reducedMotion ? reducedFade : Math.max(0.0, 1.0 - morph * 1.35);
    this.topperMaterial.color.copy(this._starBaseColor).multiplyScalar(lightBreath);
    this.topperMaterial.opacity = topperFade;
    this.starHaloMaterial.uniforms.uOpacity.value = topperFade * 0.58;
    this.starHaloMaterial.uniforms.uBreath.value = lightBreath;
    this.starRaysMaterial.uniforms.uOpacity.value = topperFade * 0.68;
    this.starRaysMaterial.uniforms.uBreath.value = lightBreath;

    this.topperGroup.visible = topperFade > 0.01;
    const bobStar = reducedMotion ? 0 : Math.sin(elapsedTime * 1.6) * 0.022;
    this.topperGroup.position.set(
      Math.sin(elapsedTime * 0.5) * effectiveMorph * 0.6,
      this.topperBaseY + effectiveMorph * 1.5 + bobStar,
      -effectiveMorph * 0.8
    );
    // Counter-rotate around Y and tilt X to match camera elevation so the 8-pointed star & 4 rays
    // always face the viewer cleanly from steep top-down and bottom-up views
    this.topperGroup.rotation.order = 'YXZ';
    this.topperGroup.rotation.set(-camPitchRad * 0.85, -worldRotY, 0);

    this.redBaubles.visible = !reducedMotion || morph < 0.85;
    this.goldBaubles.visible = !reducedMotion || morph < 0.85;
    this.goldCubes.visible = !reducedMotion || morph < 0.85;
    this._updateInstancedGroup(this.redBaubles, this.redBaubleData, effectiveMorph, animTime);
    this._updateInstancedGroup(this.goldBaubles, this.goldBaubleData, effectiveMorph, animTime);
    this._updateInstancedGroup(this.goldCubes, this.cubeData, effectiveMorph, animTime);
  }
}
