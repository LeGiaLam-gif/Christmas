import * as THREE from 'three';
import { SNOW_CONFIG, SNOW_GIRL_2D_CONFIG } from '../config.js';

const PORTRAIT_PARTICLE_VERTEX = /* glsl */ `
  attribute vec3 aStartPos;
  attribute vec3 aTargetPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlphaWeight;
  attribute float aRandom;

  uniform float uConverge;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uReducedMotion;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float localT = clamp((uConverge * 1.24) - aRandom * 0.24, 0.0, 1.0);
    float eased = localT * localT * (3.0 - 2.0 * localT);

    vec3 pos = mix(aStartPos, aTargetPos, eased);

    // Gentle stardust swirl only during the entrance convergence
    float swirl = (1.0 - eased) * 1.35 * (0.35 + aRandom);
    float cs = cos(swirl);
    float sn = sin(swirl);
    pos.xy = mat2(cs, -sn, sn, cs) * pos.xy;

    // Subtle living stardust micro-shimmer once settled (keeps portrait facial features razor-sharp)
    float motion = 1.0 - uReducedMotion;
    float micro = (0.0025 + (1.0 - eased) * 0.08) * motion;
    pos.x += sin(uTime * 1.35 + aRandom * 18.0 + pos.y * 2.5) * micro;
    pos.y += cos(uTime * 1.15 + aRandom * 14.0 + pos.x * 2.5) * micro;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.88 + 0.16 * sin(uTime * 2.2 + aRandom * 28.0);
    vColor = aColor * twinkle;
    vAlpha = uOpacity * aAlphaWeight * (0.20 + 0.80 * eased);

    gl_PointSize = clamp(aSize * uPixelRatio * (13.8 / max(-mvPosition.z, 2.0)), 1.05, 3.15);
  }
`;

const PORTRAIT_PARTICLE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float softDot = smoothstep(0.5, 0.08, dist);
    gl_FragColor = vec4(vColor, softDot * vAlpha);
  }
