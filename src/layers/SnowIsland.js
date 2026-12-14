import * as THREE from 'three';
import { COLORS, SNOW_CONFIG, snow, tree } from '../config.js';

const ISLAND_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ISLAND_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uLitColor;
  uniform vec3 uShadowColor;
  uniform vec3 uEdgeDarkColor;
  uniform vec3 uSnowEdgeTint;
  uniform vec3 uWarmGlow;
  uniform float uIslandRadius;
  uniform float uSnowBlend;
  uniform float uExplode;
  uniform float uGroundBaseY;

  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec2 p = vLocalPos.xz;
    float dist = length(p);
    float ang = atan(p.y, p.x);

    // Organic asymmetric rounded island contour (clearly readable as it rotates 360 deg)
    float asymEdge =
      0.26 * sin(ang * 2.0 + 0.5) +
      0.18 * cos(ang * 3.0 - 0.8) +
      0.10 * sin(ang * 5.0 + 1.2);
    float effectiveR = uIslandRadius + asymEdge;
    float radialNorm = clamp(dist / effectiveR, 0.0, 1.0);

    // World-space moonlight shading so asymmetric snow hills catch shifting light & shadow as island turns
    vec3 N = normalize(vWorldNormal);
    vec3 moonDir = normalize(vec3(-0.78, 0.42, 0.46));
    float ndl = dot(N, moonDir);
    float heightRel = clamp((vLocalPos.y - uGroundBaseY) * 1.15, -0.35, 0.85);

    float slopeLit = smoothstep(0.24, 0.64, ndl);
    float crestLift = smoothstep(-0.08, 0.68, heightRel) * 0.26;
    float litFactor = pow(clamp(slopeLit * 0.78 + crestLift, 0.0, 1.0), 1.55);

    vec3 litNocturnal = uLitColor * mix(0.24, 0.29, uSnowBlend);
    vec3 shadowTone = uShadowColor * mix(0.46, 0.54, uSnowBlend);
    vec3 snowCol = mix(shadowTone, litNocturnal, litFactor);

    // Soft tree canopy contact shadow beneath outer foliage ring (keeps lower teal needles crisp)
    float canopyShade = smoothstep(3.85, 1.35, dist) * smoothstep(0.55, 1.55, dist) * (1.0 - uExplode * 0.8);
    snowCol = mix(snowCol, shadowTone * 0.40, canopyShade * 0.64);

    // Deepen rear side behind tree relative to viewer so lower foliage never washes out over bright snow
    float behindTree = smoothstep(0.6, -3.2, vWorldPos.z) * (1.0 - smoothstep(2.4, 4.8, abs(vLocalPos.x)));
    snowCol = mix(snowCol, uEdgeDarkColor, behindTree * 0.52 * (1.0 - uExplode * 0.7) * (1.0 - uSnowBlend * 0.65));

    // Cozy warm golden glow right around the trunk center, fading smoothly outward
    float tightCore = exp(-(dist * dist) / 1.75);
    float softSpill = exp(-(dist * dist) / 6.2);
    float warmMask = (tightCore * 0.85 + softSpill * 0.28) * (1.0 - uExplode * 0.55);
    snowCol = mix(snowCol, uWarmGlow * 0.32, clamp(warmMask * 0.76, 0.0, 0.76));
    snowCol += uWarmGlow * tightCore * (1.0 - uExplode * 0.55) * 0.075;

    // Rounded bevel darkening in TREE; seamlessly feather outer island into the wide snow plain in SNOW
    vec3 darkPerimeter = mix(uEdgeDarkColor, uSnowEdgeTint, uSnowBlend);
    float rimFade = smoothstep(0.62, 0.98, radialNorm);
    snowCol = mix(snowCol, darkPerimeter, rimFade * (1.0 - uSnowBlend * 0.85));

    snowCol = min(snowCol, vec3(0.32));
    float treeAlpha = 1.0 - smoothstep(0.68, 0.995, radialNorm);
    // In SNOW, feather the island smoothly from inner base glow outward so zero sharp seam appears on the wide plain
    float snowAlpha = 1.0 - smoothstep(0.18, 0.72, radialNorm);
    float alpha = mix(treeAlpha, snowAlpha * 0.85, uSnowBlend);

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(snowCol, alpha);
  }
