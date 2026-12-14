import * as THREE from 'three';
import { COLORS, SNOW_CONFIG, snow } from '../config.js';
import { getSnowMoundHeight } from '../core/SceneManager.js';

const MOUND_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const MOUND_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uLitColor;
  uniform vec3 uShadowColor;
  uniform vec3 uEdgeDarkColor;
  uniform vec3 uSnowEdgeTint;
  uniform vec3 uWarmGlow;
  uniform float uMoundRadius;
  uniform float uSnowBlend;
  uniform float uExplode;
  uniform float uGlowCenterX;
  uniform float uGroundBaseY;

  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec2 p = vWorldPos.xz;
    float dist = length(p);
    float ang = atan(p.y, p.x);

    // Organic snowbank perimeter melting invisibly into the dark night backdrop (no hard horizon)
    float edgeWave = 0.68 * sin(ang * 3.0 + 0.55) + 0.40 * cos(ang * 5.0 - 1.15);
    float radialNorm = clamp((dist + edgeWave) / (uMoundRadius * 0.90), 0.0, 1.0);

    // Low grazing moonlight across the sculpted snowdrifts (calibrated for Linear -> ACES -> sRGB):
    // Moonlit crests -> crisp nocturnal #dce6f5, leeward slopes & hollows -> vivid blue-violet #3a4a6b
    vec3 N = normalize(vNormal);
    vec3 moonDir = normalize(vec3(-0.82, 0.36, 0.44));
    float ndl = dot(N, moonDir);
    float heightRel = clamp((vWorldPos.y - uGroundBaseY) * 0.95, -0.35, 0.85);

    // Non-linear perceptual blend keeps valleys rich blue-violet #3a4a6b while crests catch silvery #dce6f5
    float slopeLit = smoothstep(0.25, 0.62, ndl);
    float crestLift = smoothstep(-0.10, 0.72, heightRel) * 0.28;
    float litFactor = pow(clamp(slopeLit * 0.76 + crestLift, 0.0, 1.0), 1.65);

    // Calibrated linear nocturnal luminance so #dce6f5 crests read clearly as moonlit snow
    // while keeping lower teal foliage, ornaments, footprints & 150 sparkles high-contrast
    vec3 litNocturnal = uLitColor * mix(0.24, 0.30, uSnowBlend);
    vec3 shadowTone = uShadowColor * mix(0.46, 0.56, uSnowBlend);
    vec3 snowCol = mix(shadowTone, litNocturnal, litFactor);

    // 1. Soft cool tree-canopy contact shadow directly under the wide lower pine skirt
    float distGlow = length(p - vec2(uGlowCenterX, 0.0));
    float canopyShade = smoothstep(4.2, 1.35, distGlow) * smoothstep(0.65, 1.65, distGlow) * (1.0 - uExplode * 0.8);
    snowCol = mix(snowCol, shadowTone * 0.36, canopyShade * 0.68);

    // 2. Deepen background snow slopes directly BEHIND the lower foliage (z < -0.3)
    //    so bottom teal needles sit cleanly over dark nocturnal depth while foreground snow stays bright & sculpted
    float behindTree = smoothstep(0.6, -3.4, vWorldPos.z) * (1.0 - smoothstep(2.4, 5.6, abs(vWorldPos.x - uGlowCenterX)));
    snowCol = mix(snowCol, uEdgeDarkColor * 0.95, behindTree * 0.76 * (1.0 - uExplode * 0.7));

    // 3. Warm golden glow cast downward from the tree: richest right at trunk base, fading softly outward
    float tightCore = exp(-(distGlow * distGlow) / 1.75);
    float softSpill = exp(-(distGlow * distGlow) / 6.8);
    float warmMask = (tightCore * 0.88 + softSpill * 0.30) * (1.0 - uExplode * 0.55);
    snowCol = mix(snowCol, uWarmGlow * 0.32, clamp(warmMask * 0.78, 0.0, 0.78));
    snowCol += uWarmGlow * tightCore * (1.0 - uExplode * 0.55) * 0.075;

    // Fade outer edge smoothly into the dark night backdrop (zero hard horizon line)
    vec3 darkPerimeter = mix(uEdgeDarkColor, uSnowEdgeTint, uSnowBlend);
    float rimFade = smoothstep(0.38, 0.88, radialNorm);
    snowCol = mix(snowCol, darkPerimeter, rimFade * 0.90);

    // Strictly dimmer than the topper star & zero bloom
    snowCol = min(snowCol, vec3(0.32));
    float alpha = 1.0 - smoothstep(0.44, 0.93, radialNorm);

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(snowCol, alpha);
  }
