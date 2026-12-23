import * as THREE from 'three';
import { APP_STATES, SNOW_GIRL_2D_CONFIG, SNOW_TIMELINE } from '../config.js';
import { getWideSnowHeight } from '../layers/SnowSystem.js';

const FIGURE_VERTEX_SHADER = /* glsl */ `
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
  uniform float uTwinkleStrength;
  uniform float uMaxPointSize;
  uniform float uIsCoreLayer;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Match SnowStoryParticles' exact 5.0s cascade & smooth cubic ease-in-out timing
    float delay = aRandom * 0.24;
    float rawT = clamp((uConverge - delay) / max(0.05, 1.0 - delay), 0.0, 1.0);
    float eased = rawT < 0.5
      ? 4.0 * rawT * rawT * rawT
      : 1.0 - pow(-2.0 * rawT + 2.0, 3.0) * 0.5;

    float motion = 1.0 - uReducedMotion;
    if (uReducedMotion > 0.5) {
      eased = 1.0;
    }

    vec3 startP = aStartPos;
    float disperseAmt = (1.0 - eased) * motion;
    if (disperseAmt > 0.001) {
      startP.x += sin(uTime * 0.85 + aRandom * 16.0 + startP.y * 2.2) * 0.22 * disperseAmt;
      startP.y += cos(uTime * 0.72 + aRandom * 13.0) * 0.14 * disperseAmt;
    }

    vec3 pos = mix(startP, aTargetPos, eased);

    // Graceful spiral swirl matching the calligraphy's airy 5-second gather
    float swirl = (1.0 - eased) * 1.45 * (0.35 + aRandom) * motion;
    float cs = cos(swirl);
    float sn = sin(swirl);
    pos.xz = mat2(cs, -sn, sn, cs) * pos.xz;

    // Flowing breeze ONLY on left-trailing ribbons & billowing back áo dài panel (feet locked at y = 0!)
    float wave = sin(uTime * uSwaySpeed - pos.x * 4.5 - pos.y * 2.8 + aRandom * 1.8);
    float secondary = cos(uTime * (uSwaySpeed * 0.74) + pos.y * 3.6 + aRandom * 2.6);
    float sway = aSwayWeight * eased * uSwayAmp * motion;
    pos.x -= (0.25 + 0.75 * wave) * sway;
    pos.y += secondary * sway * 0.36;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 1.0 - uTwinkleStrength * 0.5 + uTwinkleStrength * (0.5 + 0.5 * sin(uTime * 2.6 + aRandom * 34.0));
    // Warm up from cool winter snow/mist tint into radiant golden áo dài tones in sync with the calligraphy
    vec3 snowMistCol = vec3(0.72, 0.86, 1.0);
    vec3 col = uIsCoreLayer > 0.5
      ? aColor
      : mix(snowMistCol, aColor, smoothstep(0.18, 0.90, eased));
    vColor = col * (uReducedMotion > 0.5 ? 1.0 : twinkle);

    // Keep dark midnight core invisible while dispersed, fading cleanly in once the silhouette coalesces
    float layerFade = uIsCoreLayer > 0.5
      ? smoothstep(0.45, 0.96, eased)
      : (0.14 + 0.86 * smoothstep(0.0, 0.95, eased));
    vAlpha = uOpacity * aAlphaWeight * layerFade;

    float sizeScale = uIsCoreLayer > 0.5 ? 1.0 : mix(1.45, 1.0, smoothstep(0.12, 0.95, eased));
    gl_PointSize = clamp(aSize * sizeScale * uPixelRatio * (13.6 / max(-mvPosition.z, 2.0)), 0.95, uMaxPointSize);
  }
`;

const FIGURE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uSoftness;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float glow = smoothstep(0.5, uSoftness, dist);
    gl_FragColor = vec4(vColor, glow * vAlpha);
  }
`;

const GROUND_DUST_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRandom;

  uniform float uOpacity;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uReducedMotion;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float motion = 1.0 - uReducedMotion;
    // Delicate shimmering snow-contact glitter staying flush to the snow surface
    pos.y += sin(uTime * 1.3 + aRandom * 20.0) * 0.008 * motion;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.72 + 0.38 * sin(uTime * 2.4 + aRandom * 30.0);
    vColor = aColor * twinkle;
    vAlpha = uOpacity * aAlpha;

    gl_PointSize = clamp(aSize * uPixelRatio * (12.8 / max(-mvPosition.z, 2.0)), 0.9, 2.8);
  }
`;

const GROUND_DUST_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float core = smoothstep(0.5, 0.06, dist);
    gl_FragColor = vec4(vColor, core * vAlpha);
  }