`;

/**
 * Masks out the decorative outer-margin "Merry Christmas" text in the reference portrait
 * while preserving 100% of the conical hat (nón lá), hair, face, shoulder, and hand/fan.
 */
function isInsidePortraitMask(nx, ny) {
  // Bottom margin text ("Merry Christmas" below portrait base)
  if (ny > 0.882) return false;
  // Top margin above conical hat apex
  if (ny < 0.055) return false;

  // Top-left diagonal above left slope of nón lá: from (0.17, 0.34) to (0.54, 0.055)
  if (nx < 0.54) {
    const leftHatLineY = 0.34 - ((nx - 0.17) / (0.54 - 0.17)) * (0.34 - 0.055);
    if (ny < leftHatLineY - 0.015) return false;
  }

  // Top-right diagonal above right slope of nón lá: from (0.54, 0.055) to (0.96, 0.25)
  if (nx >= 0.54) {
    const rightHatLineY = 0.055 + ((nx - 0.54) / (0.96 - 0.54)) * (0.25 - 0.055);
    if (ny < rightHatLineY - 0.015) return false;
  }

  // Far-left margin above the mini-fan ("Merry Christmas")
  if (nx < 0.19 && ny < 0.55) return false;
  if (nx < 0.255 && ny > 0.41 && ny < 0.545) return false;

  // Far-left lower margin next to hand ("Merry")
  if (nx < 0.135 && ny > 0.65) return false;

  // Far-right mid-margin between hat right edge and shoulder ("Merry Christmas")
  if (nx > 0.815 && ny > 0.41 && ny < 0.545) return false;
  // Far-right below shoulder edge
  if (nx > 0.935 && ny > 0.54) return false;

  return true;
}

/**
 * Standalone 2D Particle-Extracted Girl Actor for Page 4 (SNOW).
 * Extracts luminous cream-gold / champagne-white particles directly from the reference image
 * (`SNOW_GIRL_2D_CONFIG.imageUrl`), keeping her completely decoupled so you can edit or swap
 * the portrait independently without affecting any other part of the scene.
 */
export class SnowGirl2D {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'SnowGirl2DActor';
    this.group.visible = false;

    this.usingImageAsset = false;
    this.particleCount = 0;
    this._aspect = 1.0;
    this._baseHeight = SNOW_GIRL_2D_CONFIG.landscape?.height ?? 3.95;
    this._baseGroundY = SNOW_CONFIG.groundY;

    this.points = null;
    this.material = new THREE.ShaderMaterial({
      vertexShader: PORTRAIT_PARTICLE_VERTEX,
      fragmentShader: PORTRAIT_PARTICLE_FRAGMENT,
      uniforms: {
        uConverge: { value: 0 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uReducedMotion: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.setImage(SNOW_GIRL_2D_CONFIG.imageUrl);
  }

  /**
   * Public API: loads an image (dark-ink-on-light-paper OR transparent PNG) and extracts
   * a high-definition 2D luminous particle portrait into `this.points`.
   */
  setImage(url) {
    if (!url || typeof Image === 'undefined') return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        this._buildParticlesFromImage(img);
        this.usingImageAsset = true;
      }
    };
    img.onerror = () => {
      // Silently ignore if custom path is temporarily unavailable
    };
    img.src = url;
  }

  _buildParticlesFromImage(img) {
    const sampleSize = 360;
    const aspect = img.naturalWidth / img.naturalHeight;
    const cw = aspect >= 1 ? sampleSize : Math.max(64, Math.round(sampleSize * aspect));
    const ch = aspect >= 1 ? Math.max(64, Math.round(sampleSize / aspect)) : sampleSize;

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);
    const { data } = ctx.getImageData(0, 0, cw, ch);

    // Detect if image has meaningful transparency (PNG cutout) vs light-paper ink illustration (JPG)
    let transparentPixels = 0;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] < 200) transparentPixels++;
    }
    const isTransparentCutout = transparentPixels > (cw * ch) / 40;

    // Estimate paper background luminance from the 4 corners for ink-on-paper extraction
    const cornerLum = (px, py) => {
      const idx = (py * cw + px) * 4;
      return (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
    };
    const paperLum = Math.max(
      0.78,
      (cornerLum(2, 2) + cornerLum(cw - 3, 2) + cornerLum(2, ch - 3) + cornerLum(cw - 3, ch - 3)) * 0.25
    );

    const maskText = Boolean(SNOW_GIRL_2D_CONFIG.maskBackgroundText);

    // Precompute per-pixel ink & edge contrast + tight bounding box of the extracted subject
    const rawInks = new Float32Array(cw * ch);
    const weights = new Float32Array(cw * ch);
    const inks = new Float32Array(cw * ch);
    const edges = new Float32Array(cw * ch);
    let totalWeight = 0;
    let minX = cw;
    let maxX = 0;
    let minY = ch;
    let maxY = 0;

    for (let y = 0; y < ch; y++) {
      const ny = y / (ch - 1);
      for (let x = 0; x < cw; x++) {
        const nx = x / (cw - 1);
        if (maskText && !isInsidePortraitMask(nx, ny)) continue;

        const idx = (y * cw + x) * 4;
        const alpha = data[idx + 3] / 255;
        if (alpha < 0.12) continue;

        const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
        let ink = 0;
        if (isTransparentCutout) {
          ink = alpha * (0.35 + 0.65 * (1.0 - lum * 0.5));
        } else {
          ink = Math.max(0, (paperLum - lum) / paperLum);
        }

        const bottomFade = ny > 0.82 ? Math.max(0, 1.0 - (ny - 0.82) / 0.065) : 1.0;
        rawInks[y * cw + x] = ink * bottomFade;
      }
    }

    // Second pass: compute local edge gradient so eyes, lashes, lips, hair strands & nón lá weave pop crisply
    // without letting solid dark hair overpower delicate facial shading
    for (let y = 1; y < ch - 1; y++) {
      for (let x = 1; x < cw - 1; x++) {
        const flat = y * cw + x;
        const effectiveInk = rawInks[flat];
        if (effectiveInk < 0.045) continue;

        const gx = rawInks[flat + 1] - rawInks[flat - 1];
        const gy = rawInks[flat + cw] - rawInks[flat - cw];
        const edgeMag = Math.min(1.0, Math.hypot(gx, gy) * 2.4);

        // Sub-linear ink weight lifts subtle cheek/nose/hat shading while edgeMag sharpens line-art detail
        const w = Math.pow(effectiveInk, 0.56) * 0.52 + edgeMag * 0.85;
        inks[flat] = effectiveInk;
        edges[flat] = edgeMag;
        weights[flat] = w;
        totalWeight += w;

        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    canvas.width = 0;
    canvas.height = 0;

    if (totalWeight <= 0 || maxX <= minX || maxY <= minY) return;

    // Build cumulative distribution (CDF) for fast, exact importance sampling proportional to ink density
    const activeIndices = [];
    const cdf = [];
    let acc = 0;
    for (let i = 0; i < weights.length; i++) {
      if (weights[i] > 0) {
        acc += weights[i];
        activeIndices.push(i);
        cdf.push(acc);
      }
    }

    const count = Math.max(4000, Number(SNOW_GIRL_2D_CONFIG.particleCount) || 28000);
    const boxW = Math.max(1, maxX - minX);
    const boxH = Math.max(1, maxY - minY);
    this._aspect = boxW / boxH;

    const positions = new Float32Array(count * 3);
    const startPositions = new Float32Array(count * 3);
    const targetPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphaWeights = new Float32Array(count);
    const randoms = new Float32Array(count);

    // Palette: luminous warm white for crisp eye/hair highlights -> rich champagne gold -> soft honey amber
    const colHighlight = new THREE.Color(0xfff9e8);
    const colGold = new THREE.Color(0xffdf88);
    const colWarmAmber = new THREE.Color(0xdba24c);
    const tmpCol = new THREE.Color();

    const flipSign = SNOW_GIRL_2D_CONFIG.flipX ? -1 : 1;

    for (let i = 0; i < count; i++) {
      // Binary search CDF for weighted pixel selection
      const targetVal = Math.random() * acc;
      let lo = 0;
      let hi = cdf.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] < targetVal) lo = mid + 1;
        else hi = mid;
      }

      const flatIdx = activeIndices[lo];
      const px = flatIdx % cw;
      const py = (flatIdx - px) / cw;
      const ink = inks[flatIdx];
      const edge = edges[flatIdx];

      // Sub-pixel jitter prevents visible grid aliasing while preserving fine line clarity
      const jx = px + (Math.random() - 0.5) * 0.9;
      const jy = py + (Math.random() - 0.5) * 0.9;

      // Normalized 2D plane coordinates: x in [-0.5 * aspect, +0.5 * aspect], y in [0, 1] (anchored at bottom)
      const tx = ((jx - minX) / boxW - 0.5) * this._aspect * flipSign;
      const ty = 1.0 - (jy - minY) / boxH;
      const tz = (Math.random() - 0.5) * 0.035;

      // Swirling stardust start position for smooth EXPLODE -> SNOW entrance
      const angle = Math.random() * Math.PI * 2;
      const spreadR = 0.65 + Math.random() * 1.45;
      const sx = tx + Math.cos(angle) * spreadR;
      const sy = ty + (Math.random() - 0.35) * 1.15;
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

      // Map ink + edge detail -> warm golden-amber hair/shading with bright champagne-white contour highlights
      const highlight = Math.min(1, edge * 0.85 + Math.pow(ink, 0.85) * 0.35);
      if (highlight > 0.58) {
        tmpCol.copy(colGold).lerp(colHighlight, (highlight - 0.58) / 0.42);
      } else {
        tmpCol.copy(colWarmAmber).lerp(colGold, highlight / 0.58);
      }

      colors[i3] = tmpCol.r;
      colors[i3 + 1] = tmpCol.g;
      colors[i3 + 2] = tmpCol.b;

      sizes[i] = 1.05 + highlight * 0.95 + Math.random() * 0.30;
      alphaWeights[i] = 0.28 + highlight * 0.66;
      randoms[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aStartPos', new THREE.BufferAttribute(startPositions, 3));
    geo.setAttribute('aTargetPos', new THREE.BufferAttribute(targetPositions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlphaWeight', new THREE.BufferAttribute(alphaWeights, 1));
    geo.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));

    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
    }

    this.points = new THREE.Points(geo, this.material);
    this.points.renderOrder = 3;
    this.particleCount = count;
    this.group.add(this.points);
    this._applyDimensions();
  }

  _applyDimensions() {
    if (!this.points) return;
    const h = Math.max(0.5, this._baseHeight);
    this.points.scale.set(h, h, 1);
  }

  /**
   * Positions the 2D particle portrait cleanly on the left side of Page 4 across desktop & mobile.
   */
  updateLayout(camera) {
    const isPortrait = camera.aspect < 0.9;
    const preset = isPortrait
      ? SNOW_GIRL_2D_CONFIG.portrait || { x: -1.32, yOffset: 0.22, z: 1.05, height: 2.55 }
      : SNOW_GIRL_2D_CONFIG.landscape || { x: -3.45, yOffset: 0.18, z: 0.95, height: 3.95 };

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
   * Updates visibility, convergence swirl, fade-in opacity, and gentle 2D sway in SNOW state.
   */
  update(elapsedTime, converge = 1.0, opacity = 0.0, reducedMotion = false) {
    if (!SNOW_GIRL_2D_CONFIG.enabled || !this.points) {
      this.group.visible = false;
      return;
    }

    const maxOp = typeof SNOW_GIRL_2D_CONFIG.opacity === 'number' ? SNOW_GIRL_2D_CONFIG.opacity : 1.0;
    const finalOpacity = Math.max(0, Math.min(1, opacity)) * maxOp;
    this.group.visible = finalOpacity > 0.005;
    if (!this.group.visible) return;

    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uConverge.value = Math.max(0, Math.min(1, converge));
    this.material.uniforms.uOpacity.value = finalOpacity;
    this.material.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;

    const swayAmp = reducedMotion ? 0 : (SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.014);
    const swaySpeed = SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.15;
    this.points.rotation.z = swayAmp > 0 ? Math.sin(elapsedTime * swaySpeed) * swayAmp : 0;
  }
}
