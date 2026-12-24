import * as THREE from 'three';
import {
  APP_STATES,
  PERSONALIZATION,
  SNOW_TIMELINE,
  TYPOGRAPHY_CONFIG,
} from '../config.js';

const STORY_PARTICLE_VERTEX = /* glsl */ `
  attribute vec2 aStartNdc;
  attribute vec2 aTargetNdc;
  attribute vec2 aArcOffset;
  attribute vec3 aTargetColor;
  attribute float aTargetSize;
  attribute float aStartSize;
  attribute float aTargetAlpha;
  attribute float aStartAlpha;
  attribute float aKind;       // 0.0 = snow grain, 1.0 = mist/vapor puff, 2.0 = 4-point star flare
  attribute float aDelay;      // 0.0..0.30 cascade delay so lines condense organically
  attribute float aRandom;

  uniform float uGather;       // 0.0 -> 1.0 over SNOW_TIMELINE.textGatherDuration (default 5.0s)
  uniform float uMasterFade;   // 0.0 -> 1.0 quick fade-in upon entering SNOW, 0 outside SNOW
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uAspect;
  uniform float uReducedMotion;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  varying float vLocalT;
  varying float vTwinkle;

  void main() {
    float span = max(0.05, 1.0 - aDelay);
    float rawT = clamp((uGather - aDelay) / span, 0.0, 1.0);
    // Smooth cinematic ease-in-out (slow dreamy lift from mist -> graceful glide -> crisp lock-in)
    float eased = rawT < 0.5
      ? 4.0 * rawT * rawT * rawT
      : 1.0 - pow(-2.0 * rawT + 2.0, 3.0) * 0.5;

    float motion = 1.0 - uReducedMotion;
    float disperseAmt = (1.0 - eased) * motion;

    // Live snow falling + ethereal vapor swirling across the whole viewport while dispersed
    vec2 startPos = aStartNdc;
    if (disperseAmt > 0.001) {
      float fallSpeed = aKind > 0.5 ? (0.018 + aRandom * 0.025) : (0.045 + aRandom * 0.065);
      float driftFreq = aKind > 0.5 ? 0.45 : 0.95;
      float driftAmp = aKind > 0.5 ? 0.14 : 0.06;
      startPos.y -= mod(uTime * fallSpeed + aRandom * 2.0, 2.3) * 0.25 * (1.0 - rawT);
      startPos.x += sin(uTime * driftFreq + aRandom * 18.0 + startPos.y * 2.4) * driftAmp;
      startPos.y += cos(uTime * (driftFreq * 0.8) + aRandom * 14.0) * (driftAmp * 0.45);
    }

    // Sweeping quadratic Bezier arc + fading vortex curl while gathering into calligraphy
    vec2 midPos = mix(startPos, aTargetNdc, eased);
    float arcBell = 4.0 * eased * (1.0 - eased) * motion;
    vec2 posNdc = midPos + aArcOffset * arcBell;

    // Subtle swirl wave during mid-flight
    float curl = sin(eased * 3.14159265) * (1.0 - eased * 0.55) * 0.045 * motion;
    posNdc.x += sin(uTime * 1.4 + aRandom * 22.0) * curl / max(0.6, uAspect);
    posNdc.y += cos(uTime * 1.2 + aRandom * 19.0) * curl;

    // When reduced-motion is enabled, skip flight and settle cleanly at target
    if (uReducedMotion > 0.5) {
      posNdc = aTargetNdc;
      eased = 1.0;
    }

    gl_Position = vec4(posNdc.x, posNdc.y, -0.5, 1.0);

    // Transform color: icy snow/mist -> warm radiant champagne-gold calligraphy
    vec3 snowMistCol = aKind > 0.5 && aKind < 1.5
      ? vec3(0.46, 0.66, 0.92)   // cool winter vapor/mist tint (khí)
      : vec3(0.76, 0.88, 1.02);  // crisp snow crystal tint (tuyết)

    float colorT = smoothstep(0.18, 0.92, eased);
    float twinkle = 0.90 + 0.16 * sin(uTime * 2.4 + aRandom * 36.0);
    if (aKind > 1.5) {
      // 4-point decorative stars sparkle more livelily
      twinkle = 0.72 + 0.42 * sin(uTime * 2.8 + aRandom * 20.0);
    }
    vColor = mix(snowMistCol, aTargetColor, colorT) * (uReducedMotion > 0.5 ? 1.0 : twinkle);

    // Transform size: fluffy mist/snow -> ultra-crisp fine calligraphy grains
    float sizeT = smoothstep(0.08, 0.96, eased);
    float ptSize = mix(aStartSize, aTargetSize, sizeT);
    gl_PointSize = clamp(ptSize * uPixelRatio, 1.0, 44.0);

    // Transform opacity: subtle mist/snow -> crisp luminous lettering
    float alphaT = smoothstep(0.0, 0.95, eased);
    vAlpha = uMasterFade * mix(aStartAlpha, aTargetAlpha, alphaT);
    vKind = aKind;
    vLocalT = eased;
    vTwinkle = twinkle;
  }
`;

