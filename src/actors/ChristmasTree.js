import * as THREE from 'three';
import { BLOOM_LAYER, COLORS, TREE_CONFIG } from '../config.js';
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
    vAlpha = aAlpha * mix(1.0, 1.12, t);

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

    // Crisp soft round particle without additive white blowout
    float edge = smoothstep(0.5, 0.08, dist);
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

  varying float vAlong;
  varying float vMorph;

  void main() {
    // Gentle warm shimmer travelling along the golden spiral
    float shimmer = 0.94 + 0.12 * sin(vAlong * 26.0 - uTime * 2.2);
    // Slightly soften opacity when scattered so Polaroids remain unobstructed
    float alpha = mix(0.96, 0.52, vMorph);
    // Moderate warm HDR radiance tuned strictly for selective bloom (strength 0.6, radius 0.5)
    gl_FragColor = vec4(uColor * (1.18 * shimmer), alpha);
  }
`;

/**
 * 8-tier scalloped conical profile radius for foliage and ornament placement.
 */
export function getTieredConeRadius(u, angle = 0) {
  const clamped = Math.max(0, Math.min(0.995, u));
  const tiers = TREE_CONFIG.foliageTiers; // 8 tiers
  const tierPos = clamped * tiers;
  const tierIdx = Math.floor(tierPos);
  const tierFrac = tierPos - tierIdx;

  // Each of the 8 evergreen tiers flares slightly outward at its bottom rim
  const tierWave = 0.78 + 0.24 * Math.pow(1.0 - tierFrac, 1.35);
  // Subtle bough scalloping around circumference
  const lobes = 7.0 + Math.floor((1.0 - clamped) * 5.0);
  const scallop = 1.0 + 0.08 * Math.sin(angle * lobes + tierIdx * 1.35);
  const envelope = Math.pow(1.0 - clamped, 0.94);

  return TREE_CONFIG.baseRadius * envelope * tierWave * scallop;
}

/**
 * Computes trunk radius at normalized height uTrunk in [0, 1].
 * Base = 7% of foliage base width, Top = 1%, with gentle flared roots at bottom.
 */
export function getTrunkRadiusAt(uTrunk, angle = 0) {
  const baseWidth = TREE_CONFIG.baseRadius * 2.0;
  const rBase = baseWidth * TREE_CONFIG.trunkBaseRadiusRatio; // 7% -> 0.427
  const rTop = baseWidth * TREE_CONFIG.trunkTopRadiusRatio;   // 1% -> 0.061

  const linearR = rBase * Math.pow(1.0 - uTrunk, 1.05) + rTop * uTrunk;

  // Gentle organic root flare sinking into the snow at bottom 15%
  if (uTrunk < 0.15) {
    const f = 1.0 - uTrunk / 0.15;
    const rootLobes = 1.0 + 0.28 * Math.sin(angle * 5.0 + 0.4);
    return linearR + f * f * 0.24 * rootLobes;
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
 * Particle Christmas Tree (Stages 1 & 2):
 * - Inner amber-orange particle trunk (7,200 particles, continuous snow-to-star, visible 360 deg)
 * - 8-tier scalloped teal particle foliage (15,000 fine 1-2 px particles, dense/bright apex -> airy base)
 * - 170 instanced baubles (#c4141f red, #c9970f gold) in lower 3/4, +/-25% size, clear of trunk
 * - 35 small instanced golden cubes mostly in lower half, random rotation
 * - ONE tapered continuous spiral ribbon (#ffd85a, 4.5 turns, thicker toward base, BLOOM_LAYER, scatters & reassembles)
 * - Pale-gold elongated diamond topper star encircled by thin circular halo ring (BLOOM_LAYER)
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
    const count = TREE_CONFIG.foliageCount; // 15,000
    const yMin = TREE_CONFIG.foliageBottomY;
    const yMax = TREE_CONFIG.foliageTopY;
    const foliageHeight = yMax - yMin;
    const scatterRadius = TREE_CONFIG.scatterRadius;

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

    const trunkSpanY = TREE_CONFIG.trunkTopY - TREE_CONFIG.trunkBottomY;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;

      // Balanced density: lush bright apex while keeping all 8 scalloped tiers clearly defined down to the base
      const u = Math.random() < 0.55
        ? 1.0 - Math.sqrt(Math.random()) * 0.96
        : Math.pow(Math.random(), 0.95);
      const angle = Math.random() * Math.PI * 2.0;
      const coneR = getTieredConeRadius(u, angle);

      // 80% near outer scalloped bough shell (defines the 8-tier pine edge), 20% soft interior depth
      const isOuter = Math.random() < 0.80;
      const shell = isOuter
        ? 0.76 + 0.24 * Math.pow(Math.random(), 0.48)
        : 0.38 + 0.38 * Math.random();

      const yRaw = yMin + u * foliageHeight;
      const uTrunk = Math.max(0, Math.min(1, (yRaw - TREE_CONFIG.trunkBottomY) / trunkSpanY));
      const trunkClearance = getTrunkRadiusAt(uTrunk, angle) + 0.14;

      const r = Math.max(trunkClearance * (1.0 - u * 0.45), coneR * shell);

      // Subtle bough edge droop at outer tip of each of the 8 tiers
      const tierFrac = (u * TREE_CONFIG.foliageTiers) % 1.0;
      const droop = Math.pow(shell, 2.0) * 0.14 * (1.0 - tierFrac) * (1.0 - u * 0.55);

      const tx = Math.cos(angle) * r + (Math.random() - 0.5) * 0.05;
      const ty = yRaw - droop + (Math.random() - 0.5) * 0.06;
      const tz = Math.sin(angle) * r + (Math.random() - 0.5) * 0.05;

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

      // Brighter mint-teal (#4fd8c0) toward apex and tier tips, deeper jade (#2fa896) interior & lower boughs
      const tipBonus = (1.0 - tierFrac) * 0.28 * (isOuter ? 1.0 : 0.3);
      const brightBias = Math.min(1.0, Math.max(0.0, u * 0.58 + tipBonus + (shell - 0.55) * 0.4 + (Math.random() - 0.5) * 0.25));
      tempColor.copy(cDeep).lerp(cLight, brightBias);
      // Luminous crown near apex fading gracefully downward (no white blowout)
      const apexBoost = 0.86 + 0.24 * Math.pow(u, 1.35);
      colors[i3] = Math.min(1.0, tempColor.r * apexBoost);
      colors[i3 + 1] = Math.min(1.0, tempColor.g * apexBoost);
      colors[i3 + 2] = Math.min(1.0, tempColor.b * apexBoost);

      // Strictly crisp 1-2 px particles
      sizes[i] = 1.25 + Math.random() * 0.80;
      // Denser & brighter near apex, airy & translucent below so amber trunk & ornaments shine cleanly
      alphas[i] = (0.48 + 0.34 * Math.pow(u, 1.05)) * (0.78 + Math.random() * 0.22);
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
        uMinSize: { value: 1.05 },
        uMaxSize: { value: 2.15 },
        uIsTrunk: { value: 0.0 },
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
    const count = TREE_CONFIG.trunkCount; // 7,200 (within 6,000-8,000)
    const yMin = TREE_CONFIG.trunkBottomY;
    const yMax = TREE_CONFIG.trunkTopY;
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

      // Concentrate ~22% of trunk particles in the exposed lower trunk & flared root base
      // so the flared roots look rich, grounded, and never sparse where they meet the snow
      const u = Math.random() < 0.22
        ? Math.pow(Math.random(), 1.25) * 0.28
        : Math.pow(Math.random(), 0.78);
      const angle = Math.random() * Math.PI * 2.0;
      const maxR = getTrunkRadiusAt(u, angle);

      // 66% on outer bark ring for crisp silhouette, 34% inside core for continuous warmth
      const radialFrac = Math.random() < 0.66
        ? 0.58 + 0.42 * Math.random()
        : Math.sqrt(Math.random()) * 0.58;
      const r = maxR * radialFrac;

      const tx = Math.cos(angle) * r;
      const tz = Math.sin(angle) * r;
      let ty = yMin + u * spanY;

      // Plant flared roots cleanly onto/into the sculpted snow mound crest without clipping them all underground
      const groundAtRoot = getSnowMoundHeight(tx, tz);
      if (u < 0.16) {
        const sinkFrac = 1.0 - u / 0.16;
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
      if (u < 0.22 && pick < 0.42) {
        // Deeper bronze-amber tones at exposed base for stronger contrast over the warm snow pool
        tempColor.copy(cBronze).lerp(cAmber, Math.random() * 0.55);
      } else if (pick < 0.45) {
        tempColor.copy(cAmber).lerp(cLightGold, Math.random() * 0.35);
      } else if (pick < 0.76) {
        tempColor.copy(cLightGold).lerp(cAmber, Math.random() * 0.35);
      } else {
        tempColor.copy(cBronze).lerp(cAmber, Math.random() * 0.38);
      }

      // Rich warm wood-amber core; slightly softer luminance near apex so teal crown blends poetically around it
      const spineBoost = 0.88 + (1.0 - radialFrac) * 0.22;
      colors[i3] = Math.min(1.0, tempColor.r * spineBoost);
      colors[i3 + 1] = Math.min(1.0, tempColor.g * spineBoost);
      colors[i3 + 2] = Math.min(1.0, tempColor.b * spineBoost);

      sizes[i] = (u < 0.22 ? 1.95 : 1.72) + Math.random() * 1.0;
      const baseAlpha = (u < 0.22 ? 0.90 : 0.84) - u * 0.16;
      alphas[i] = Math.min(0.98, baseAlpha + Math.random() * 0.12);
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
        uMinSize: { value: 1.5 },
        uMaxSize: { value: 2.85 },
        uIsTrunk: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.trunkPoints = new THREE.Points(geometry, this.trunkMaterial);
    this.trunkPoints.frustumCulled = false;
    // Rendered right after translucent foliage (still depth-tested against opaque ornaments!)
    // so the amber-orange trunk stays continuously visible through the foliage from every rotation angle
    this.trunkPoints.renderOrder = 2;
    this.trunkPoints.userData.hideInBloom = true;
    this.group.add(this.trunkPoints);
  }

  _buildInstancedOrnaments() {
    // Stage 2: 170 baubles (95 red #c4141f + 75 gold #c9970f) & 35 small golden cubes
    // InstancedMesh, MeshStandardMaterial, metalness 0.6, roughness 0.3, NOT blooming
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

    // Baubles strictly in lower 3/4 (u in [0.02, 0.74]), size jitter +/-25%, near cone surface, clear of trunk
    this.redBaubleData = this._generateOrnamentData(TREE_CONFIG.redBaubleCount, 0.02, 0.74, 0.0, false);
    this.goldBaubleData = this._generateOrnamentData(TREE_CONFIG.goldBaubleCount, 0.03, 0.74, 1.35, false);

    // 35 golden cubes primarily in lower half (u in [0.02, 0.52]), random static rotation
    this.cubeData = this._generateOrnamentData(TREE_CONFIG.goldCubeCount, 0.02, 0.52, 2.5, true);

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
    const yMin = TREE_CONFIG.foliageBottomY;
    const foliageHeight = TREE_CONFIG.foliageTopY - yMin;
    const trunkSpanY = TREE_CONFIG.trunkTopY - TREE_CONFIG.trunkBottomY;
    const scatterRadius = TREE_CONFIG.scatterRadius * 0.92;

    const a = (1.0 - minU) * (1.0 - minU);
    const b = (1.0 - maxU) * (1.0 - maxU);

    for (let i = 0; i < count; i++) {
      // Cone-area-stratified height sampling for even distribution across lower 3/4 (or lower half for cubes)
      const stratT = (i + 0.5) / count;
      const u = 1.0 - Math.sqrt(Math.max(0, a - stratT * (a - b)));
      const y = yMin + u * foliageHeight;

      // Golden-angle spiral spacing prevents clumping across the trunk silhouette
      const angle = angleOffset + i * 2.399963 + (Math.random() - 0.5) * 0.24;
      const coneR = getTieredConeRadius(u, angle);

      const uTrunk = Math.max(0, Math.min(1, (y - TREE_CONFIG.trunkBottomY) / trunkSpanY));
      const minClearR = getTrunkRadiusAt(uTrunk, angle) + 0.48;
      const radius = Math.max(minClearR, coneR * (0.86 + Math.random() * 0.14));

      const treePos = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      const scatterPos = sampleGalaxyPoint(new THREE.Vector3(), scatterRadius);

      // +/-25% size jitter around nominal scale (with gentle natural shrink near upper edge of 3/4 band)
      const jitter = 0.75 + Math.random() * 0.50; // exact 1.0 +/- 0.25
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
   * Stage 2: ONE continuous thin golden spiral ribbon (#ffd85a, ~4.5 turns, thicker toward bottom).
   * Built as 32 seamlessly abutting tapered tube arcs so it is 100% continuous in TREE,
   * scatters apart cleanly in EXPLODE, and reassembles back to exact original coordinates.
   * Enabled on BLOOM_LAYER for selective bloom.
   */
  _buildTaperedSpiralRibbon() {
    const turns = TREE_CONFIG.ribbonTurns; // 4.5 turns
    const yMin = TREE_CONFIG.foliageBottomY + 0.15;
    const yMax = TREE_CONFIG.foliageTopY - 0.12;
    const spanY = yMax - yMin;
    const baseRadius = TREE_CONFIG.baseRadius;

    // Sample smooth spiral path from bottom (s=0) to top (s=1), hugging closely outside the 8-tier cone
    const sampleCount = 280;
    const curvePts = [];
    for (let i = 0; i <= sampleCount; i++) {
      const s = i / sampleCount; // 0 = bottom, 1 = top
      const angle = s * turns * Math.PI * 2.0;
      const y = yMin + s * spanY;
      const radius = baseRadius * Math.pow(1.0 - s * 0.94, 0.94) * 0.96 + 0.06;
      curvePts.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
    }

    const curve = new THREE.CatmullRomCurve3(curvePts);
    const totalRings = 256;
    const chunkCount = 32; // 32 abutting arcs (8 segments each)
    const ringsPerChunk = totalRings / chunkCount; // 8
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
      const endRing = startRing + ringsPerChunk; // inclusive: seamlessly touches next chunk at uMorph=0!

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
        const s = rIdx / totalRings; // 0 = bottom (thickest), 1 = top (thinnest)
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
        uColor: { value: new THREE.Color(COLORS.ribbonGold) }, // #ffd85a
        uMorph: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    this.ribbonMesh = new THREE.Mesh(geometry, this.ribbonMaterial);
    this.ribbonMesh.frustumCulled = false;
    // Selective bloom ONLY on ribbon & topper star
    this.ribbonMesh.layers.enable(BLOOM_LAYER);
    this.group.add(this.ribbonMesh);
  }

  /**
   * Stage 2: Elongated pale-gold diamond topper star encircled by a thin circular halo ring.
   * Enabled on BLOOM_LAYER for selective bloom.
   */
  _buildTopperStarAndHalo() {
    this.topperGroup = new THREE.Group();
    this.topperBaseY = TREE_CONFIG.foliageTopY + 0.28;
    this.topperGroup.position.set(0, this.topperBaseY, 0);

    // Pale-gold elongated diamond (unlit luminous shader/basic so it blooms evenly without blowing out)
    const diamondColor = new THREE.Color(COLORS.starPaleGold).multiplyScalar(1.32);
    this.topperMaterial = new THREE.MeshBasicMaterial({
      color: diamondColor,
      transparent: true,
      opacity: 1.0,
    });

    const diamondGeo = new THREE.OctahedronGeometry(0.22, 0);
    this.topperStar = new THREE.Mesh(diamondGeo, this.topperMaterial);
    this.topperStar.scale.set(0.54, 1.62, 0.54); // Crisp elongated vertical diamond
    this.topperStar.layers.enable(BLOOM_LAYER);
    this.topperGroup.add(this.topperStar);

    // Thin circular golden halo ring encircling the diamond
    const haloColor = new THREE.Color(COLORS.starHaloGold).multiplyScalar(1.16);
    this.haloMaterial = new THREE.MeshBasicMaterial({
      color: haloColor,
      transparent: true,
      opacity: 0.92,
    });
    this.topperHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.011, 14, 64),
      this.haloMaterial
    );
    this.topperHalo.rotation.order = 'YXZ';
    this.topperHalo.rotation.x = 0.12;
    this.topperHalo.layers.enable(BLOOM_LAYER);
    this.topperGroup.add(this.topperHalo);

    this.group.add(this.topperGroup);
  }

  _updateInstancedGroup(instancedMesh, data, morph, elapsedTime) {
    const dummy = this._dummy;

    for (let i = 0; i < data.length; i++) {
      const item = data[i];
      dummy.position.lerpVectors(item.treePos, item.scatterPos, morph);

      // Zero jitter at morph=0 except ultra-subtle breath, smooth galaxy float at morph=1
      const floatAmp = 0.008 + 0.18 * morph;
      dummy.position.y += Math.sin(elapsedTime * 1.15 + item.phase) * floatAmp;
      dummy.position.x += Math.cos(elapsedTime * 0.8 + item.phase) * floatAmp * 0.45;

      // Preserve exact static rotation in TREE, gently tumble when exploded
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

  update(elapsedTime, morph, worldRotY = 0) {
    this.foliageMaterial.uniforms.uMorph.value = morph;
    this.foliageMaterial.uniforms.uTime.value = elapsedTime;

    this.trunkMaterial.uniforms.uMorph.value = morph;
    this.trunkMaterial.uniforms.uTime.value = elapsedTime;

    this.ribbonMaterial.uniforms.uMorph.value = morph;
    this.ribbonMaterial.uniforms.uTime.value = elapsedTime;

    // Topper drifts gracefully upward-outward during EXPLODE and returns cleanly in TREE
    const topperFade = Math.max(0.0, 1.0 - morph * 1.35);
    this.topperMaterial.opacity = topperFade;
    this.haloMaterial.opacity = topperFade * 0.92;
    this.topperGroup.visible = topperFade > 0.01;
    this.topperGroup.position.set(
      Math.sin(elapsedTime * 0.5) * morph * 0.6,
      this.topperBaseY + morph * 1.5 + Math.sin(elapsedTime * 1.6) * 0.025,
      -morph * 0.8
    );
    this.topperStar.rotation.y = elapsedTime * 0.55;
    // Counter-rotate halo Y so the thin circular ring always reads cleanly circular around the diamond from any rotation angle
    this.topperHalo.rotation.set(0.12, -worldRotY, elapsedTime * 0.35);

    this._updateInstancedGroup(this.redBaubles, this.redBaubleData, morph, elapsedTime);
    this._updateInstancedGroup(this.goldBaubles, this.goldBaubleData, morph, elapsedTime);
    this._updateInstancedGroup(this.goldCubes, this.cubeData, morph, elapsedTime);
  }
}