`;

function createContactShadowTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Soft elliptical ambient contact shadow directly beneath both shoes
  const grad = ctx.createRadialGradient(w * 0.52, h * 0.5, 4, w * 0.52, h * 0.5, w * 0.44);
  grad.addColorStop(0.0, 'rgba(6, 14, 34, 0.58)');
  grad.addColorStop(0.45, 'rgba(8, 18, 42, 0.32)');
  grad.addColorStop(0.82, 'rgba(10, 22, 50, 0.08)');
  grad.addColorStop(1.0, 'rgba(10, 22, 50, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Computes the median RGB color of a rectangular sky patch to accurately estimate local background navy.
 */
function sampleSkyPatch(data, cw, ch, x0, y0, x1, y1) {
  const rs = [];
  const gs = [];
  const bs = [];
  for (let y = Math.max(0, y0); y < Math.min(ch, y1); y += 2) {
    for (let x = Math.max(0, x0); x < Math.min(cw, x1); x += 2) {
      const idx = (y * cw + x) * 4;
      rs.push(data[idx]);
      gs.push(data[idx + 1]);
      bs.push(data[idx + 2]);
    }
  }
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  // Use 35th percentile so stray white stars inside the patch never bias the sky estimate upward
  const pick = Math.floor(rs.length * 0.35);
  return [rs[pick] || 14, gs[pick] || 28, bs[pick] || 52];
}

/**
 * Extracts the single largest connected foreground silhouette (using morphological dilation
 * to bridge delicate trailing stardust arcs while cleanly removing isolated stray sky stars).
 */
function buildLargestComponentMask(signalArr, cw, ch, threshold, dilateRadius) {
  const total = cw * ch;
  const bin = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (signalArr[i] >= threshold) bin[i] = 1;
  }

  // Separable dilation (horizontal then vertical) to connect fine trailing stardust streams
  const dilH = new Uint8Array(total);
  for (let y = 0; y < ch; y++) {
    const row = y * cw;
    let count = 0;
    for (let x = 0; x < Math.min(cw, dilateRadius); x++) count += bin[row + x];
    for (let x = 0; x < cw; x++) {
      if (x + dilateRadius < cw) count += bin[row + x + dilateRadius];
      if (x - dilateRadius - 1 >= 0) count -= bin[row + x - dilateRadius - 1];
      if (count > 0) dilH[row + x] = 1;
    }
  }

  const dil = new Uint8Array(total);
  for (let x = 0; x < cw; x++) {
    let count = 0;
    for (let y = 0; y < Math.min(ch, dilateRadius); y++) count += dilH[y * cw + x];
    for (let y = 0; y < ch; y++) {
      if (y + dilateRadius < ch) count += dilH[(y + dilateRadius) * cw + x];
      if (y - dilateRadius - 1 >= 0) count -= dilH[(y - dilateRadius - 1) * cw + x];
      if (count > 0) dil[y * cw + x] = 1;
    }
  }

  // BFS connected components on dilated mask -> keep strictly the largest component (the girl!)
  const labels = new Int32Array(total);
  const queue = new Int32Array(total);
  let bestLabel = 0;
  let bestSize = 0;
  let nextLabel = 1;

  for (let i = 0; i < total; i++) {
    if (dil[i] === 0 || labels[i] !== 0) continue;
    const lbl = nextLabel++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labels[i] = lbl;

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % cw;
      const cy = (cur - cx) / cw;

      if (cx > 0 && dil[cur - 1] && !labels[cur - 1]) {
        labels[cur - 1] = lbl;
        queue[tail++] = cur - 1;
      }
      if (cx + 1 < cw && dil[cur + 1] && !labels[cur + 1]) {
        labels[cur + 1] = lbl;
        queue[tail++] = cur + 1;
      }
      if (cy > 0 && dil[cur - cw] && !labels[cur - cw]) {
        labels[cur - cw] = lbl;
        queue[tail++] = cur - cw;
      }
      if (cy + 1 < ch && dil[cur + cw] && !labels[cur + cw]) {
        labels[cur + cw] = lbl;
        queue[tail++] = cur + cw;
      }
    }

    if (tail > bestSize) {
      bestSize = tail;
      bestLabel = lbl;
    }
  }

  const mask = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (labels[i] === bestLabel) mask[i] = 1;
  }
  return mask;
}

/**
 * Standalone 2D/2.5D High-Fidelity Particle Actor for Page 4 (SNOW):
 * Renders the Vietnamese girl in glowing gold-rimmed áo dài & nón lá gazing up-right
 * toward the spinning Christmas tree using 3 synchronized GPU particle layers
 * (smoky translucent midnight core + ultra-sharp golden contour/folds/ribbons + twinkling starlight glints)
 * anchored physically to the 3D snow terrain with a contact shadow & shimmering frosty-gold ground pool.
 */
export class SnowGirl2D {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'SnowGirl2DActor';
    this.group.visible = false;

    this.usingImageAsset = false;
    this.particleCount = 0;
    this._aspect = 0.85;
    this._baseHeight = SNOW_GIRL_2D_CONFIG.landscape?.height ?? 3.18;
    this._footCenterShiftX = 0.10; // normalized offset placing shoes cleanly over ground anchor
    this._wasInSnow = false;
    this._gatherElapsed = 0;
    this._lastUpdateMs = 0;

    // Sub-group holding the figure's vertical particle layers (scaled uniformly by _baseHeight)
    this.figureGroup = new THREE.Group();
    this.group.add(this.figureGroup);

    // Sub-group holding 3D ground contact shadow & horizontal shimmering snow stardust pool at y = 0
    this.groundGroup = new THREE.Group();
    this.group.add(this.groundGroup);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Layer 1: Translucent midnight velvet core (preserves smoky depth over lighter foreground snow)
    this.coreMaterial = new THREE.ShaderMaterial({
      vertexShader: FIGURE_VERTEX_SHADER,
      fragmentShader: FIGURE_FRAGMENT_SHADER,
      uniforms: {
        uConverge: { value: 0 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uSwayAmp: { value: SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.022 },
        uSwaySpeed: { value: SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.15 },
        uReducedMotion: { value: 0 },
        uTwinkleStrength: { value: 0.04 },
        uMaxPointSize: { value: 4.8 },
        uSoftness: { value: 0.02 },
        uIsCoreLayer: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    // Layer 2: Ultra-sharp golden contour lines, nón lá weave, face profile, áo dài folds & turquoise ribbon
    this.mainMaterial = new THREE.ShaderMaterial({
      vertexShader: FIGURE_VERTEX_SHADER,
      fragmentShader: FIGURE_FRAGMENT_SHADER,
      uniforms: {
        uConverge: { value: 0 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uSwayAmp: { value: SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.022 },
        uSwaySpeed: { value: SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.15 },
        uReducedMotion: { value: 0 },
        uTwinkleStrength: { value: 0.20 },
        uMaxPointSize: { value: 2.05 },
        uSoftness: { value: 0.12 },
        uIsCoreLayer: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    // Layer 3: Radiant additive starlight glints along rim highlights & trailing stardust
    this.glintMaterial = new THREE.ShaderMaterial({
      vertexShader: FIGURE_VERTEX_SHADER,
      fragmentShader: FIGURE_FRAGMENT_SHADER,
      uniforms: {
        uConverge: { value: 0 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uSwayAmp: { value: SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.022 },
        uSwaySpeed: { value: SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.15 },
        uReducedMotion: { value: 0 },
        uTwinkleStrength: { value: 0.55 },
        uMaxPointSize: { value: 2.55 },
        uSoftness: { value: 0.06 },
        uIsCoreLayer: { value: 0.0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Ground Contact Shadow & Horizontal Stardust Pool
    this.groundDustMaterial = new THREE.ShaderMaterial({
      vertexShader: GROUND_DUST_VERTEX_SHADER,
      fragmentShader: GROUND_DUST_FRAGMENT_SHADER,
      uniforms: {
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
        uReducedMotion: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.corePoints = null;
    this.mainPoints = null;
    this.glintPoints = null;
    this.groundShadowMesh = null;
    this.groundDustPoints = null;

    this._buildGroundContactLayer();
    this.setImage(SNOW_GIRL_2D_CONFIG.imageUrl);
  }

  /**
   * Builds the physical snow grounding contact point (`điểm tiếp đất`):
   * - Soft elliptical contact shadow lying flush on the snow directly beneath both shoes.
   * - 5,000 horizontal frosty-white & pale-gold stardust particles pooled on the snow beneath her soles.
   */
  _buildGroundContactLayer() {
    // 1. Contact shadow plane lying flat on XZ snow surface
    const shadowGeo = new THREE.PlaneGeometry(1.18, 0.36);
    shadowGeo.rotateX(-Math.PI * 0.5);
    this._shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.groundShadowMesh = new THREE.Mesh(shadowGeo, this._shadowMat);
    this.groundShadowMesh.position.set(0.08, 0.015, 0.0);
    this.groundShadowMesh.renderOrder = 1;
    this.groundGroup.add(this.groundShadowMesh);

    // 2. Horizontal frosty-gold stardust pool directly under her shoes on the snow
    const count = Math.max(1000, Number(SNOW_GIRL_2D_CONFIG.groundDustCount) || 5000);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const randoms = new Float32Array(count);

    const colFrostWhite = new THREE.Color(0xe6f2ff);
    const colFrostCyan = new THREE.Color(0x9ec8eb);
    const colWarmGold = new THREE.Color(0xffe096);
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Elliptical horizontal pool concentrated right under the two shoes and feathering outward
      const ang = Math.random() * Math.PI * 2;
      const radial = Math.pow(Math.random(), 0.72);
      const rx = 0.68;
      const rz = 0.17;
      const px = 0.06 + Math.cos(ang) * radial * rx;
      const pz = Math.sin(ang) * radial * rz;
      // Slight gentle dust wisps rising just 0..0.04 above snow surface
      const py = 0.012 + Math.pow(Math.random(), 2.4) * 0.055 * (1.0 - radial * 0.6);

      const i3 = i * 3;
      positions[i3] = px;
      positions[i3 + 1] = py;
      positions[i3 + 2] = pz;

      // Closer to shoes -> subtle frosty-white & gold reflection; stays low & delicate so both shoes stay 100% crisp
      const centerMix = 1.0 - radial;
      const rCol = Math.random();
      if (rCol < 0.34 * centerMix + 0.10) {
        tmp.copy(colWarmGold).lerp(colFrostWhite, Math.random() * 0.65);
      } else {
        tmp.copy(colFrostCyan).lerp(colFrostWhite, centerMix * 0.78 + Math.random() * 0.22);
      }

      colors[i3] = tmp.r;
      colors[i3 + 1] = tmp.g;
      colors[i3 + 2] = tmp.b;

      sizes[i] = 0.85 + centerMix * 0.85 + Math.random() * 0.35;
      alphas[i] = (0.10 + 0.42 * centerMix * centerMix) * (0.65 + Math.random() * 0.35);
      randoms[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));

    this.groundDustPoints = new THREE.Points(geo, this.groundDustMaterial);
    this.groundDustPoints.renderOrder = 2;
    this.groundGroup.add(this.groundDustPoints);
  }

  /**
   * Loads the reference artwork and extracts 85,000 high-fidelity particles cleanly separated
   * from the dark sky & stray background stars.
   */
  setImage(url) {
    if (!url || typeof Image === 'undefined') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        this._extractMultiLayerParticles(img);
        this.usingImageAsset = true;
      }
    };
    img.onerror = () => {};
    img.src = url;
  }

  _extractMultiLayerParticles(img) {
    const maxSide = 440;
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const cw = imgAspect >= 1 ? maxSide : Math.max(120, Math.round(maxSide * imgAspect));
    const ch = imgAspect >= 1 ? Math.max(120, Math.round(maxSide / imgAspect)) : maxSide;

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);
    const { data } = ctx.getImageData(0, 0, cw, ch);

    // Estimate local dark-navy sky background from 4 corners for clean gradient-aware extraction
    const tl = sampleSkyPatch(data, cw, ch, 2, 2, Math.floor(cw * 0.22), Math.floor(ch * 0.14));
    const tr = sampleSkyPatch(data, cw, ch, Math.floor(cw * 0.78), 2, cw - 2, Math.floor(ch * 0.14));
    const bl = sampleSkyPatch(data, cw, ch, 2, Math.floor(ch * 0.78), Math.floor(cw * 0.18), Math.floor(ch * 0.90));
    const br = sampleSkyPatch(data, cw, ch, Math.floor(cw * 0.80), Math.floor(ch * 0.50), cw - 4, Math.floor(ch * 0.70));

    const total = cw * ch;
    const signalArr = new Float32Array(total);
    const edgeArr = new Float32Array(total);
    const rArr = new Float32Array(total);
    const gArr = new Float32Array(total);
    const bArr = new Float32Array(total);

    for (let y = 0; y < ch; y++) {
      const ny = y / (ch - 1);
      for (let x = 0; x < cw; x++) {
        const nx = x / (cw - 1);

        // Exclude tiny cyan crop artifact at far-right edge and bottom strip far below shoe soles
        if ((nx > 0.92 && ny > 0.70) || ny > 0.992) continue;

        const idx = (y * cw + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        // Bilinear sky background color at (nx, ny)
        const bgR = (tl[0] * (1 - nx) + tr[0] * nx) * (1 - ny) + (bl[0] * (1 - nx) + br[0] * nx) * ny;
        const bgG = (tl[1] * (1 - nx) + tr[1] * nx) * (1 - ny) + (bl[1] * (1 - nx) + br[1] * nx) * ny;
        const bgB = (tl[2] * (1 - nx) + tr[2] * nx) * (1 - ny) + (bl[2] * (1 - nx) + br[2] * nx) * ny;

        const dr = Math.max(0, r - bgR);
        const dg = Math.max(0, g - bgG);
        const db = Math.max(0, b - bgB);

        // Golden warmth + luminance lift cleanly separates figure & cyan ribbon from dark blue sky
        const lumLift = (0.36 * dr + 0.44 * dg + 0.20 * db) / 255;
        const warmLift = Math.max(0, (r - b) - (bgR - bgB)) / 255;
        const sig = Math.min(1.0, lumLift * 1.18 + warmLift * 0.32);

        const flat = y * cw + x;
        signalArr[flat] = sig;

        // Clean background-subtracted emission tint preserving exact gold, cream & cyan ribbon hue
        const boost = 1.0 / Math.max(0.18, Math.min(1.0, sig * 1.35 + 0.18));
        rArr[flat] = Math.min(1.0, (dr / 255) * boost * 1.08 + (r / 255) * 0.22);
        gArr[flat] = Math.min(1.0, (dg / 255) * boost * 1.05 + (g / 255) * 0.20);
        bArr[flat] = Math.min(1.0, (db / 255) * boost * 0.96 + (b / 255) * 0.14);
      }
    }

    // Release temporary canvas memory immediately
    canvas.width = 0;
    canvas.height = 0;

    // Connected-component mask keeps ONLY the girl + ribbons + flowing áo dài + trails (zero stray sky stars!)
    const fgMask = buildLargestComponentMask(signalArr, cw, ch, 0.088, 7);

    // Compute local edge contrast inside foreground so golden contours & facial features stay razor-sharp
    let minX = cw;
    let maxX = 0;
    let minY = ch;
    let maxY = 0;

    for (let y = 1; y < ch - 1; y++) {
      for (let x = 1; x < cw - 1; x++) {
        const flat = y * cw + x;
        if (!fgMask[flat] || signalArr[flat] < 0.052) continue;

        const gx = signalArr[flat + 1] - signalArr[flat - 1];
        const gy = signalArr[flat + cw] - signalArr[flat - cw];
        edgeArr[flat] = Math.min(1.0, Math.hypot(gx, gy) * 2.6);

        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    if (maxX <= minX || maxY <= minY) return;

    // Detect exact bottom edge of her two dainty shoes (around nx in [0.40, 0.78], ny up to 0.985)
    let shoeBottomY = maxY;
    for (let y = Math.floor(ch * 0.986); y >= Math.floor(ch * 0.90); y--) {
      let strongCount = 0;
      for (let x = Math.floor(cw * 0.42); x <= Math.floor(cw * 0.76); x++) {
        const f = y * cw + x;
        if (fgMask[f] && signalArr[f] > 0.15) strongCount++;
      }
      if (strongCount >= 3) {
        shoeBottomY = y;
        break;
      }
    }

    const boxH = Math.max(1, shoeBottomY - minY);
    const boxW = Math.max(1, maxX - minX);
    this._aspect = boxW / boxH;

    // Compute shoe horizontal center so shoes align cleanly right over the 3D ground contact point
    let shoeSumX = 0;
    let shoeWeight = 0;
    for (let y = Math.max(0, shoeBottomY - 14); y <= shoeBottomY; y++) {
      for (let x = Math.floor(cw * 0.40); x <= Math.floor(cw * 0.78); x++) {
        const f = y * cw + x;
        if (fgMask[f] && signalArr[f] > 0.16) {
          shoeSumX += x * signalArr[f];
          shoeWeight += signalArr[f];
        }
      }
    }
    const shoeCenterX = shoeWeight > 0 ? shoeSumX / shoeWeight : (minX + maxX) * 0.56;
    const flipSign = SNOW_GIRL_2D_CONFIG.flipX ? -1 : 1;

    // Map pixel (px, py) -> normalized coordinates with shoe soles anchored strictly at ty = 0, shoe center at tx = 0
    const toLocalXY = (px, py) => ({
      tx: ((px - shoeCenterX) / boxH) * flipSign,
      ty: Math.max(-0.015, (shoeBottomY - py) / boxH),
    });

    // Helper: spatially weighted breeze sway (0 at shoes & ground; graceful flow on left ribbons & back áo dài)
    const computeSway = (nx, ny) => {
      if (ny > 0.87) return 0.0; // Feet & ankle zone locked strictly to snow contact point
      // Upper left streaming ribbons & hair
      if (nx < 0.50 && ny < 0.50) {
        const distLeft = Math.max(0, (0.50 - nx) / 0.46);
        return Math.min(1.0, Math.pow(distLeft, 1.1) * 1.15);
      }
      // Lower left billowing back áo dài panel & trailing stardust arcs
      if (nx < 0.50 && ny >= 0.50) {
        const distLeft = Math.max(0, (0.50 - nx) / 0.44);
        const verticalBell = Math.sin(Math.min(1, (ny - 0.48) / 0.40) * Math.PI);
        return Math.min(1.0, Math.pow(distLeft, 1.05) * verticalBell * 1.05);
      }
      return 0.03; // Subtle calm posture while gazing steadily at the Christmas tree
    };

    // Build tight non-bridging interior core mask (radius 2) so dark midnight core NEVER bleeds into empty air gaps
    const tightCoreMask = buildLargestComponentMask(signalArr, cw, ch, 0.14, 2);

    // Build CDF tables for:
    // (A) Main figure particles, (B) Hero additive glints, (C) Translucent smoky midnight interior core
    const mainIdx = [];
    const mainCdf = [];
    let mainAcc = 0;

    const glintIdx = [];
    const glintCdf = [];
    let glintAcc = 0;

    const coreIdx = [];
    for (let y = minY; y <= shoeBottomY; y++) {
      const ny = y / (ch - 1);
      // Find contiguous enclosed spans strictly inside the tight figure contour
      let rowL = -1;
      let rowR = -1;
      for (let x = minX; x <= maxX; x++) {
        const f = y * cw + x;
        if (!fgMask[f]) continue;
        const s = signalArr[f];
        if (tightCoreMask[f] && s > 0.22) {
          if (rowL < 0) rowL = x;
          rowR = x;
        }
        if (s < 0.055) continue;

        // Keep 100% of both dainty shoes crisp all the way to shoeBottomY; remove only diffuse JPEG floor fog below
        const isShoeZone = x >= cw * 0.40 && x <= cw * 0.77;
        const effSig = !isShoeZone && y > shoeBottomY - 12 ? s * 0.25 : s;
        if (effSig < 0.052) continue;

        // Strong contour + bright stardust emphasis keeps face, nón lá weave, fingers, shoes & áo dài folds ultra-crisp
        const wMain = Math.pow(effSig, 0.96) + edgeArr[f] * 1.35;
        mainAcc += wMain;
        mainIdx.push(f);
        mainCdf.push(mainAcc);

        if (effSig > 0.40) {
          const wGlint = Math.pow(effSig - 0.36, 1.8) + edgeArr[f] * 0.35;
          glintAcc += wGlint;
          glintIdx.push(f);
          glintCdf.push(glintAcc);
        }
      }

      // Populate translucent dark midnight-velvet interior core strictly inside closed torso/dress/trousers/face
      if (rowL >= 0 && rowR - rowL > 6 && ny > 0.08 && ny < 0.965) {
        const minCoreX = ny < 0.56 ? Math.floor(cw * 0.48) : (ny > 0.78 ? Math.floor(cw * 0.40) : Math.floor(cw * 0.28));
        const spanStart = Math.max(rowL, minCoreX);
        for (let x = spanStart + 2; x < rowR - 2; x++) {
          const f = y * cw + x;
          if (tightCoreMask[f] && signalArr[f] < 0.22) {
            coreIdx.push(f);
          }
        }
      }
    }

    const totalTarget = Math.max(20000, Number(SNOW_GIRL_2D_CONFIG.particleCount) || 110000);
    const coreCount = Math.min(14000, Math.round(totalTarget * 0.13));
    const glintCount = Math.min(4000, Math.round(totalTarget * 0.036));
    const mainCount = Math.max(10000, totalTarget - coreCount - glintCount);

    const sampleCdf = (cdf, indices, acc) => {
      const target = Math.random() * acc;
      let lo = 0;
      let hi = cdf.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] < target) lo = mid + 1;
        else hi = mid;
      }
      return indices[lo];
    };

    const buildPointCloud = (count, generatorFn, material, renderOrder) => {
      const positions = new Float32Array(count * 3);
      const startPositions = new Float32Array(count * 3);
      const targetPositions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const alphaWeights = new Float32Array(count);
      const swayWeights = new Float32Array(count);
      const randoms = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const p = generatorFn(i);
        const i3 = i * 3;
        positions[i3] = p.tx;
        positions[i3 + 1] = p.ty;
        positions[i3 + 2] = p.tz;

        const ang = Math.random() * Math.PI * 2;
        const spreadR = 0.95 + Math.random() * 2.15;
        startPositions[i3] = p.tx + Math.cos(ang) * spreadR;
        startPositions[i3 + 1] = p.ty + (Math.random() - 0.25) * 1.85;
        startPositions[i3 + 2] = (Math.random() - 0.5) * 2.2;

        targetPositions[i3] = p.tx;
        targetPositions[i3 + 1] = p.ty;
        targetPositions[i3 + 2] = p.tz;

        colors[i3] = p.cr;
        colors[i3 + 1] = p.cg;
        colors[i3 + 2] = p.cb;

        sizes[i] = p.size;
        alphaWeights[i] = p.alpha;
        swayWeights[i] = p.sway;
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

      const pts = new THREE.Points(geo, material);
      pts.renderOrder = renderOrder;
      return pts;
    };

    // Dispose any previous geometry safely
    for (const old of [this.corePoints, this.mainPoints, this.glintPoints]) {
      if (old) {
        this.figureGroup.remove(old);
        old.geometry.dispose();
      }
    }

    // 1. Layer 1: Translucent smoky midnight core (gives unmistakable dark-core luxury contrast over snow)
    if (coreIdx.length > 0 && coreCount > 0) {
      this.corePoints = buildPointCloud(
        coreCount,
        () => {
          const flat = coreIdx[Math.floor(Math.random() * coreIdx.length)];
          const px = (flat % cw) + (Math.random() - 0.5) * 1.2;
          const py = ((flat - (flat % cw)) / cw) + (Math.random() - 0.5) * 1.2;
          const nx = px / (cw - 1);
          const ny = py / (ch - 1);
          const { tx, ty } = toLocalXY(px, py);
          return {
            tx,
            ty,
            tz: -0.025 + (Math.random() - 0.5) * 0.015,
            cr: 0.045,
            cg: 0.092,
            cb: 0.195,
            size: 2.8 + Math.random() * 1.6,
            alpha: 0.28 + Math.random() * 0.14,
            sway: computeSway(nx, ny),
          };
        },
        this.coreMaterial,
        2
      );
      this.figureGroup.add(this.corePoints);
    }

    // 2. Layer 2: Ultra-sharp golden contour, nón lá weave, smiling profile, áo dài folds & turquoise ribbon
    if (mainIdx.length > 0) {
      this.mainPoints = buildPointCloud(
        mainCount,
        () => {
          const flat = sampleCdf(mainCdf, mainIdx, mainAcc);
          const px = (flat % cw) + (Math.random() - 0.5) * 0.46;
          const py = ((flat - (flat % cw)) / cw) + (Math.random() - 0.5) * 0.46;
          const nx = px / (cw - 1);
          const ny = py / (ch - 1);
          const { tx, ty } = toLocalXY(px, py);

          const sig = signalArr[flat];
          const edge = edgeArr[flat];
          const intensity = Math.min(1.0, sig * 0.92 + edge * 0.36);

          // Preserve authentic reference colors (champagne-gold rim, warm amber folds, icy-cyan ribbon accent)
          const cr = Math.min(1.0, rArr[flat] * (0.88 + intensity * 0.26));
          const cg = Math.min(1.0, gArr[flat] * (0.86 + intensity * 0.24));
          const cb = Math.min(1.0, bArr[flat] * (0.82 + intensity * 0.20));

          return {
            tx,
            ty,
            tz: (Math.random() - 0.5) * 0.018,
            cr,
            cg,
            cb,
            size: 0.82 + intensity * 0.88 + Math.random() * 0.22,
            alpha: 0.32 + intensity * 0.66,
            sway: computeSway(nx, ny),
          };
        },
        this.mainMaterial,
        3
      );
      this.figureGroup.add(this.mainPoints);
    }

    // 3. Layer 3: Radiant additive starlight glints on brightest stardust peaks
    if (glintIdx.length > 0 && glintCount > 0) {
      this.glintPoints = buildPointCloud(
        glintCount,
        () => {
          const flat = sampleCdf(glintCdf, glintIdx, glintAcc);
          const px = (flat % cw) + (Math.random() - 0.5) * 0.9;
          const py = ((flat - (flat % cw)) / cw) + (Math.random() - 0.5) * 0.9;
          const nx = px / (cw - 1);
          const ny = py / (ch - 1);
          const { tx, ty } = toLocalXY(px, py);

          return {
            tx,
            ty,
            tz: 0.015 + (Math.random() - 0.5) * 0.02,
            cr: Math.min(1.0, rArr[flat] * 1.12),
            cg: Math.min(1.0, gArr[flat] * 1.08),
            cb: Math.min(1.0, bArr[flat] * 1.02),
            size: 1.05 + Math.random() * 1.15,
            alpha: 0.20 + signalArr[flat] * 0.34,
            sway: computeSway(nx, ny),
          };
        },
        this.glintMaterial,
        4
      );
      this.figureGroup.add(this.glintPoints);
    }

    this.particleCount = mainCount + coreCount + glintCount + (SNOW_GIRL_2D_CONFIG.groundDustCount || 5000);
    this._applyDimensions();
  }

  _applyDimensions() {
    const h = Math.max(0.5, this._baseHeight);
    this.figureGroup.scale.set(h, h, h);
    // Scale ground contact shadow & stardust pool proportionally with figure height
    const gScale = h * 0.48;
    this.groundGroup.scale.set(gScale, gScale, gScale);
  }

  /**
   * Anchors her shoes directly onto the physical 3D wide snow surface (`getWideSnowHeight`)
   * on the left side near the spinning Christmas tree across both desktop & mobile.
   */
  updateLayout(camera) {
    const isPortrait = camera.aspect < 0.9;
    const preset = isPortrait
      ? SNOW_GIRL_2D_CONFIG.portrait || { x: -1.22, yOffset: -0.02, z: 1.15, height: 2.15 }
      : SNOW_GIRL_2D_CONFIG.landscape || { x: -1.45, yOffset: -0.02, z: 1.15, height: 3.18 };

    this._baseHeight = preset.height;
    const exactSnowY = getWideSnowHeight(preset.x, preset.z);
    this.group.position.set(preset.x, exactSnowY + (preset.yOffset || 0), preset.z);
    this._applyDimensions();
  }

  onResize(camera) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.coreMaterial.uniforms.uPixelRatio.value = dpr;
    this.mainMaterial.uniforms.uPixelRatio.value = dpr;
    this.glintMaterial.uniforms.uPixelRatio.value = dpr;
    this.groundDustMaterial.uniforms.uPixelRatio.value = dpr;
    if (camera) {
      this.updateLayout(camera);
    }
  }

  /**
   * Synchronizes the 2D girl's particle gathering directly with `SNOW_TIMELINE.girlGatherDuration`
   * (default 5.0s, matching `textGatherDuration`) so the girl and calligraphy coalesce in unison.
   */
  update(elapsedTime, stateMachine, reducedMotion = false) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const realDt =
      this._lastUpdateMs > 0
        ? Math.min(0.25, Math.max(0, (nowMs - this._lastUpdateMs) / 1000))
        : 0;
    this._lastUpdateMs = nowMs;

    if (!SNOW_GIRL_2D_CONFIG.enabled || !this.mainPoints) {
      this.group.visible = false;
      return;
    }

    const inSnow = stateMachine.state === APP_STATES.SNOW;
    const blend = Math.max(0, Math.min(1, stateMachine.landscapeBlend));

    if (inSnow) {
      if (!this._wasInSnow) {
        this._gatherElapsed = 0;
      } else {
        this._gatherElapsed += realDt;
      }
    } else if (blend < 0.02) {
      this._gatherElapsed = 0;
    }
    this._wasInSnow = inSnow;

    const maxOp = typeof SNOW_GIRL_2D_CONFIG.opacity === 'number' ? SNOW_GIRL_2D_CONFIG.opacity : 1.0;
    const masterFade = inSnow
      ? Math.min(1.0, this._gatherElapsed / 0.55)
      : Math.max(0, Math.min(1, stateMachine.girlOpacity));
    const finalOpacity = masterFade * maxOp;

    this.group.visible = finalOpacity > 0.005;
    if (!this.group.visible) return;

    const duration = Math.max(
      0.25,
      Number(SNOW_TIMELINE.girlGatherDuration ?? SNOW_TIMELINE.textGatherDuration) || 5.0
    );
    const conv = reducedMotion
      ? 1.0
      : inSnow
        ? Math.max(0, Math.min(1, this._gatherElapsed / duration))
        : 1.0;

    const swayAmp = SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.022;
    const swaySpeed = SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.15;
    const red = reducedMotion ? 1.0 : 0.0;

    for (const mat of [this.coreMaterial, this.mainMaterial, this.glintMaterial]) {
      mat.uniforms.uTime.value = elapsedTime;
      mat.uniforms.uConverge.value = conv;
      mat.uniforms.uOpacity.value = finalOpacity;
      mat.uniforms.uSwayAmp.value = swayAmp;
      mat.uniforms.uSwaySpeed.value = swaySpeed;
      mat.uniforms.uReducedMotion.value = red;
    }

    // Ground contact shadow & stardust pool fade in gently as her shoes materialize on the snow
    const groundFade = finalOpacity * Math.pow(Math.max(0, (conv - 0.35) / 0.65), 1.5);
    if (this._shadowMat) {
      this._shadowMat.opacity = groundFade * 0.92;
    }
    this.groundDustMaterial.uniforms.uTime.value = elapsedTime;
    this.groundDustMaterial.uniforms.uOpacity.value = groundFade;
    this.groundDustMaterial.uniforms.uReducedMotion.value = red;
  }

  getDebugInfo() {
    return {
      visible: this.group.visible,
      particleCount: this.particleCount,
      gatherElapsed: Number(this._gatherElapsed.toFixed(2)),
      gather: Number(this.mainMaterial.uniforms.uConverge.value.toFixed(3)),
    };
  }
}