`;

const ISLAND_GRANULE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aRadial;
  attribute float aAlpha;

  uniform float uPixelRatio;

  varying float vRadial;
  varying float vAlpha;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vRadial = aRadial;
    vAlpha = aAlpha;

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    gl_PointSize = clamp(aSize * distScale, 1.0, 2.2) * uPixelRatio;
  }
`;

const ISLAND_GRANULE_FRAGMENT = /* glsl */ `
  uniform vec3 uLitColor;
  uniform vec3 uShadowColor;

  varying float vRadial;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.08, dist);
    float edgeFade = 1.0 - smoothstep(0.62, 0.96, vRadial);
    vec3 col = mix(uLitColor * 0.44, uShadowColor * 0.65, smoothstep(0.15, 0.85, vRadial));

    gl_FragColor = vec4(col, soft * edgeFade * vAlpha);
  }
`;

const ISLAND_SPARKLE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aTint;

  uniform float uTime;
  uniform float uPixelRatio;

  varying float vPulse;
  varying float vTint;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float wave = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
    vPulse = pow(wave, 4.2);
    vTint = aTint;

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    gl_PointSize = clamp(aSize * distScale * (0.75 + 0.55 * vPulse), 1.6, 4.0) * uPixelRatio;
  }
`;

const ISLAND_SPARKLE_FRAGMENT = /* glsl */ `
  varying float vPulse;
  varying float vTint;

  void main() {
    if (vPulse < 0.025) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;

    float core = smoothstep(0.44, 0.0, dist);
    float crossHint = max(
      smoothstep(0.12, 0.0, abs(uv.x)) * smoothstep(0.45, 0.0, abs(uv.y)),
      smoothstep(0.12, 0.0, abs(uv.y)) * smoothstep(0.45, 0.0, abs(uv.x))
    );
    float shape = max(core * core, crossHint * 0.45);
    vec3 glintColor = mix(vec3(0.90, 0.95, 1.0), vec3(0.98, 0.90, 0.74), vTint);
    gl_FragColor = vec4(glintColor * 0.92, shape * vPulse * 0.92);
  }
