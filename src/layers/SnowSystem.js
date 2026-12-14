import * as THREE from 'three';
import { COLORS, SNOW_CONFIG } from '../config.js';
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
  uniform vec3 uNearColor;
  uniform vec3 uEdgeColor;
  uniform vec3 uSnowEdgeTint;
  uniform vec3 uWarmGlow;
  uniform float uMoundRadius;
  uniform float uSnowBlend;
  uniform float uExplode;
  uniform float uGlowCenterX;

  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec2 p = vWorldPos.xz;
    float dist = length(p);
    float ang = atan(p.y, p.x);

    // Organic nearly-circular snowbank perimeter fading smoothly into night (zero hard horizon line)
    float edgeWave = 0.62 * sin(ang * 3.0 + 0.6) + 0.36 * cos(ang * 5.0 - 1.1);
    float radialNorm = clamp((dist + edgeWave) / (uMoundRadius * 0.88), 0.0, 1.0);

    // Subtle moonlight shading over the gentle snow undulations
    vec3 moonDir = normalize(vec3(-0.34, 0.88, 0.46));
    float shade = 0.70 + 0.30 * clamp(dot(normalize(vNormal), moonDir), 0.0, 1.0);

    // Nocturnal moonlit snow ramp: muted #c9d8ea near base -> deep dark teal #122a36 toward outer edge
    vec3 outerCol = mix(uEdgeColor, uSnowEdgeTint, uSnowBlend);
    float colorMix = smoothstep(0.05, 0.56, radialNorm);
    vec3 nearNocturnal = uNearColor * mix(0.42, 0.50, uSnowBlend);
    vec3 snowCol = mix(nearNocturnal, outerCol * 0.85, colorMix) * shade;

    // Soft warm golden-cream glow (#ffd9a0) on snow immediately around the trunk base
    float distGlow = length(p - vec2(uGlowCenterX, 0.0));
    float warmPool = exp(-(distGlow * distGlow) / 4.4) * (1.0 - uExplode * 0.55);
    snowCol = mix(snowCol, uWarmGlow * 0.58, warmPool * 0.68);
    snowCol += uWarmGlow * warmPool * 0.08;

    // Strictly dimmer than topper star, zero bloom, seamless dissolve into dark space
    snowCol = min(snowCol, vec3(0.56));
    float alpha = 1.0 - smoothstep(0.32, 0.90, radialNorm);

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
    gl_PointSize = clamp(aSize * distScale, 1.0, 2.4) * uPixelRatio;
  }
`;

const GROUND_PARTICLE_FRAGMENT = /* glsl */ `
  uniform vec3 uNearColor;
  uniform vec3 uEdgeColor;

  varying float vRadial;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.08, dist);
    float edgeFade = 1.0 - smoothstep(0.36, 0.92, vRadial);
    vec3 col = mix(vec3(0.76, 0.84, 0.92), mix(uNearColor, uEdgeColor, 0.80), smoothstep(0.08, 0.68, vRadial));

    gl_FragColor = vec4(col * 0.80, soft * edgeFade * vAlpha);
  }
`;

const SPARKLE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;

  uniform float uTime;
  uniform float uPixelRatio;

  varying float vPulse;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Slow gentle twinkle (on-off pulse over ~4-7 seconds)
    float s = max(0.0, sin(uTime * aSpeed + aPhase));
    vPulse = pow(s, 7.0);

    float distScale = 13.0 / max(-mvPosition.z, 2.0);
    gl_PointSize = clamp(aSize * distScale * (0.75 + 0.45 * vPulse), 1.4, 3.8) * uPixelRatio;
  }
`;

const SPARKLE_FRAGMENT = /* glsl */ `
  varying float vPulse;

  void main() {
    if (vPulse < 0.02) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;

    // Crisp tiny snow glint (strictly calmer than topper star, zero bloom)
    float core = smoothstep(0.45, 0.0, dist);
    vec3 glintColor = vec3(0.88, 0.92, 0.96);
    gl_FragColor = vec4(glintColor, core * core * vPulse * 0.82);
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

    // Soften flakes over the upper-center title zone so "Merry Christmas" stays crisp
    float inTitleBand = smoothstep(3.1, 4.7, worldPos.y) * (1.0 - smoothstep(2.4, 6.2, abs(worldPos.x)));
    float titleMask = 1.0 - inTitleBand * 0.72;

    // Also soften close foreground flakes passing right over the central tree core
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

    // Far/mid flakes are crisper; near flakes have a soft dreamy feathered edge
    float soft = smoothstep(0.5, 0.5 - vFeather, dist);
    gl_FragColor = vec4(vec3(0.82, 0.89, 0.95), soft * vAlpha);
  }
`;

/**
 * Shared Snow Ground (Stage 3) & 3-Layer Falling Snow (Stage 4):
 * - Low undulating nearly-circular snow mound around trunk base fading cleanly into darkness
 *   (#c9d8ea near base -> #122a36 edge, warm #ffd9a0 pool around base, zero hard horizon, zero bloom)
 * - 8,000 fine white surface snow particles + slow-twinkling surface sparkles
 * - 3 depth layers of falling snow: 500 far + 250 mid + 40 near (790 total),
 *   individual sine horizontal sway, zero per-frame allocations, respects prefers-reduced-motion.
 * - Continuously active across TREE, EXPLODE, PHOTO, and SNOW (zero duplicate snow ground/snowfall).
 */