const STORY_PARTICLE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  varying float vLocalT;
  varying float vTwinkle;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float dist = length(p);
    if (dist > 0.5) discard;

    float shape = 0.0;
    if (vKind > 1.5) {
      // Crisp 4-point star flare (✦) beside "Merry Christmas" and along the bottom swirl flourish
      float core = smoothstep(0.24, 0.0, dist);
      float spikeH = exp(-abs(p.y) * 28.0) * smoothstep(0.5, 0.0, abs(p.x));
      float spikeV = exp(-abs(p.x) * 28.0) * smoothstep(0.5, 0.0, abs(p.y));
      float halo = pow(smoothstep(0.5, 0.0, dist), 2.4) * 0.45;
      shape = clamp(core + (spikeH + spikeV) * 0.95 + halo, 0.0, 1.0);
    } else if (vKind > 0.5) {
      // Mist/vapor puff (khí) softens smoothly while dispersed and sharpens into crisp ink dot when gathered
      float vaporSoft = pow(smoothstep(0.5, 0.0, dist), 2.1);
      float crispGrain = smoothstep(0.5, 0.10, dist);
      shape = mix(vaporSoft, crispGrain, smoothstep(0.35, 0.96, vLocalT));
    } else {
      // Snow speck -> razor-sharp glowing calligraphic grain
      shape = smoothstep(0.5, 0.08, dist);
    }

    float outAlpha = shape * vAlpha;
    if (outAlpha < 0.004) discard;
    gl_FragColor = vec4(vColor, outAlpha);
  }