`;

const GROUND_PARTICLE_VERTEX = /* glsl */ `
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

const GROUND_PARTICLE_FRAGMENT = /* glsl */ `
  uniform vec3 uLitColor;
  uniform vec3 uShadowColor;

  varying float vRadial;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.08, dist);
    float edgeFade = 1.0 - smoothstep(0.40, 0.90, vRadial);
    vec3 col = mix(uLitColor * 0.44, uShadowColor * 0.65, smoothstep(0.14, 0.78, vRadial));

    gl_FragColor = vec4(col, soft * edgeFade * vAlpha);
  }
`;

const SPARKLE_VERTEX = /* glsl */ `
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

    // Slow staggered twinkle: crisp frost-crystal glints rising and fading out of phase
    float wave = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
    vPulse = pow(wave, 4.2);
    vTint = aTint;

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    gl_PointSize = clamp(aSize * distScale * (0.75 + 0.55 * vPulse), 1.6, 4.2) * uPixelRatio;
  }
`;

const SPARKLE_FRAGMENT = /* glsl */ `
  varying float vPulse;
  varying float vTint;

  void main() {
    if (vPulse < 0.025) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;

    // Subtle crisp snow-crystal glint (dimmer than topper star, zero bloom)
    float core = smoothstep(0.44, 0.0, dist);
    float crossHint = max(
      smoothstep(0.12, 0.0, abs(uv.x)) * smoothstep(0.45, 0.0, abs(uv.y)),
      smoothstep(0.12, 0.0, abs(uv.y)) * smoothstep(0.45, 0.0, abs(uv.x))
    );
    float shape = max(core * core, crossHint * 0.45);
    vec3 glintColor = mix(vec3(0.90, 0.95, 1.0), vec3(0.98, 0.90, 0.74), vTint);
    gl_FragColor = vec4(glintColor * 0.92, shape * vPulse * 0.94);
  }
`;

const FOOTPRINT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FOOTPRINT_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    // Soft boot-print silhouette: slight forefoot oval + smaller heel oval pressed into snow
    vec2 p = vUv * 2.0 - 1.0;
    vec2 fore = (p - vec2(0.0, 0.24)) / vec2(0.62, 0.52);
    vec2 heel = (p - vec2(0.0, -0.44)) / vec2(0.46, 0.36);

    float dFore = length(fore);
    float dHeel = length(heel);
    float d = min(dFore, dHeel);
    if (d > 1.15) discard;

    // Soft pressed blue-violet shadow interior + whisper of moonlit compressed snow rim
    float indent = smoothstep(1.0, 0.18, d);
    float rim = smoothstep(1.12, 0.92, d) * smoothstep(0.68, 0.95, d) * smoothstep(-0.4, 0.5, p.y - p.x * 0.3);

    vec3 shadowCol = vec3(0.025, 0.042, 0.085);
    vec3 rimCol = vec3(0.32, 0.38, 0.48);
    vec3 col = mix(shadowCol, rimCol, rim * 0.55);
    float alpha = (indent * 0.84 + rim * 0.32) * uOpacity;

    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const SNOW_FLAKE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aFeather;

  uniform float uPixelRatio;
  uniform float uSnowBoost;

  varying float vAlpha;
  varying float vFeather;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec4 mvPosition = viewMatrix * worldPos;
    gl_Position = projectionMatrix * mvPosition;

    float inTitleBand = smoothstep(3.1, 4.7, worldPos.y) * (1.0 - smoothstep(2.4, 6.2, abs(worldPos.x)));
    float titleMask = 1.0 - inTitleBand * 0.72;

    float closeCenter = smoothstep(1.8, 3.8, worldPos.z) * (1.0 - smoothstep(1.1, 2.8, abs(worldPos.x))) * smoothstep(-3.0, 2.5, worldPos.y);
    float treeMask = 1.0 - closeCenter * 0.55;

    vAlpha = aAlpha * titleMask * treeMask * mix(1.0, 1.18, uSnowBoost);
    vFeather = aFeather;

    gl_PointSize = aSize * uPixelRatio;
  }