export class SnowSystem {
  constructor() {
    this.group = new THREE.Group();

    this.reducedMotion = false;
    this._setupReducedMotionListener();

    this._buildSnowMoundMesh();
    this._buildSnowSurfaceParticles();
    this._buildSnowSurfaceSparkles();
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
    const radialSegments = 72;
    const rings = 34;
    const maxR = SNOW_CONFIG.moundRadius;

    const positions = [];
    const indices = [];

    // Center vertex (index 0)
    positions.push(0, getSnowMoundHeight(0, 0), 0);

    for (let rIdx = 1; rIdx <= rings; rIdx++) {
      // Concentrate mesh density around the inner sculpted mound
      const t = rIdx / rings;
      const r = maxR * Math.pow(t, 1.24);
      for (let s = 0; s < radialSegments; s++) {
        const ang = (s / radialSegments) * Math.PI * 2.0;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        const y = getSnowMoundHeight(x, z);
        positions.push(x, y, z);
      }
    }

    // Center fan
    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      indices.push(0, 1 + next, 1 + s);
    }

    // Concentric rings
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
        uNearColor: { value: new THREE.Color(COLORS.snowNearBase) },   // #c9d8ea
        uEdgeColor: { value: new THREE.Color(COLORS.snowOuterEdge) },  // #122a36
        uSnowEdgeTint: { value: new THREE.Color(0x0b1b42) },
        uWarmGlow: { value: new THREE.Color(COLORS.snowWarmGlow) },    // #ffd9a0
        uMoundRadius: { value: maxR },
        uSnowBlend: { value: 0 },
        uExplode: { value: 0 },
        uGlowCenterX: { value: 0 },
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
    const count = SNOW_CONFIG.groundParticleCount; // 8,000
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
      const y = getSnowMoundHeight(x, z) + 0.014 + Math.random() * 0.028;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 1.05 + (1.0 - normR) * 0.85 + Math.random() * 0.45;
      radials[i] = normR;
      alphas[i] = (0.34 + (1.0 - normR) * 0.36) * (0.75 + Math.random() * 0.25);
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
        uNearColor: { value: new THREE.Color(COLORS.snowNearBase) },
        uEdgeColor: { value: new THREE.Color(COLORS.snowOuterEdge) },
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
    const count = SNOW_CONFIG.groundSparkleCount; // ~54 slow glints
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const r = 0.6 + Math.pow(Math.random(), 0.72) * 6.4;
      const angle = Math.random() * Math.PI * 2.0;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = getSnowMoundHeight(x, z) + 0.03;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      sizes[i] = 2.0 + Math.random() * 1.4;
      phases[i] = Math.random() * Math.PI * 2.0;
      speeds[i] = 0.45 + Math.random() * 0.55; // Slow gentle pulse
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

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

  _buildFallingSnow() {
    const farCount = SNOW_CONFIG.farCount;   // 500
    const midCount = SNOW_CONFIG.midCount;   // 250
    const nearCount = SNOW_CONFIG.nearCount; // 40
    const total = farCount + midCount + nearCount; // 790
    this.flakeCount = total;

    // Build interleaved layer schedule so prefers-reduced-motion drawRange preserves all 3 depth ratios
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
      // 0: Far (500) — very small & faint
      { zMin: -14.0, zMax: -4.5, sizeMin: 1.15, sizeMax: 2.0, alphaMin: 0.20, alphaMax: 0.36, speedMin: 0.28, speedMax: 0.48, windAmp: 0.22, feather: 0.20 },
      // 1: Mid (250) — gentle medium depth
      { zMin: -4.5, zMax: 2.2, sizeMin: 2.2, sizeMax: 3.5, alphaMin: 0.36, alphaMax: 0.54, speedMin: 0.48, speedMax: 0.78, windAmp: 0.38, feather: 0.28 },
      // 2: Near (40) — slightly larger with soft blurred edge, biased toward left/right flanks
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
      // Keep 80% of near foreground flakes gracefully flanking left/right so they never crowd the tree face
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

    this.sparkleMaterial.uniforms.uTime.value = elapsedTime;
    this.snowMaterial.uniforms.uSnowBoost.value = snowBlend;

    // Respect prefers-reduced-motion: slow fall & sway, update only active draw range
    const speedScale = (this.reducedMotion ? 0.35 : 1.0) * (1.0 + snowBlend * 0.25);
    const activeCount = this.snowGeometry.drawRange.count === Infinity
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

      let x = xPrev + Math.sin(elapsedTime * this.windFreqs[i] + this.windPhases[i]) * this.windAmps[i] * speedScale * dt;
      let y = yPrev - this.fallSpeeds[i] * speedScale * dt;

      if (x > halfW) x = -halfW;
      else if (x < -halfW) x = halfW;

      // Wrap cleanly back above screen when flake reaches the sculpted snow surface (zero allocations)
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