`;

/**
 * Pure WebGL Particle Calligraphy Actor for Page 4 (SNOW) — zero DOM text!
 * - Renders the exact vertical left-column poem ("I hope that / next Christmas, / ... / from afar."),
 *   "Merry Christmas ✦", "— DQN —", and sweeping golden stardust bottom flourish purely out of ~100,000 GPU particles.
 * - Starts completely dispersed across the viewport as drifting winter snow & translucent mist/vapor ("tuyết và khí"),
 *   then gathers smoothly into razor-sharp golden calligraphy over `SNOW_TIMELINE.textGatherDuration` seconds (default 5.0s).
 */
export class SnowStoryParticles {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'SnowStoryParticles';
    this.group.visible = false;

    this.points = null;
    this.particleCount = 0;
    this._builtWidth = 0;
    this._builtHeight = 0;
    this._fontLoaded = false;
    this._rebuildTimer = 0;
    this._wasInSnow = false;
    this._gatherElapsed = 0;
    this._lastUpdateMs = 0;

    this.material = new THREE.ShaderMaterial({
      vertexShader: STORY_PARTICLE_VERTEX,
      fragmentShader: STORY_PARTICLE_FRAGMENT,
      uniforms: {
        uGather: { value: 0 },
        uMasterFade: { value: 0 },
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uAspect: { value: (window.innerWidth || 1440) / Math.max(1, window.innerHeight || 900) },
        uReducedMotion: { value: 0 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    // Build once immediately, then rebuild with crisp MTD Daytonia metrics as soon as fonts finish loading
    this._buildForViewport();
    if (typeof document !== 'undefined' && document.fonts) {
      Promise.allSettled([
        document.fonts.load('400 48px "MTD Daytonia"'),
        document.fonts.ready,
      ]).then(() => {
        this._fontLoaded = true;
        this._buildForViewport();
      });
    }
  }

  /**
   * Renders the exact reference-matched calligraphic template onto an offscreen canvas,
   * then performs stratified pixel-dense sampling + flourish sparkles + star flares.
   */
  _buildForViewport() {
    const vw = Math.max(320, window.innerWidth || 1440);
    const vh = Math.max(320, window.innerHeight || 900);
    this._builtWidth = vw;
    this._builtHeight = vh;
    this.material.uniforms.uAspect.value = vw / vh;
    this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);

    const isPortrait = vw / vh < 0.9;
    // High 2.0x supersampling captures ultra-slender hairline upstrokes of MTD Daytonia with zero gaps
    const scale = isPortrait ? 2.0 : Math.min(2.0, 2400 / vw);
    const cw = Math.round(vw * scale);
    const ch = Math.round(vh * scale);

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, cw, ch);

    const fontStack =
      TYPOGRAPHY_CONFIG.fontFamily ||
      "'MTD Daytonia', 'Belinda', 'Great Vibes', 'Cormorant Garamond', cursive";

    const poemLines = Array.isArray(PERSONALIZATION.storyLines)
      ? PERSONALIZATION.storyLines
      : [
          'I hope that',
          'next Christmas,',
          'we’ll get to share',
          'those little moments',
          'together,',
          'creating memories',
          'of our own',
          'instead of',
          'sending wishes',
          'from afar.',
        ];
    const subline = PERSONALIZATION.storySubline || 'Merry Christmas';
    const signature = PERSONALIZATION.storySignature || '— DQN —';

    // Track exact positions of decorative 4-point star flares (✦) in canvas coordinates
    const starAnchors = [];
    // Track extra golden stardust spray along the curved bottom flourish
    const flourishSpray = [];

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#ffffff';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (!isPortrait) {
      // DESKTOP LAYOUT: Balanced left margin from SNOW_TIMELINE.textLeftPct (default 10.5%)
      // bringing the calligraphy gracefully closer to the girl while balancing left/right frame margins
      const leftPct = typeof SNOW_TIMELINE.textLeftPct === 'number' ? SNOW_TIMELINE.textLeftPct : 0.105;
      const leftX = cw * leftPct;
      const topY = ch * 0.060;
      const poemFontPx = Math.min(ch * 0.0565, cw * 0.0365);
      const lineStep = poemFontPx * 1.185;

      ctx.textAlign = 'left';
      ctx.font = `400 ${poemFontPx.toFixed(1)}px ${fontStack}`;

      let y = topY;
      for (let i = 0; i < poemLines.length; i++) {
        ctx.fillText(poemLines[i], leftX, y);
        y += lineStep;
      }

      // "Merry Christmas" + glowing 4-point star flare right beside it
      const subY = y + poemFontPx * 0.34;
      const subFontPx = poemFontPx * 0.88;
      ctx.font = `400 ${subFontPx.toFixed(1)}px ${fontStack}`;
      ctx.fillText(subline, leftX, subY);

      const subWidth = ctx.measureText(subline).width;
      starAnchors.push({
        cx: leftX + subWidth + subFontPx * 0.44,
        cy: subY + subFontPx * 0.45,
        size: 26,
      });

      // "— DQN —" centered cleanly under "Merry Christmas"
      const sigY = subY + subFontPx * 1.16;
      const sigFontPx = poemFontPx * 1.08;
      const sigCenterX = leftX + subWidth * 0.47;
      ctx.textAlign = 'center';
      ctx.font = `400 ${sigFontPx.toFixed(1)}px ${fontStack}`;
      ctx.fillText(signature, sigCenterX, sigY);

      // Sweeping golden stardust S-curve flourish underneath "— DQN —"
      const flLeftX = leftX + subWidth * 0.06;
      const flRightX = leftX + subWidth * 1.08;
      const flBaseY = sigY + sigFontPx * 1.04;
      const flMidY = sigY + sigFontPx * 1.28;
      const flTopY = sigY + sigFontPx * 0.24;
      this._drawCalligraphicFlourish(ctx, flLeftX, flRightX, flBaseY, flMidY, flTopY, starAnchors, flourishSpray, scale);
    } else {
      // MOBILE PORTRAIT LAYOUT: Wide horizontal centered header canopy spanning across the upper winter sky
      // directly above BOTH main subjects (girl on left + Christmas tree on right) for a balanced postcard frame
      const centerX = cw * 0.50;
      const topPct =
        typeof SNOW_TIMELINE.mobileTextTopPct === 'number'
          ? SNOW_TIMELINE.mobileTextTopPct
          : 0.066;
      const maxWidthPct =
        typeof SNOW_TIMELINE.mobileTextMaxWidthPct === 'number'
          ? SNOW_TIMELINE.mobileTextMaxWidthPct
          : 0.88;
      const topY = ch * topPct;
      const maxAllowedWidth = cw * maxWidthPct;

      const configuredMobileLines = Array.isArray(PERSONALIZATION.storyLinesMobile)
        ? PERSONALIZATION.storyLinesMobile.filter(Boolean)
        : null;
      const horizontalLines =
        configuredMobileLines && configuredMobileLines.length > 0
          ? configuredMobileLines
          : poemLines.length >= 10
            ? [
                `${poemLines[0]} ${poemLines[1]} ${poemLines[2]}`.trim(),
                `${poemLines[3]} ${poemLines[4]} ${poemLines[5]}`.trim(),
                `${poemLines[6]} ${poemLines[7]} ${poemLines[8]} ${poemLines[9]}`.trim(),
              ]
            : poemLines.filter(Boolean);

      let poemFontPx = Math.min(ch * 0.035, cw * 0.072);
      ctx.font = `400 ${poemFontPx.toFixed(1)}px ${fontStack}`;
      let widestLine = 1;
      for (const line of horizontalLines) {
        const w = ctx.measureText(line).width;
        if (w > widestLine) widestLine = w;
      }
      if (widestLine > maxAllowedWidth) {
        poemFontPx *= maxAllowedWidth / widestLine;
      }

      const lineStep = poemFontPx * 1.28;
      ctx.textAlign = 'center';
      ctx.font = `400 ${poemFontPx.toFixed(1)}px ${fontStack}`;

      let y = topY;
      for (const line of horizontalLines) {
        ctx.fillText(line, centerX, y);
        y += lineStep;
      }

      // Centered "Merry Christmas ✦" right underneath the horizontal poem
      const subY = y + poemFontPx * 0.36;
      const subFontPx = poemFontPx * 0.94;
      ctx.font = `400 ${subFontPx.toFixed(1)}px ${fontStack}`;
      const subWidth = ctx.measureText(subline).width;
      const starGap = subFontPx * 0.44;
      const subTextCenterX = centerX - starGap * 0.42;
      ctx.fillText(subline, subTextCenterX, subY);

      starAnchors.push({
        cx: subTextCenterX + subWidth * 0.5 + starGap,
        cy: subY + subFontPx * 0.46,
        size: 17,
      });

      // Centered "— DQN —" & sweeping golden stardust flourish
      const sigY = subY + subFontPx * 1.18;
      const sigFontPx = poemFontPx * 1.06;
      ctx.font = `400 ${sigFontPx.toFixed(1)}px ${fontStack}`;
      ctx.fillText(signature, centerX, sigY);

      const flSpan = Math.max(subWidth * 1.16, cw * 0.38);
      const flLeftX = centerX - flSpan * 0.49;
      const flRightX = centerX + flSpan * 0.53;
      const flBaseY = sigY + sigFontPx * 1.16;
      const flMidY = sigY + sigFontPx * 1.38;
      const flTopY = sigY + sigFontPx * 0.54;
      this._drawCalligraphicFlourish(ctx, flLeftX, flRightX, flBaseY, flMidY, flTopY, starAnchors, flourishSpray, scale);
    }

    const { data } = ctx.getImageData(0, 0, cw, ch);
    canvas.width = 0;
    canvas.height = 0;

    // Collect every lit stroke pixel systematically so thin cursive upstrokes NEVER break into gaps
    const strokePixels = [];
    for (let py = 0; py < ch; py++) {
      const row = py * cw;
      for (let px = 0; px < cw; px++) {
        const a = data[(row + px) * 4 + 3];
        if (a > 24) {
          strokePixels.push(px, py, a / 255);
        }
      }
    }

    const numLit = strokePixels.length / 3;
    if (numLit === 0) return;

    const targetBudget = Math.max(45000, Number(SNOW_TIMELINE.textParticleCount) || 100000);
    // Keep halo ultra-delicate (~5%) so every slender cursive loop stays razor-sharp!
    const haloCount = Math.min(5000, Math.round(targetBudget * 0.05));
    const sprayCount = flourishSpray.length;
    const starCount = starAnchors.length;
    const strokeBudget = Math.max(30000, targetBudget - haloCount - sprayCount - starCount);

    // Deterministic stratified stride across all lit pixels for razor-sharp uniform stroke density
    const sampleStep = numLit > strokeBudget ? numLit / strokeBudget : 1.0;
    const actualStrokeCount = numLit > strokeBudget ? strokeBudget : numLit;
    const totalCount = actualStrokeCount + haloCount + sprayCount + starCount;

    const positions = new Float32Array(totalCount * 3);
    const startNdc = new Float32Array(totalCount * 2);
    const targetNdc = new Float32Array(totalCount * 2);
    const arcOffset = new Float32Array(totalCount * 2);
    const targetColor = new Float32Array(totalCount * 3);
    const targetSize = new Float32Array(totalCount);
    const startSize = new Float32Array(totalCount);
    const targetAlpha = new Float32Array(totalCount);
    const startAlpha = new Float32Array(totalCount);
    const kinds = new Float32Array(totalCount);
    const delays = new Float32Array(totalCount);
    const randoms = new Float32Array(totalCount);

    // Calibrated linear-HDR champagne-gold tones (render through ACESFilmic as luminous #fff4cf / #f6cf78)
    const writeParticle = (
      idx,
      px,
      py,
      colR,
      colG,
      colB,
      tSize,
      tAlpha,
      kindOverride = -1
    ) => {
      const i2 = idx * 2;
      const i3 = idx * 3;
      const nx = px / cw;
      const ny = py / ch;
      const tx = nx * 2.0 - 1.0;
      const ty = 1.0 - ny * 2.0;

      // Dispersed across the ENTIRE screen like drifting winter snow & ethereal vapor (tuyết và khí)
      const isVapor = kindOverride >= 0 ? kindOverride : (Math.random() < 0.34 ? 1.0 : 0.0);
      const sx = (Math.random() * 2.30) - 1.15;
      const sy = (Math.random() * 2.24) - 1.12;

      positions[i3] = tx;
      positions[i3 + 1] = ty;
      positions[i3 + 2] = 0;

      startNdc[i2] = sx;
      startNdc[i2 + 1] = sy;

      targetNdc[i2] = tx;
      targetNdc[i2 + 1] = ty;

      // Graceful curved Bezier arc perpendicular to flight vector
      const dx = tx - sx;
      const dy = ty - sy;
      const bend = (Math.random() - 0.5) * 0.42;
      arcOffset[i2] = -dy * bend + (Math.random() - 0.5) * 0.08;
      arcOffset[i2 + 1] = dx * bend + 0.06 + Math.random() * 0.12;

      targetColor[i3] = colR;
      targetColor[i3 + 1] = colG;
      targetColor[i3 + 2] = colB;

      targetSize[idx] = tSize;
      targetAlpha[idx] = tAlpha;
      kinds[idx] = isVapor;

      if (isVapor > 1.5) {
        // 4-point star flare
        startSize[idx] = 2.4;
        startAlpha[idx] = 0.0;
      } else if (isVapor > 0.5) {
        // Silky translucent floating winter mist/vapor wisp (khí)
        startSize[idx] = 11.0 + Math.random() * 17.0;
        startAlpha[idx] = 0.022 + Math.random() * 0.036;
      } else {
        // Delicate drifting winter snow speck (tuyết)
        startSize[idx] = 1.5 + Math.random() * 2.2;
        startAlpha[idx] = 0.16 + Math.random() * 0.24;
      }

      // Gentle top-to-bottom cascade: upper lines start condensing early, bottom signature/flourish completes right at 5.0s
      delays[idx] = Math.min(0.32, ny * 0.24 + Math.random() * 0.09);
      randoms[idx] = Math.random();
    };

    let cursor = 0;

    // 1. Ultra-crisp core calligraphy stroke particles (minimal jitter -> razor-sharp slender strokes >95% match!)
    for (let i = 0; i < actualStrokeCount; i++) {
      const srcIdx = Math.min(numLit - 1, Math.floor(i * sampleStep)) * 3;
      const px = strokePixels[srcIdx] + (Math.random() - 0.5) * 0.18;
      const py = strokePixels[srcIdx + 1] + (Math.random() - 0.5) * 0.18;
      const alphaCov = strokePixels[srcIdx + 2];

      // Luminous warm champagne-cream center -> soft warm gold stroke contour
      const bright = 0.78 + alphaCov * 0.22;
      const cr = 1.38 * bright;
      const cg = (1.06 + alphaCov * 0.14) * bright;
      const cb = (0.58 + alphaCov * 0.18) * bright;

      const tSize = isPortrait
        ? (0.76 + alphaCov * 0.34)
        : (0.98 + alphaCov * 0.42);
      const tAlpha = Math.min(0.98, 0.36 + alphaCov * 0.64);
      writeParticle(cursor++, px, py, cr, cg, cb, tSize, tAlpha);
    }

    // 2. Whisper-thin golden luminescence hugging letter edges (adds warm glow without blurring slender strokes)
    for (let i = 0; i < haloCount; i++) {
      const srcIdx = Math.floor(Math.random() * numLit) * 3;
      const ang = Math.random() * Math.PI * 2;
      const distPx = (isPortrait ? (0.4 + Math.random() * 1.4) : (0.6 + Math.random() * 2.2)) * scale;
      const px = strokePixels[srcIdx] + Math.cos(ang) * distPx;
      const py = strokePixels[srcIdx + 1] + Math.sin(ang) * distPx;

      writeParticle(
        cursor++,
        px,
        py,
        1.28,
        0.92,
        0.40,
        isPortrait ? (1.1 + Math.random() * 0.9) : (1.8 + Math.random() * 1.5),
        isPortrait ? (0.035 + Math.random() * 0.035) : (0.045 + Math.random() * 0.045),
        1.0
      );
    }

    // 3. Delicate golden stardust spray drifting around the bottom calligraphic flourish
    for (let i = 0; i < sprayCount; i++) {
      const s = flourishSpray[i];
      writeParticle(
        cursor++,
        s.cx,
        s.cy,
        1.32,
        1.04,
        0.58,
        s.size,
        s.alpha,
        0.0
      );
    }

    // 4. Sparkling 4-point star flares (✦) beside "Merry Christmas" and on the golden swirl flourish
    for (let i = 0; i < starCount; i++) {
      const st = starAnchors[i];
      writeParticle(
        cursor++,
        st.cx,
        st.cy,
        1.55,
        1.34,
        0.88,
        st.size,
        0.95,
        2.0
      );
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aStartNdc', new THREE.BufferAttribute(startNdc, 2));
    geo.setAttribute('aTargetNdc', new THREE.BufferAttribute(targetNdc, 2));
    geo.setAttribute('aArcOffset', new THREE.BufferAttribute(arcOffset, 2));
    geo.setAttribute('aTargetColor', new THREE.BufferAttribute(targetColor, 3));
    geo.setAttribute('aTargetSize', new THREE.BufferAttribute(targetSize, 1));
    geo.setAttribute('aStartSize', new THREE.BufferAttribute(startSize, 1));
    geo.setAttribute('aTargetAlpha', new THREE.BufferAttribute(targetAlpha, 1));
    geo.setAttribute('aStartAlpha', new THREE.BufferAttribute(startAlpha, 1));
    geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    geo.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));
    geo.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));

    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
    }

    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 25;
    this.particleCount = totalCount;
    this.group.add(this.points);
  }

  /**
   * Draws the sweeping golden S-curve calligraphy flourish underneath "— DQN —"
   * plus spiral end-curls, trailing stardust spray, and star anchors matching the reference image.
   */
  _drawCalligraphicFlourish(ctx, leftX, rightX, baseY, midY, topY, starAnchors, flourishSpray, scale) {
    const spanW = rightX - leftX;

    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Primary sweeping S-curve from bottom-left curl -> under DQN -> sweeping up-right into graceful scroll
    ctx.lineWidth = Math.max(1.2, 1.45 * scale);
    ctx.beginPath();
    ctx.moveTo(leftX + spanW * 0.04, baseY + 6 * scale);
    ctx.bezierCurveTo(
      leftX - spanW * 0.04,
      midY + 6 * scale,
      leftX + spanW * 0.14,
      baseY - 12 * scale,
      leftX + spanW * 0.36,
      baseY + 2 * scale
    );
    ctx.bezierCurveTo(
      leftX + spanW * 0.62,
      midY + 10 * scale,
      leftX + spanW * 0.80,
      midY - 8 * scale,
      rightX - spanW * 0.06,
      topY + 12 * scale
    );
    ctx.bezierCurveTo(
      rightX + spanW * 0.08,
      topY - 12 * scale,
      rightX + spanW * 0.12,
      topY + 20 * scale,
      rightX - spanW * 0.01,
      topY + 26 * scale
    );
    ctx.stroke();

    // Secondary delicate parallel swirl echo underneath for ribbon-like richness
    ctx.lineWidth = Math.max(0.75, 0.9 * scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(leftX + spanW * 0.18, baseY + 4 * scale);
    ctx.bezierCurveTo(
      leftX + spanW * 0.44,
      midY + 14 * scale,
      leftX + spanW * 0.72,
      midY + 4 * scale,
      rightX - spanW * 0.10,
      topY + 24 * scale
    );
    ctx.stroke();
    ctx.restore();

    // Fine golden stardust spray floating around the sweeping flourish path
    const sprayTotal = 420;
    for (let i = 0; i < sprayTotal; i++) {
      const t = Math.random();
      const bx = leftX + t * spanW * 1.04;
      const archY =
        t < 0.62
          ? baseY + Math.sin(t * Math.PI * 1.55) * (midY - baseY)
          : midY - Math.pow((t - 0.62) / 0.38, 1.15) * (midY - topY);
      const scatter = (4 + Math.random() * 14) * scale;
      const ang = Math.random() * Math.PI * 2;
      flourishSpray.push({
        cx: bx + Math.cos(ang) * scatter,
        cy: archY + Math.sin(ang) * scatter * 0.65,
        size: 1.1 + Math.random() * 1.6,
        alpha: 0.28 + Math.random() * 0.56,
      });
    }

    // Small 4-point sparkle stars nestled right along the right upward curve of the flourish
    starAnchors.push({
      cx: rightX - spanW * 0.09,
      cy: midY - (midY - topY) * 0.36,
      size: 17,
    });
    starAnchors.push({
      cx: leftX + spanW * 0.03,
      cy: midY + 2 * scale,
      size: 11,
    });
  }

  onResize() {
    this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    if (this._rebuildTimer) window.clearTimeout(this._rebuildTimer);
    this._rebuildTimer = window.setTimeout(() => {
      this._rebuildTimer = 0;
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      if (Math.abs(vw - this._builtWidth) > 12 || Math.abs(vh - this._builtHeight) > 12) {
        this._buildForViewport();
      }
    }, 160);
  }

  /**
   * Drives the 5-second (configurable via SNOW_TIMELINE.textGatherDuration)
   * snow & mist ("tuyết và khí") -> golden calligraphy gathering animation in Page 4 (SNOW).
   */
  update(elapsedTime, stateMachine, reducedMotion = false) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const realDt = this._lastUpdateMs > 0 ? Math.min(0.25, Math.max(0, (nowMs - this._lastUpdateMs) / 1000)) : 0;
    this._lastUpdateMs = nowMs;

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

    // When leaving SNOW, fade cleanly out with landscapeBlend; when entering SNOW, fade in quickly
    // so dispersed snow & mist are immediately visible as they begin gathering over textGatherDuration
    const masterFade = inSnow
      ? Math.min(1.0, this._gatherElapsed / 0.55)
      : blend * blend;

    this.group.visible = masterFade > 0.004 && Boolean(this.points);
    if (!this.group.visible) return;

    const duration = Math.max(0.25, Number(SNOW_TIMELINE.textGatherDuration) || 5.0);
    const gather = inSnow
      ? Math.max(0, Math.min(1, this._gatherElapsed / duration))
      : 1.0;

    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uMasterFade.value = masterFade;
    this.material.uniforms.uGather.value = gather;
    this.material.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
  }

  getDebugInfo() {
    return {
      visible: this.group.visible,
      particleCount: this.particleCount,
      gatherElapsed: Number(this._gatherElapsed.toFixed(2)),
      gather: Number(this.material.uniforms.uGather.value.toFixed(3)),
      masterFade: Number(this.material.uniforms.uMasterFade.value.toFixed(3)),
      fontLoaded: this._fontLoaded,
    };
  }
}
