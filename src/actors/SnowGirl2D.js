import * as THREE from 'three';
import { SNOW_CONFIG, SNOW_GIRL_2D_CONFIG } from '../config.js';

const GIRL_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aStartPos;
  attribute vec3 aTargetPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlphaWeight;
  attribute float aSwayWeight;
  attribute float aRandom;

  uniform float uConverge;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSwayAmp;
  uniform float uSwaySpeed;
  uniform float uReducedMotion;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float localT = clamp((uConverge * 1.24) - aRandom * 0.24, 0.0, 1.0);
    float eased = localT * localT * (3.0 - 2.0 * localT);

    vec3 pos = mix(aStartPos, aTargetPos, eased);

    // Gentle stardust swirl while gathering into her standing silhouette
    float swirl = (1.0 - eased) * 1.45 * (0.35 + aRandom);
    float cs = cos(swirl);
    float sn = sin(swirl);
    pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;

    // Delicate winter breeze animating her flowing hair & dress hem (zero sway under reduced-motion)
    float motion = 1.0 - uReducedMotion;
    float wave = sin(uTime * uSwaySpeed - pos.y * 4.2 + aRandom * 2.2);
    float secondary = cos(uTime * (uSwaySpeed * 0.72) + pos.y * 3.1 + aRandom * 3.4);
    float sway = aSwayWeight * eased * uSwayAmp * motion;
    pos.x -= (0.35 + 0.65 * wave) * sway;
    pos.y += secondary * sway * 0.16;

    // Subtle organic sparkle breathing
    float drift = (0.002 + (1.0 - eased) * 0.06) * motion;
    pos.x += sin(uTime * 1.15 + aRandom * 16.0) * drift;
    pos.y += cos(uTime * 0.95 + aRandom * 13.0) * drift;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.86 + 0.18 * sin(uTime * 2.3 + aRandom * 26.0);
    vColor = aColor * twinkle;
    vAlpha = uOpacity * aAlphaWeight * (0.22 + 0.78 * eased);

    gl_PointSize = clamp(aSize * uPixelRatio * (13.2 / max(-mvPosition.z, 2.0)), 1.0, 2.65);
  }
`;

const GIRL_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float glow = smoothstep(0.5, 0.10, dist);
    gl_FragColor = vec4(vColor, glow * vAlpha);
  }
`;

/**
 * Helper to sample a tapered 2D capsule / limb segment with soft organic depth.
 */
function sampleSegment(x0, y0, x1, y1, r0, r1) {
  const t = Math.random();
  const cx = x0 + (x1 - x0) * t;
  const cy = y0 + (y1 - y0) * t;
  const r = (r0 + (r1 - r0) * t) * Math.sqrt(Math.random());
  const a = Math.random() * Math.PI * 2;
  return {
    x: cx + Math.cos(a) * r,
    y: cy + Math.sin(a) * r * 0.45,
    z: (Math.random() - 0.5) * 0.04,
    t,
  };
}

/**
 * Standalone 2D/2.5D Particle Actor for Page 4 (SNOW):
 * A delicate standing girl wearing a Vietnamese conical hat (nón lá), gazing gently up
 * toward the spinning Christmas tree right beside her (~15,000 cream-gold stardust particles).
 * Fully decoupled so she can be tuned or replaced without affecting any other part of the page.
 */
export class SnowGirl2D {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'SnowGirl2DActor';
    this.group.visible = false;

    this.particleCount = Math.max(3000, Number(SNOW_GIRL_2D_CONFIG.particleCount) || 15000);
    this._baseHeight = SNOW_GIRL_2D_CONFIG.landscape?.height ?? 2.38;
    this._baseGroundY = SNOW_CONFIG.groundY;