`;

const SNOW_FLAKE_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying float vFeather;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.5 - vFeather, dist);
    gl_FragColor = vec4(vec3(0.82, 0.89, 0.95), soft * vAlpha);
  }
`;

function computeSurfaceNormal(x, z, out = new THREE.Vector3()) {
  const eps = 0.08;
  const hL = getSnowMoundHeight(x - eps, z);
  const hR = getSnowMoundHeight(x + eps, z);
  const hD = getSnowMoundHeight(x, z - eps);
  const hU = getSnowMoundHeight(x, z + eps);
  return out.set(hL - hR, 2.0 * eps, hD - hU).normalize();
}

/**
 * Sculpted Volumetric Snow Ground + 150 Sparkles + Faint Footprints + 3 Snow-Nestled Gifts
 * + 3-Layer Falling Snow (strictly non-blooming, shared across TREE/EXPLODE/PHOTO/SNOW).
 */
export class SnowSystem {
  constructor() {
    this.group = new THREE.Group();

    this.reducedMotion = false;
    this._setupReducedMotionListener();

    this._buildSnowMoundMesh();
    this._buildSnowSurfaceParticles();
    this._buildSnowSurfaceSparkles();
    this._buildFootprintTrail();
    this._buildSnowGifts();
    this._buildFallingSnow();
    this._applyReducedMotion();
  }

  _setupReducedMotionListener() {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    this._motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = Boolean(this._motionQuery.matches);
    this._onMotionChange = (e) => {
      this.reducedMotion = Boolean(e.matches);
      this._applyReducedMotion();
    };
    if (this._motionQuery.addEventListener) {
      this._motionQuery.addEventListener('change', this._onMotionChange);
    }
  }

  _applyReducedMotion() {
    if (!this.snowGeometry) return;
    const total = this.flakeCount;
    const activeCount = this.reducedMotion ? Math.max(120, Math.round(total * 0.35)) : total;
    this.snowGeometry.setDrawRange(0, activeCount);
  }