`;

/**
 * Island radius = ~30% wider than tree foliage base (`tree.baseRadius * 1.30`).
 */
export const ISLAND_RADIUS = tree.baseRadius * 1.30; // ~4.212

/**
 * Asymmetric undulating surface elevation in island-local coordinates (x, z).
 * Anchored at exact y = -3.56 at (0, 0) so the untouched ChristmasTree's flared trunk
 * sits embedded cleanly into the center of the island with zero gap during 360-deg rotation.
 */
function rawIslandRelief(x, z) {
  const r2 = x * x + z * z;
  const r = Math.sqrt(r2);

  // Soft snow pillow piled right around trunk center (0, 0) so trunk embeds cleanly with zero gap
  const centerPillow = 0.34 * Math.exp(-r2 / 2.2);

  // Deliberately asymmetric mini-drifts & shallow pocket so 360-deg rotation is clearly visible
  const driftA = 0.30 * Math.exp(-(((x - 1.95) * (x - 1.95)) / 1.9 + ((z - 0.85) * (z - 0.85)) / 1.7));
  const driftB = 0.26 * Math.exp(-(((x + 1.85) * (x + 1.85)) / 2.1 + ((z + 1.35) * (z + 1.35)) / 1.8));
  const driftC = 0.22 * Math.exp(-(((x + 0.55) * (x + 0.55)) / 1.8 + ((z - 2.25) * (z - 2.25)) / 1.5));
  const pocket = -0.15 * Math.exp(-(((x + 1.55) * (x + 1.55)) / 1.4 + ((z - 1.35) * (z - 1.35)) / 1.3));
  const ripples = (0.045 * Math.sin(x * 1.05 + z * 0.6) + 0.035 * Math.cos(x * 0.7 - z * 1.15)) * Math.exp(-r2 / 14.0);

  // Gentle rounded pillow slope dropping smoothly down around outer island rim
  const rimT = Math.max(0, Math.min(1, (r - ISLAND_RADIUS * 0.62) / (ISLAND_RADIUS * 0.42)));
  const rimBevel = -0.26 * rimT * rimT;

  return centerPillow + driftA + driftB + driftC + pocket + ripples + rimBevel;
}

const ISLAND_CENTER_BIAS = rawIslandRelief(0, 0) - 0.34;

export function getIslandHeight(x = 0, z = 0) {
  const r2 = x * x + z * z;
  return SNOW_CONFIG.groundY + rawIslandRelief(x, z) - ISLAND_CENTER_BIAS * Math.exp(-r2 / 4.5);
}

/**
 * Compact asymmetric snow island rotating inside `islandGroup` together with
 * the untouched ChristmasTree, snow-embedded gifts, and ground frost sparkles.
 * Strictly non-blooming; merges smoothly into the wide SNOW landscape.
 */
export class SnowIsland {
  constructor() {
    this.group = new THREE.Group();
    this.radius = ISLAND_RADIUS;

    this._buildIslandMesh();
    this._buildIslandGranules();
    this._buildIslandSparkles();
    this._buildIslandGifts();
  }

  _buildIslandMesh() {
    const radialSegments = 88;
    const rings = 36;
    const maxR = this.radius * 1.12;

    const positions = [];
    const indices = [];

    positions.push(0, getIslandHeight(0, 0), 0);

    for (let rIdx = 1; rIdx <= rings; rIdx++) {
      const t = rIdx / rings;
      const r = maxR * Math.pow(t, 1.12);
      for (let s = 0; s < radialSegments; s++) {
        const ang = (s / radialSegments) * Math.PI * 2.0;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        positions.push(x, getIslandHeight(x, z), z);
      }
    }

    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      indices.push(0, 1 + next, 1 + s);
    }

    for (let rIdx = 1; rIdx < rings; rIdx++) {
      const ringStart = 1 + (rIdx - 1) * radialSegments;
      const nextRingStart = 1 + rIdx * radialSegments;
      for (let s = 0; s < radialSegments; s++) {
        const next = (s + 1) % radialSegments;
        const a = ringStart + s;
        const b = ringStart + next;
        const c = nextRingStart + s;
        const d = nextRingStart + next;
        indices.push(a, b, d);
        indices.push(a, d, c);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    this.islandMaterial = new THREE.ShaderMaterial({
      vertexShader: ISLAND_VERTEX_SHADER,
      fragmentShader: ISLAND_FRAGMENT_SHADER,
      uniforms: {
        uLitColor: { value: new THREE.Color(COLORS.snowLit) },
        uShadowColor: { value: new THREE.Color(COLORS.snowShadow) },
        uEdgeDarkColor: { value: new THREE.Color(0x091124) },
        uSnowEdgeTint: { value: new THREE.Color(0x162442) },
        uWarmGlow: { value: new THREE.Color(COLORS.snowWarmGlow) },
        uIslandRadius: { value: this.radius },
        uSnowBlend: { value: 0 },
        uExplode: { value: 0 },
        uGroundBaseY: { value: SNOW_CONFIG.groundY },
      },
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
    });

    this.islandMesh = new THREE.Mesh(geometry, this.islandMaterial);
    this.islandMesh.renderOrder = 1;
    this.islandMesh.userData.hideInBloom = true;
    this.group.add(this.islandMesh);
  }

  _buildIslandGranules() {
    const count = 4200;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const radials = new Float32Array(count);
    const alphas = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const normR = Math.pow(Math.random(), 0.72);
      const ang = Math.random() * Math.PI * 2.0;
      const asym =
        0.24 * Math.sin(ang * 2.0 + 0.5) +
        0.16 * Math.cos(ang * 3.0 - 0.8);
      const r = 0.25 + normR * (this.radius * 0.94 + asym);

      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getIslandHeight(x, z) + 0.015 + Math.random() * 0.024;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.0 + (1.0 - normR) * 0.7 + Math.random() * 0.4;
      radials[i] = normR;
      alphas[i] = (0.28 + (1.0 - normR) * 0.28) * (0.75 + Math.random() * 0.25);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    this.granuleMaterial = new THREE.ShaderMaterial({
      vertexShader: ISLAND_GRANULE_VERTEX,
      fragmentShader: ISLAND_GRANULE_FRAGMENT,
      uniforms: {
        uLitColor: { value: new THREE.Color(COLORS.snowLit) },
        uShadowColor: { value: new THREE.Color(COLORS.snowShadow) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.granules = new THREE.Points(geo, this.granuleMaterial);
    this.granules.frustumCulled = false;
    this.granules.renderOrder = 1;
    this.granules.userData.hideInBloom = true;
    this.group.add(this.granules);
  }

  _buildIslandSparkles() {
    const count = snow.sparkleCount;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const tints = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const normR = Math.pow(Math.random(), 0.65);
      const ang = Math.random() * Math.PI * 2.0;
      const r = 0.45 + normR * (this.radius * 0.88);
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getIslandHeight(x, z) + 0.032;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.65 + Math.random() * 1.45;
      phases[i] = Math.random() * Math.PI * 2.0;
      speeds[i] = 0.35 + Math.random() * 0.52;
      tints[i] = Math.exp(-(r * r) / 7.5) * 0.78;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));

    this.sparkleMaterial = new THREE.ShaderMaterial({
      vertexShader: ISLAND_SPARKLE_VERTEX,
      fragmentShader: ISLAND_SPARKLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.sparkles = new THREE.Points(geo, this.sparkleMaterial);
    this.sparkles.frustumCulled = false;
    this.sparkles.renderOrder = 2;
    this.sparkles.userData.hideInBloom = true;
    this.group.add(this.sparkles);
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

    // 5 small handcrafted gifts (gold, warm brown, cream) distributed around the island,
    // kept at r = 1.15..1.65 so NONE cover the central trunk and NONE touch the bottom click prompt while rotating 360 deg
    const giftSpecs = [
      { x: -1.16, z: 0.96, w: 0.36, h: 0.29, d: 0.34, color: 0x6b4126, ribbon: goldRibbonMat, rotY: 0.44, tiltX: 0.04, tiltZ: -0.05 },
      { x: -0.72, z: 1.24, w: 0.28, h: 0.33, d: 0.28, color: 0xeee4cf, ribbon: goldRibbonMat, rotY: -0.38, tiltX: -0.03, tiltZ: 0.04 },
      { x: 1.14, z: 1.04, w: 0.35, h: 0.26, d: 0.33, color: 0xd2a442, ribbon: creamRibbonMat, rotY: 0.62, tiltX: 0.04, tiltZ: 0.04 },
      { x: 1.52, z: -0.68, w: 0.33, h: 0.31, d: 0.31, color: 0xe9dec8, ribbon: goldRibbonMat, rotY: -0.72, tiltX: -0.04, tiltZ: -0.04 },
      { x: -1.38, z: -0.92, w: 0.38, h: 0.26, d: 0.34, color: 0x5c3720, ribbon: goldRibbonMat, rotY: 0.95, tiltX: 0.03, tiltZ: 0.05 },
    ];

    const bowLoopGeo = new THREE.TorusGeometry(0.052, 0.014, 8, 18);
    const knotGeo = new THREE.SphereGeometry(0.025, 10, 8);
    const tailGeo = new THREE.BoxGeometry(0.022, 0.008, 0.088);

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

      const snowY = getIslandHeight(g.x, g.z);
      boxGroup.position.set(g.x, snowY - g.h * 0.22, g.z);
      boxGroup.rotation.set(g.tiltX, g.rotY, g.tiltZ);
      this.giftsGroup.add(boxGroup);
    }

    this.group.add(this.giftsGroup);
  }

  onResize() {
    const pr = Math.min(window.devicePixelRatio, 2);
    this.granuleMaterial.uniforms.uPixelRatio.value = pr;
    this.sparkleMaterial.uniforms.uPixelRatio.value = pr;
  }

  update(elapsedTime, snowBlend = 0, explodeProgress = 0) {
    this.islandMaterial.uniforms.uSnowBlend.value = snowBlend;
    this.islandMaterial.uniforms.uExplode.value = explodeProgress;
    // Turn off depthWrite on the feathered island overlay during SNOW so it blends seamlessly over the wide snow plain
    this.islandMaterial.depthWrite = snowBlend < 0.35;
    this.sparkleMaterial.uniforms.uTime.value = elapsedTime;
    this.giftsGroup.visible = Boolean(snow.gifts);
  }
}