    this.material = new THREE.ShaderMaterial({
      vertexShader: GIRL_VERTEX_SHADER,
      fragmentShader: GIRL_FRAGMENT_SHADER,
      uniforms: {
        uConverge: { value: 0 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uSwayAmp: { value: SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.032 },
        uSwaySpeed: { value: SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.25 },
        uReducedMotion: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = null;
    this._buildStandingNonLaGirl();
  }

  /**
   * Generates 15,000 normalized particles (y in [0, 1], feet at y = 0, nón lá apex at y = 1.0)
   * depicting a slender girl wearing a Vietnamese nón lá standing in 3/4 profile facing right
   * toward the Christmas tree.
   */
  _buildStandingNonLaGirl() {
    const count = this.particleCount;
    const flipSign = SNOW_GIRL_2D_CONFIG.flipX ? -1 : 1;

    const positions = new Float32Array(count * 3);
    const startPositions = new Float32Array(count * 3);
    const targetPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphaWeights = new Float32Array(count);
    const swayWeights = new Float32Array(count);
    const randoms = new Float32Array(count);

    // Warm cream-gold palette catching warm light from the Christmas tree on her right side
    const colTreeRim = new THREE.Color(0xfff9e6);
    const colGold = new THREE.Color(0xf8d786);
    const colWarmAmber = new THREE.Color(0xcf9446);
    const tmpCol = new THREE.Color();

    // Tilted nón lá parameters (slightly tilted back as she looks up toward the tree star on the right)
    const hatApexX = -0.028;
    const hatApexY = 1.0;
    const hatCenterX = 0.008;
    const hatCenterY = 0.872;
    const hatHalfW = 0.215; // unmistakable graceful nón lá brim width
    const hatTilt = -0.17; // tilts slightly back to left so her face looks up-right at the tree
    const cosT = Math.cos(hatTilt);
    const sinT = Math.sin(hatTilt);

    const rotHat = (lx, ly) => ({
      x: hatCenterX + lx * cosT - ly * sinT,
      y: hatCenterY + lx * sinT + ly * cosT,
    });

    for (let i = 0; i < count; i++) {
      const r = Math.random();
      let x = 0;
      let y = 0;
      let z = (Math.random() - 0.5) * 0.04;
      let sway = 0;
      let brightBoost = 0;
      let sizeBase = 1.25;
      let alphaBase = 0.72;

      if (r < 0.25) {
        // 1. NÓN LÁ (Vietnamese conical hat): crisp cone, bamboo ribs, concentric rings & glowing rim
        const sub = Math.random();
        if (sub < 0.24) {
          // Bright luminous outer brim ellipse (front + back rim)
          const ang = Math.random() * Math.PI * 2;
          const lx = Math.cos(ang) * hatHalfW;
          const ly = Math.sin(ang) * 0.026;
          const p = rotHat(lx, ly);
          x = p.x + (Math.random() - 0.5) * 0.006;
          y = p.y + (Math.random() - 0.5) * 0.005;
          z = Math.sin(ang) * 0.03;
          brightBoost = 0.45;
          sizeBase = 1.45;
          alphaBase = 0.92;
        } else if (sub < 0.46) {
          // Concentric bamboo rings (vành nón) across the cone slope
          const ringIdx = 1 + Math.floor(Math.random() * 5);
          const u = ringIdx / 6.0; // 0 = apex, 1 = brim
          const ang = Math.random() * Math.PI * 2;
          const rad = hatHalfW * u;
          const lx = Math.cos(ang) * rad;
          const ly = (1.0 - u) * 0.132 + Math.sin(ang) * 0.022 * u;
          const p = rotHat(lx, ly);
          x = p.x;
          y = p.y;
          z = Math.sin(ang) * 0.025 * u;
          brightBoost = 0.22;
          sizeBase = 1.2;
          alphaBase = 0.82;
        } else {
          // Filled conical hat surface (with subtle radial rib emphasis)
          const u = Math.sqrt(Math.random());
          const ang = Math.random() * Math.PI * 2;
          const rad = hatHalfW * u;
          const lx = Math.cos(ang) * rad;
          const ly = (1.0 - u) * 0.132 + Math.sin(ang) * 0.024 * u;
          const p = rotHat(lx, ly);
          x = p.x + (Math.random() - 0.5) * 0.005;
          y = p.y + (Math.random() - 0.5) * 0.004;
          z = Math.sin(ang) * 0.028 * u;
          // Brighter on right slope facing the Christmas tree
          brightBoost = Math.max(0, Math.cos(ang)) * 0.28 + (1.0 - u) * 0.15;
          sizeBase = 1.15;
          alphaBase = 0.64;
        }
        // Subtle silk chin-strap (quai nón) for ~5% of hat particles
        if (sub > 0.94) {
          const t = Math.random();
          x = 0.015 + Math.sin(t * Math.PI) * 0.022 + (Math.random() - 0.5) * 0.004;
          y = 0.77 + t * 0.095;
          brightBoost = 0.35;
          alphaBase = 0.85;
        }
      } else if (r < 0.33) {
        // 2. Head & delicate upturned profile gazing toward the tree
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random());
        const edge = Math.random() < 0.32 ? 0.92 + Math.random() * 0.08 : rad;
        x = 0.022 + Math.cos(ang) * 0.044 * edge;
        y = 0.825 + Math.sin(ang) * 0.048 * edge;
        brightBoost = Math.max(0, Math.cos(ang)) * 0.35;
        sizeBase = 1.2;
        alphaBase = 0.78;
      } else if (r < 0.48) {
        // 3. Long hair flowing gently backward to the left in the winter breeze
        const t = Math.random(); // 0 = under nón lá, 1 = wind-swept tips
        const strand = (Math.random() - 0.5) * 0.055;
        const curveX = -0.012 - t * 0.135 - Math.pow(t, 1.7) * 0.055 + strand * (0.4 + t * 0.9);
        const curveY = 0.84 - t * 0.255 + Math.sin(t * 3.6 + strand * 14) * 0.018;
        x = curveX;
        y = curveY;
        sway = 0.25 + t * 0.95;
        brightBoost = (1.0 - t) * 0.18;
        sizeBase = 1.1 + (1.0 - t) * 0.25;
        alphaBase = 0.76 * (1.0 - t * 0.38);
      } else if (r < 0.62) {
        // 4. Neck, graceful shoulders & slender upper torso / winter coat
        const t = Math.random(); // 0 = waist (0.52), 1 = neck/collar (0.78)
        y = 0.52 + t * 0.26;
        const halfW = t > 0.88
          ? 0.018
          : 0.036 + Math.sin(t * Math.PI) * 0.024;
        const side = (Math.random() * 2 - 1);
        // Emphasize silhouette rim for crisp figure readability
        const spread = Math.random() < 0.3 ? Math.sign(side) * (0.82 + Math.random() * 0.18) : side;
        x = 0.008 + spread * halfW + (t - 0.5) * 0.015;
        sway = (1.0 - t) * 0.15;
        brightBoost = spread > 0.3 ? 0.32 : 0.0;
        sizeBase = 1.22;
        alphaBase = 0.76;
      } else if (r < 0.70) {
        // 5. Delicate arm: front hand gently raised touching the brim of her nón lá / holding scarf
        if (Math.random() < 0.68) {
          // Right arm raised gracefully toward nón lá front brim
          const upper = Math.random() < 0.48;
          const p = upper
            ? sampleSegment(0.035, 0.715, 0.095, 0.69, 0.016, 0.013)
            : sampleSegment(0.095, 0.69, 0.145, 0.825, 0.013, 0.010);
          x = p.x;
          y = p.y;
          z = p.z;
          brightBoost = 0.34;
          sizeBase = 1.22;
          alphaBase = 0.82;
        } else {
          // Left arm resting softly along her coat
          const p = sampleSegment(-0.028, 0.71, -0.055, 0.54, 0.016, 0.012);
          x = p.x;
          y = p.y;
          z = p.z;
          sway = 0.15;
          sizeBase = 1.15;
          alphaBase = 0.68;
        }
      } else if (r < 0.92) {
        // 6. Flowing winter dress / long áo dài skirt billowing gently to the left
        const t = Math.random(); // 0 = waist (0.53), 1 = hem (0.10)
        y = 0.53 - t * 0.43;
        const leftFlare = -0.042 - Math.pow(t, 1.28) * 0.175;
        const rightEdge = 0.042 + Math.pow(t, 1.15) * 0.052;
        const u = Math.random();
        // Slightly denser along front edge & flowing hem
        const biasedU = Math.random() < 0.22 ? (Math.random() < 0.5 ? u * 0.14 : 1.0 - u * 0.14) : u;
        x = leftFlare + (rightEdge - leftFlare) * biasedU;
        // Soft curved dress hem
        y += Math.sin(biasedU * Math.PI) * 0.018 * t;
        sway = Math.pow(t, 1.15) * (0.35 + (1.0 - biasedU) * 0.75);
        brightBoost = biasedU > 0.72 ? 0.34 : (1.0 - t) * 0.1;
        sizeBase = 1.18 + (t > 0.85 ? 0.22 : 0);
        alphaBase = 0.74 * (1.0 - Math.max(0, (1.0 - biasedU) * t - 0.55) * 0.45);
      } else {
        // 7. Slender legs / winter boots grounded cleanly on the snow (y = 0.0 .. 0.12)
        const legIdx = Math.random() < 0.52 ? 0 : 1;
        const lx = legIdx === 0 ? -0.018 : 0.024;
        const p = sampleSegment(lx, 0.13, lx + (legIdx === 0 ? -0.005 : 0.008), 0.005, 0.017, 0.015);
        x = p.x;
        y = Math.max(0, p.y);
        z = p.z;
        brightBoost = legIdx === 1 ? 0.22 : 0.0;
        sizeBase = 1.2;
        alphaBase = 0.80;
      }

      const tx = x * flipSign;
      const ty = y;
      const tz = z;

      // Swirling stardust start position for smooth EXPLODE -> SNOW entrance
      const angle = Math.random() * Math.PI * 2;
      const spreadR = 0.7 + Math.random() * 1.5;
      const sx = tx + Math.cos(angle) * spreadR;
      const sy = ty + (Math.random() - 0.3) * 1.1;
      const sz = (Math.random() - 0.5) * 1.6;

      const i3 = i * 3;
      positions[i3] = tx;
      positions[i3 + 1] = ty;
      positions[i3 + 2] = tz;

      startPositions[i3] = sx;
      startPositions[i3 + 1] = sy;
      startPositions[i3 + 2] = sz;

      targetPositions[i3] = tx;
      targetPositions[i3 + 1] = ty;
      targetPositions[i3 + 2] = tz;

      // Subtle warm tree-light gradient: brighter champagne-white on right side facing tree
      const lightFacing = Math.min(1, Math.max(0, 0.32 + (x + 0.16) * 1.35 + brightBoost));
      if (lightFacing > 0.62) {
        tmpCol.copy(colGold).lerp(colTreeRim, (lightFacing - 0.62) / 0.38);
      } else {
        tmpCol.copy(colWarmAmber).lerp(colGold, lightFacing / 0.62);
      }

      colors[i3] = tmpCol.r;
      colors[i3 + 1] = tmpCol.g;
      colors[i3 + 2] = tmpCol.b;

      sizes[i] = sizeBase + Math.random() * 0.35;
      alphaWeights[i] = Math.min(0.96, alphaBase);
      swayWeights[i] = sway;
      randoms[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aStartPos', new THREE.BufferAttribute(startPositions, 3));
    geo.setAttribute('aTargetPos', new THREE.BufferAttribute(targetPositions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlphaWeight', new THREE.BufferAttribute(alphaWeights, 1));
    geo.setAttribute('aSwayWeight', new THREE.BufferAttribute(swayWeights, 1));
    geo.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));

    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
    }

    this.points = new THREE.Points(geo, this.material);
    this.points.renderOrder = 3;
    this.group.add(this.points);
    this._applyDimensions();
  }

  _applyDimensions() {
    if (!this.points) return;
    const h = Math.max(0.5, this._baseHeight);
    this.points.scale.set(h, h, h);
  }

  /**
   * Positions the standing girl right beside the spinning Christmas tree on both desktop & mobile.
   */
  updateLayout(camera) {
    const isPortrait = camera.aspect < 0.9;
    const preset = isPortrait
      ? SNOW_GIRL_2D_CONFIG.portrait || { x: -0.92, yOffset: 0.02, z: 1.05, height: 1.72 }
      : SNOW_GIRL_2D_CONFIG.landscape || { x: -0.95, yOffset: 0.02, z: 1.05, height: 2.38 };

    this._baseHeight = preset.height;
    this.group.position.set(preset.x, this._baseGroundY + (preset.yOffset || 0), preset.z);
    this._applyDimensions();
  }

  onResize(camera) {
    this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    if (camera) {
      this.updateLayout(camera);
    }
  }

  /**
   * Updates visibility, convergence swirl, fade-in opacity, and gentle breeze sway in SNOW state.
   */
  update(elapsedTime, converge = 1.0, opacity = 0.0, reducedMotion = false) {
    if (!SNOW_GIRL_2D_CONFIG.enabled || !this.points) {
      this.group.visible = false;
      return;
    }

    const maxOp = typeof SNOW_GIRL_2D_CONFIG.opacity === 'number' ? SNOW_GIRL_2D_CONFIG.opacity : 0.96;
    const finalOpacity = Math.max(0, Math.min(1, opacity)) * maxOp;
    this.group.visible = finalOpacity > 0.005;
    if (!this.group.visible) return;

    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uConverge.value = Math.max(0, Math.min(1, converge));
    this.material.uniforms.uOpacity.value = finalOpacity;
    this.material.uniforms.uSwayAmp.value = SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.032;
    this.material.uniforms.uSwaySpeed.value = SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.25;
    this.material.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
  }
}