  _buildSnowMoundMesh() {
    // High-resolution polar grid so sculpted snowdrifts & concave valleys shade smoothly
    const radialSegments = 96;
    const rings = 48;
    const maxR = SNOW_CONFIG.moundRadius;

    const positions = [];
    const indices = [];

    positions.push(0, getSnowMoundHeight(0, 0), 0);

    for (let rIdx = 1; rIdx <= rings; rIdx++) {
      const t = rIdx / rings;
      const r = maxR * Math.pow(t, 1.18);
      for (let s = 0; s < radialSegments; s++) {
        const ang = (s / radialSegments) * Math.PI * 2.0;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        const y = getSnowMoundHeight(x, z);
        positions.push(x, y, z);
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

    this.moundMaterial = new THREE.ShaderMaterial({
      vertexShader: MOUND_VERTEX_SHADER,
      fragmentShader: MOUND_FRAGMENT_SHADER,
      uniforms: {
        uLitColor: { value: new THREE.Color(COLORS.snowLit) },          // #dce6f5
        uShadowColor: { value: new THREE.Color(COLORS.snowShadow) },    // #3a4a6b
        uEdgeDarkColor: { value: new THREE.Color(0x091a24) },
        uSnowEdgeTint: { value: new THREE.Color(0x0b1a42) },
        uWarmGlow: { value: new THREE.Color(COLORS.snowWarmGlow) },     // #ffd9a0
        uMoundRadius: { value: maxR },
        uSnowBlend: { value: 0 },
        uExplode: { value: 0 },
        uGlowCenterX: { value: 0 },
        uGroundBaseY: { value: SNOW_CONFIG.groundY },
      },
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
    });

    this.moundMesh = new THREE.Mesh(geometry, this.moundMaterial);
    this.moundMesh.renderOrder = 0;
    this.moundMesh.userData.hideInBloom = true;
    this.group.add(this.moundMesh);
  }

  _buildSnowSurfaceParticles() {
    const count = SNOW_CONFIG.groundParticleCount; // 8,000 fine snow grains
    const maxR = SNOW_CONFIG.moundRadius * 0.88;

    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const radials = new Float32Array(count);
    const alphas = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const normR = Math.pow(Math.random(), 0.78);
      const r = 0.22 + normR * maxR;
      const angle = Math.random() * Math.PI * 2.0;

      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = getSnowMoundHeight(x, z) + 0.015 + Math.random() * 0.025;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.0 + (1.0 - normR) * 0.75 + Math.random() * 0.42;
      radials[i] = normR;
      alphas[i] = (0.28 + (1.0 - normR) * 0.30) * (0.75 + Math.random() * 0.25);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    this.groundParticleMaterial = new THREE.ShaderMaterial({
      vertexShader: GROUND_PARTICLE_VERTEX,
      fragmentShader: GROUND_PARTICLE_FRAGMENT,
      uniforms: {
        uLitColor: { value: new THREE.Color(COLORS.snowLit) },
        uShadowColor: { value: new THREE.Color(COLORS.snowShadow) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.groundParticles = new THREE.Points(geo, this.groundParticleMaterial);
    this.groundParticles.frustumCulled = false;
    this.groundParticles.renderOrder = 1;
    this.groundParticles.userData.hideInBloom = true;
    this.group.add(this.groundParticles);
  }

  _buildSnowSurfaceSparkles() {
    // ~150 delicate slow-twinkling out-of-phase glints across the sculpted snow
    const count = snow.sparkleCount;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const tints = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const r = 0.55 + Math.pow(Math.random(), 0.72) * 7.8;
      const angle = Math.random() * Math.PI * 2.0;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = getSnowMoundHeight(x, z) + 0.032;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.65 + Math.random() * 1.45;
      phases[i] = Math.random() * Math.PI * 2.0;
      speeds[i] = 0.35 + Math.random() * 0.52;
      // Subtle warm sparkle tint closer to the tree's golden glow, cool crystal white outside
      tints[i] = Math.exp(-(r * r) / 9.0) * 0.75;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));

    this.sparkleMaterial = new THREE.ShaderMaterial({
      vertexShader: SPARKLE_VERTEX,
      fragmentShader: SPARKLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.surfaceSparkles = new THREE.Points(geo, this.sparkleMaterial);
    this.surfaceSparkles.frustumCulled = false;
    this.surfaceSparkles.renderOrder = 2;
    this.surfaceSparkles.userData.hideInBloom = true;
    this.group.add(this.surfaceSparkles);
  }

  /**
   * Subtle trail of small, faint footprints curving from the left snowy edge to the base
   * of the tree/gifts, evoking the gift-giver having just stopped by.
   * Controlled by `snow.footprints` in config.js.
   */
  _buildFootprintTrail() {
    this.footprintsGroup = new THREE.Group();
    this.footprintsGroup.visible = Boolean(snow.footprints);

    // Graceful S-curve across the left moonlit snowdrifts cleanly ABOVE the bottom-left dock, leading right to the gifts
    const trailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-5.8, 0, 0.85),
      new THREE.Vector3(-4.35, 0, 1.18),
      new THREE.Vector3(-2.95, 0, 1.32),
      new THREE.Vector3(-1.85, 0, 1.18),
      new THREE.Vector3(-1.18, 0, 1.02),
    ]);

    const printGeo = new THREE.PlaneGeometry(0.19, 0.31);
    const stepCount = 14;
    const surfaceN = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const basis = new THREE.Matrix4();

    for (let i = 0; i < stepCount; i++) {
      const t = i / (stepCount - 1);
      const pt = trailCurve.getPointAt(t);
      const tangent = trailCurve.getTangentAt(t);
      tangent.y = 0;
      tangent.normalize();

      // Alternating left/right footsteps slightly offset from path centerline
      const side = i % 2 === 0 ? -1 : 1;
      const perpX = -tangent.z;
      const perpZ = tangent.x;
      const x = pt.x + perpX * side * 0.13;
      const z = pt.z + perpZ * side * 0.13;
      const y = getSnowMoundHeight(x, z) + 0.022;

      computeSurfaceNormal(x, z, surfaceN);
      const splay = side * 0.13;
      const cosS = Math.cos(splay);
      const sinS = Math.sin(splay);
      forward
        .set(tangent.x * cosS - tangent.z * sinS, 0, tangent.x * sinS + tangent.z * cosS)
        .addScaledVector(surfaceN, -surfaceN.dot(tangent))
        .normalize();
      right.crossVectors(forward, surfaceN).normalize();
      forward.crossVectors(surfaceN, right).normalize();

      basis.makeBasis(right, forward, surfaceN);

      // Gentle faint trail emerging softly from the left edge toward the gifts at the trunk
      const fadeIn = Math.min(1.0, (t + 0.12) / 0.36);
      const opacity = (0.42 + 0.24 * fadeIn) * (i === stepCount - 1 ? 0.85 : 1.0);

      const mat = new THREE.ShaderMaterial({
        vertexShader: FOOTPRINT_VERTEX,
        fragmentShader: FOOTPRINT_FRAGMENT,
        uniforms: {
          uOpacity: { value: opacity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });

      const mesh = new THREE.Mesh(printGeo, mat);
      mesh.position.set(x, y, z);
      mesh.quaternion.setFromRotationMatrix(basis);
      mesh.renderOrder = 2;
      mesh.userData.hideInBloom = true;
      this.footprintsGroup.add(mesh);
    }

    this.group.add(this.footprintsGroup);
  }

  /**
   * 3 small handcrafted burgundy & cream gift boxes tied with golden bows,
   * resting slightly sunk into the sculpted snow near the tree base.
   * Controlled by `snow.gifts` in config.js (never blooms).
   */
  _buildSnowGifts() {
    this.giftsGroup = new THREE.Group();
    this.giftsGroup.visible = Boolean(snow.gifts);

    const ribbonMat = new THREE.MeshStandardMaterial({
      color: COLORS.giftRibbonGold,
      metalness: 0.52,
      roughness: 0.34,
    });

    const giftSpecs = [
      // Gift 1: Burgundy square box nestled right by the front-left trunk base (where footprint trail ends)
      { x: -0.86, z: 0.98, w: 0.40, h: 0.32, d: 0.38, color: COLORS.giftBurgundy, rotY: 0.42, tiltX: 0.05, tiltZ: -0.06 },
      // Gift 2: Warm cream taller gift nestled right beside Gift 1 in the warm base glow
      { x: -0.36, z: 1.24, w: 0.30, h: 0.36, d: 0.30, color: COLORS.giftCream, rotY: -0.46, tiltX: -0.04, tiltZ: 0.05 },
      // Gift 3: Deep burgundy cozy box resting slightly sunk in snow on the front-right side of base
      { x: 0.96, z: 1.06, w: 0.36, h: 0.26, d: 0.34, color: COLORS.giftBurgundyDeep, rotY: 0.62, tiltX: 0.04, tiltZ: 0.05 },
    ];

    const bowLoopGeo = new THREE.TorusGeometry(0.055, 0.015, 8, 18);
    const knotGeo = new THREE.SphereGeometry(0.026, 10, 8);
    const tailGeo = new THREE.BoxGeometry(0.022, 0.008, 0.09);

    for (const g of giftSpecs) {
      const boxGroup = new THREE.Group();
      const boxMat = new THREE.MeshStandardMaterial({
        color: g.color,
        roughness: 0.68,
        metalness: 0.05,
      });

      // Main wrapped body
      const body = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), boxMat);
      body.position.y = g.h * 0.5;
      boxGroup.add(body);

      // Subtle overlapping gift lid for authentic silhouette
      const lidH = g.h * 0.22;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(g.w * 1.05, lidH, g.d * 1.05), boxMat);
      lid.position.y = g.h - lidH * 0.38;
      boxGroup.add(lid);

      // Crisp golden ribbon bands wrapping across X and Z axes
      const bandThickness = 0.042;
      const bandX = new THREE.Mesh(
        new THREE.BoxGeometry(g.w * 1.07, g.h + 0.015, bandThickness),
        ribbonMat
      );
      bandX.position.y = g.h * 0.5 + 0.004;

      const bandZ = new THREE.Mesh(
        new THREE.BoxGeometry(bandThickness, g.h + 0.015, g.d * 1.07),
        ribbonMat
      );
      bandZ.position.y = g.h * 0.5 + 0.004;
      boxGroup.add(bandX, bandZ);

      // Handcrafted golden bow on top
      const bowGroup = new THREE.Group();
      bowGroup.position.y = g.h + lidH * 0.14;

      const loopL = new THREE.Mesh(bowLoopGeo, ribbonMat);
      loopL.scale.set(1.25, 0.72, 0.8);
      loopL.position.set(-0.052, 0.032, 0);
      loopL.rotation.set(0.28, 0.25, 0.42);

      const loopR = new THREE.Mesh(bowLoopGeo, ribbonMat);
      loopR.scale.set(1.25, 0.72, 0.8);
      loopR.position.set(0.052, 0.032, 0);
      loopR.rotation.set(-0.28, -0.25, -0.42);

      const knot = new THREE.Mesh(knotGeo, ribbonMat);
      knot.position.y = 0.022;

      const tailL = new THREE.Mesh(tailGeo, ribbonMat);
      tailL.position.set(-0.036, 0.008, 0.048);
      tailL.rotation.set(0.18, -0.45, 0);

      const tailR = new THREE.Mesh(tailGeo, ribbonMat);
      tailR.position.set(0.036, 0.008, 0.048);
      tailR.rotation.set(0.18, 0.45, 0);

      bowGroup.add(loopL, loopR, knot, tailL, tailR);
      boxGroup.add(bowGroup);

      // Sink ~22% of box height softly into the sculpted snow surface
      const snowY = getSnowMoundHeight(g.x, g.z);
      boxGroup.position.set(g.x, snowY - g.h * 0.22, g.z);
      boxGroup.rotation.set(g.tiltX, g.rotY, g.tiltZ);

      this.giftsGroup.add(boxGroup);
    }

    this.group.add(this.giftsGroup);
  }

  _buildFallingSnow() {
    const farCount = SNOW_CONFIG.farCount;
    const midCount = SNOW_CONFIG.midCount;
    const nearCount = SNOW_CONFIG.nearCount;
    const total = farCount + midCount + nearCount;
    this.flakeCount = total;

    const layerSchedule = new Uint8Array(total);
    let fRem = farCount;
    let mRem = midCount;
    let nRem = nearCount;
    let idx = 0;
    while (idx < total) {
      for (let k = 0; k < 12 && fRem > 0 && idx < total; k++, fRem--) layerSchedule[idx++] = 0;
      for (let k = 0; k < 6 && mRem > 0 && idx < total; k++, mRem--) layerSchedule[idx++] = 1;
      if (nRem > 0 && idx < total) {
        layerSchedule[idx++] = 2;
        nRem--;
      }
    }

    const layerDefs = [
      { zMin: -14.0, zMax: -4.5, sizeMin: 1.15, sizeMax: 2.0, alphaMin: 0.20, alphaMax: 0.36, speedMin: 0.28, speedMax: 0.48, windAmp: 0.22, feather: 0.20 },
      { zMin: -4.5, zMax: 2.2, sizeMin: 2.2, sizeMax: 3.5, alphaMin: 0.36, alphaMax: 0.54, speedMin: 0.48, speedMax: 0.78, windAmp: 0.38, feather: 0.28 },
      { zMin: 2.2, zMax: 6.0, sizeMin: 4.2, sizeMax: 6.8, alphaMin: 0.34, alphaMax: 0.54, speedMin: 0.72, speedMax: 1.08, windAmp: 0.54, feather: 0.42 },
    ];

    const positions = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const alphas = new Float32Array(total);
    const feathers = new Float32Array(total);

    this.flakeLayers = layerSchedule;
    this.fallSpeeds = new Float32Array(total);
    this.windFreqs = new Float32Array(total);
    this.windPhases = new Float32Array(total);
    this.windAmps = new Float32Array(total);

    const halfW = SNOW_CONFIG.volumeWidth * 0.5;
    const topY = SNOW_CONFIG.topY;
    const bottomApprox = SNOW_CONFIG.groundY;

    for (let i = 0; i < total; i++) {
      const i3 = i * 3;
      const lType = layerSchedule[i];
      const def = layerDefs[lType];

      let x = (Math.random() - 0.5) * halfW * 2.0;
      if (lType === 2 && Math.abs(x) < 2.6 && Math.random() < 0.8) {
        const side = Math.random() < 0.5 ? -1 : 1;
        x = side * (2.8 + Math.random() * 6.8);
      }

      const z = def.zMin + Math.random() * (def.zMax - def.zMin);
      const floorY = getSnowMoundHeight(x, z);
      const y = floorY + Math.random() * (topY - bottomApprox);

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = def.sizeMin + Math.random() * (def.sizeMax - def.sizeMin);
      alphas[i] = def.alphaMin + Math.random() * (def.alphaMax - def.alphaMin);
      feathers[i] = def.feather;

      this.fallSpeeds[i] = def.speedMin + Math.random() * (def.speedMax - def.speedMin);
      this.windFreqs[i] = 0.42 + Math.random() * 0.72;
      this.windPhases[i] = Math.random() * Math.PI * 2.0;
      this.windAmps[i] = def.windAmp * (0.65 + Math.random() * 0.7);
    }

    this.snowGeometry = new THREE.BufferGeometry();
    this.snowGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.snowGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.snowGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    this.snowGeometry.setAttribute('aFeather', new THREE.BufferAttribute(feathers, 1));

    this.snowMaterial = new THREE.ShaderMaterial({
      vertexShader: SNOW_FLAKE_VERTEX,
      fragmentShader: SNOW_FLAKE_FRAGMENT,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uSnowBoost: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.snowPoints = new THREE.Points(this.snowGeometry, this.snowMaterial);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.renderOrder = 4;
    this.snowPoints.userData.hideInBloom = true;
    this.group.add(this.snowPoints);
  }

  onResize() {
    const pr = Math.min(window.devicePixelRatio, 2);
    this.groundParticleMaterial.uniforms.uPixelRatio.value = pr;
    this.sparkleMaterial.uniforms.uPixelRatio.value = pr;
    this.snowMaterial.uniforms.uPixelRatio.value = pr;
  }

  update(dt, elapsedTime, snowBlend = 0, explodeProgress = 0, treeOffsetX = 0) {
    this.moundMaterial.uniforms.uSnowBlend.value = snowBlend;
    this.moundMaterial.uniforms.uExplode.value = explodeProgress;
    this.moundMaterial.uniforms.uGlowCenterX.value = treeOffsetX;

    // Respect live config toggles for footprints & snow gifts
    this.footprintsGroup.visible = Boolean(snow.footprints);
    this.giftsGroup.visible = Boolean(snow.gifts);

    this.sparkleMaterial.uniforms.uTime.value = elapsedTime;
    this.snowMaterial.uniforms.uSnowBoost.value = snowBlend;

    const speedScale = (this.reducedMotion ? 0.35 : 1.0) * (1.0 + snowBlend * 0.25);
    const activeCount =
      this.snowGeometry.drawRange.count === Infinity
        ? this.flakeCount
        : Math.min(this.flakeCount, this.snowGeometry.drawRange.count);

    const posAttr = this.snowGeometry.getAttribute('position');
    const arr = posAttr.array;
    const topY = SNOW_CONFIG.topY;
    const halfW = SNOW_CONFIG.volumeWidth * 0.5;

    for (let i = 0; i < activeCount; i++) {
      const i3 = i * 3;
      const xPrev = arr[i3];
      const yPrev = arr[i3 + 1];
      const z = arr[i3 + 2];

      let x =
        xPrev +
        Math.sin(elapsedTime * this.windFreqs[i] + this.windPhases[i]) *
          this.windAmps[i] *
          speedScale *
          dt;
      let y = yPrev - this.fallSpeeds[i] * speedScale * dt;

      if (x > halfW) x = -halfW;
      else if (x < -halfW) x = halfW;

      const groundAtFlake = getSnowMoundHeight(x, z);
      if (y <= groundAtFlake) {
        y = topY + (i % 7) * 0.22;
        x = (Math.random() - 0.5) * halfW * 2.0;
        if (this.flakeLayers[i] === 2 && Math.abs(x) < 2.6 && Math.random() < 0.8) {
          x = (Math.random() < 0.5 ? -1 : 1) * (2.8 + Math.random() * 6.8);
        }
      }

      arr[i3] = x;
      arr[i3 + 1] = y;
    }

    posAttr.needsUpdate = true;
  }
}
