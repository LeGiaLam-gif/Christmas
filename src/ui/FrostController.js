import * as THREE from 'three';
import { frost } from '../config.js';
import { FrostPostPass } from '../layers/FrostPostPass.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Fast deterministic 2D value noise for pre-baking static 2-layer frost texture once
function hash2(ix, iy) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Interactive FROST ("cửa kính đọng sương") Opening Controller.
 *
 * Supports:
 * - Cách A (default, `frost.method === 'A'`):
 *     Attaches `FrostPostPass` to `PostProcessing` (2-pass separable optical blur at <= half-res, DPR <= 1.5),
 *     wipes an offscreen 2D mask canvas (updating `CanvasTexture` ONLY when dirty), and mixes razor-sharp
 *     live 3D scene vs real blurred bokeh + pre-baked 2-layer frost noise & 4-corner ice crystals.
 * - Cách B (fallback, `frost.method === 'B'`):
 *     Renders procedural frost + faux bokeh directly on a 2D canvas and wipes via `destination-out`.
 *
 * Full 4-Beat Timeline:
 *   Beat 1 (OPEN): Full frost over live rotating bokeh tree; icy-white HTML copy fades out over 0%->25% cleared.
 *   Beat 2 (WIPING / MELTING / AUTO_MELT):
 *     - Drag/swipe (mouse or touch, `>= 6px`): soft circular brush (`frost.brushRadius * shortEdge`) with linear
 *       interpolation + 20–30 falling wipe-edge ice-dust sparkles; `64x64` probe triggers Beat 3 at `38%`.
 *     - Tap (`< 6px`) or `Enter`/`Space`: `1.6s` ease-out expanding warm circle melts all frost cleanly.
 *     - Idle `5.0s`: `2.0s` gentle auto-melt so viewer never gets stuck.
 *     - First interaction or auto-clear fires `onFirstInteraction()` for optional `music-box.mp3` fade-in.
 *   Beat 3 (BURST, `1.65s` easeInOutCubic):
 *     - Remaining corner frost shatters into 40–60 icy crystal shards flying outward to edges & fading.
 *     - Frost UV scales `1.0 -> 1.12`, mask loosens & opacity -> 0 (stepping through windowpane feel).
 *   Beat 4 (CLEAN_PAUSE `0.5s` -> COMPLETE):
 *     - Detaches & disposes `FrostPostPass` immediately upon clearing, holds crystal-clear scene `0.5s`,
 *       then invokes `onComplete()` to fade-in + slide-up main HUD and unlock TREE/1-4/hand gestures.
 */
export class FrostController {
  constructor({
    postProcessing,
    getReducedMotion,
    onFirstInteraction,
    onComplete,
  }) {
    this.postProcessing = postProcessing;
    this.getReducedMotion = getReducedMotion || (() => false);
    this.onFirstInteraction = onFirstInteraction || null;
    this.onComplete = onComplete || null;

    this.method = frost.method === 'B' ? 'B' : 'A';
    this.disposed = false;
    this.lowPerf = false;

    // Timeline state: 'OPEN' | 'MELTING' | 'AUTO_MELT' | 'BURST' | 'REDUCED_FADE' | 'CLEAN_PAUSE' | 'DONE'
    this.phase = 'OPEN';
    this.phaseElapsed = 0;
    this.phaseDuration = 0;
    this.idleElapsed = 0;
    this.clearedRatio = 0;
    this._hasFiredInteraction = false;
    this._maskDirty = false;
    this._lastSampleMs = 0;
    this._tabHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;

    // Frame-time monitor for weak-GPU auto-downgrade (1/4 mask+blur & drop noise layer 2)
    this._perfWarmupFrames = 0;
    this._perfSampleCount = 0;
    this._perfDtSum = 0;

    // Pointer interaction state (unified mouse + touch)
    this._activePointerId = null;
    this._startX = 0;
    this._startY = 0;
    this._lastX = 0;
    this._lastY = 0;
    this._dragDistance = 0;
    this._startedSwipe = false;

    // Warm-circle melt state (tap / Enter / Space)
    this._meltCenterUv = new THREE.Vector2(0.5, 0.5);
    this._meltMaxRadius = 1.6;
    this._meltShatterSpawned = false;

    // 2D Particle overlays on #frost-fx-canvas
    this._wipeDust = [];      // capped at 28 active self-destructing sparkles along wipe rim
    this._burstShards = [];   // 40–60 outward-flying crystal shards during Beat 3

    // DOM references
    this.stageEl = document.getElementById('frost-stage');
    this.fxCanvas = document.getElementById('frost-fx-canvas');
    this.fxCtx = this.fxCanvas ? this.fxCanvas.getContext('2d') : null;
    this.copyEl = document.getElementById('frost-copy');
    this.headlineEl = document.getElementById('frost-headline');
    this.promptTextEl = document.getElementById('frost-prompt-text');
    this.skipBtnEl = document.getElementById('btn-frost-skip');

    // Viewport dimensions (CSS pixels)
    this.cssWidth = Math.max(window.innerWidth || 1, 1);
    this.cssHeight = Math.max(window.innerHeight || 1, 1);

    // Offscreen mask, pattern, and tiny 64x64 probe canvas
    this.maskCanvas = document.createElement('canvas');
    this.maskCtx = this.maskCanvas.getContext('2d');
    this.maskTexture = null;

    this.patternCanvas = document.createElement('canvas');
    this.patternCtx = this.patternCanvas.getContext('2d');
    this.patternTexture = null;

    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = 64;
    this.sampleCanvas.height = 64;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true });

    // Cách B dedicated 2D frost surface (only allocated if frost.method === 'B')
    this.methodBCanvas = null;
    this.methodBCtx = null;

    // Cách A post-processing pass
    this.frostPass = null;

    this._initCopy();
    this._allocateSurfaces(false);
    this._attachVisualPipeline();
    this._showStage();
    this._bindEvents();
  }

  _initCopy() {
    if (this.headlineEl) {
      this.headlineEl.textContent = frost.headline;
    }
    if (this.promptTextEl) {
      this.promptTextEl.textContent = frost.prompt;
    }
    if (this.skipBtnEl) {
      const canSkip = frost.allowSkip !== false;
      this.skipBtnEl.textContent = frost.skipLabel || 'Skip';
      this.skipBtnEl.hidden = !canSkip;
      this.skipBtnEl.classList.toggle('is-hidden', !canSkip);
    }
    if (this.copyEl) {
      this.copyEl.style.opacity = '1';
      this.copyEl.style.visibility = 'visible';
    }
  }

  _getDprCapped() {
    return Math.min(window.devicePixelRatio || 1, 1.5);
  }

  _getMaskDims(cssW, cssH) {
    const dpr = this._getDprCapped();
    const scale = this.lowPerf ? 0.25 : 0.5;
    return {
      w: Math.max(32, Math.floor(cssW * dpr * scale)),
      h: Math.max(32, Math.floor(cssH * dpr * scale)),
    };
  }

  _allocateSurfaces(preserveMask) {
    let snapshot = null;
    if (preserveMask && this.maskCanvas.width > 0 && this.maskCanvas.height > 0) {
      snapshot = document.createElement('canvas');
      snapshot.width = this.maskCanvas.width;
      snapshot.height = this.maskCanvas.height;
      const sctx = snapshot.getContext('2d');
      sctx.drawImage(this.maskCanvas, 0, 0);
    }

    // 1. Mask canvas (half-res, or 1/4-res in weak-GPU mode; DPR <= 1.5)
    const { w: mw, h: mh } = this._getMaskDims(this.cssWidth, this.cssHeight);
    this.maskCanvas.width = mw;
    this.maskCanvas.height = mh;
    this.maskCtx.globalCompositeOperation = 'source-over';
    if (snapshot) {
      this.maskCtx.drawImage(snapshot, 0, 0, mw, mh);
      snapshot.width = 0;
      snapshot.height = 0;
    } else {
      this.maskCtx.fillStyle = '#ffffff';
      this.maskCtx.fillRect(0, 0, mw, mh);
    }

    if (this.maskTexture) {
      this.maskTexture.dispose();
    }
    this.maskTexture = new THREE.CanvasTexture(this.maskCanvas);
    this.maskTexture.minFilter = THREE.LinearFilter;
    this.maskTexture.magFilter = THREE.LinearFilter;
    this.maskTexture.generateMipmaps = false;
    this.maskTexture.needsUpdate = true;
    this._maskDirty = false;

    // 2. Pre-baked static frost pattern (R=2-layer noise, G=4-corner ice crystals, B=corner+center thickness)
    this._bakeFrostPattern();

    if (this.patternTexture) {
      this.patternTexture.dispose();
    }
    this.patternTexture = new THREE.CanvasTexture(this.patternCanvas);
    this.patternTexture.minFilter = THREE.LinearFilter;
    this.patternTexture.magFilter = THREE.LinearFilter;
    this.patternTexture.generateMipmaps = false;
    this.patternTexture.needsUpdate = true;

    // 3. FX overlay canvas (capped at DPR <= 1.5)
    this._resizeFxCanvas();

    // 4. Cách B fallback canvas if requested
    if (this.method === 'B') {
      this._buildMethodBCanvas(preserveMask);
    }
  }

  _resizeFxCanvas() {
    if (!this.fxCanvas) return;
    const dpr = this._getDprCapped();
    this.fxCanvas.width = Math.max(1, Math.floor(this.cssWidth * dpr));
    this.fxCanvas.height = Math.max(1, Math.floor(this.cssHeight * dpr));
    if (this.fxCtx) {
      this.fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  /**
   * Pre-bakes the frost texture ONCE into an offscreen canvas:
   * - Red channel: 2-layer crystalline frost noise (Layer 2 skipped on weak GPUs)
   * - Green channel: intricate frost ferns & ice dendrites dense in all 4 corners
   * - Blue channel: frost density map (dense at 4 corners, gently thicker in center)
   */
  _bakeFrostPattern() {
    const aspect = this.cssWidth / Math.max(this.cssHeight, 1);
    const maxLong = this.lowPerf ? 320 : 512;
    let pw;
    let ph;
    if (aspect >= 1) {
      pw = maxLong;
      ph = Math.max(96, Math.round(maxLong / aspect));
    } else {
      ph = maxLong;
      pw = Math.max(96, Math.round(maxLong * aspect));
    }

    this.patternCanvas.width = pw;
    this.patternCanvas.height = ph;
    const ctx = this.patternCtx;
    const img = ctx.createImageData(pw, ph);
    const data = img.data;
    const includeLayer2 = !this.lowPerf;

    for (let y = 0; y < ph; y++) {
      const v = y / Math.max(ph - 1, 1);
      const dy = v - 0.5;
      for (let x = 0; x < pw; x++) {
        const u = x / Math.max(pw - 1, 1);
        const dx = u - 0.5;

        // Layer 1: organic frosted-glass vapor clouds (2 octaves)
        const n1a = valueNoise2D(u * 9.5 + 3.1, v * 9.5 + 7.4);
        const n1b = valueNoise2D(u * 21.0 + 19.3, v * 21.0 + 11.7);
        let noiseVal = n1a * 0.64 + n1b * 0.36;

        // Layer 2: crisp micro-ice grain (omitted on weak GPUs)
        if (includeLayer2) {
          const n2a = valueNoise2D(u * 54.0 + 41.2, v * 54.0 + 29.8);
          const n2b = valueNoise2D(u * 112.0 + 73.1, v * 112.0 + 51.4);
          const fine = n2a * 0.58 + n2b * 0.42;
          noiseVal = noiseVal * 0.62 + fine * 0.38;
        }

        // Corner & edge distance for thick winter frost framing
        const cornerDist = Math.hypot(dx * 1.48, dy * 1.48);
        const cornerWeight = smoothstep(0.42, 1.02, cornerDist);

        // Gently thicker frost haze near center ("tâm hơi dày hơn")
        const centerHaze = 0.28 * Math.exp(-(dx * dx * 4.4 + dy * dy * 4.4));

        const thickness = clamp(
          0.22 + cornerWeight * 0.56 + centerHaze + (n1a - 0.5) * 0.24,
          0.08,
          1.0
        );

        // Subtle base crystalline frost sparkles in G channel before fern overlay
        const baseCrystal = clamp(
          cornerWeight * (0.28 + 0.42 * n1b) + (includeLayer2 ? Math.max(0, noiseVal - 0.66) * 0.65 : 0),
          0,
          0.75
        );

        const idx = (y * pw + x) * 4;
        data[idx] = Math.round(clamp(noiseVal, 0, 1) * 255);
        data[idx + 1] = Math.round(baseCrystal * 255);
        data[idx + 2] = Math.round(thickness * 255);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw branching crystalline ice ferns ONLY into the Green channel using additive 'lighter'
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    const shortSide = Math.min(pw, ph);
    const drawIceFern = (ox, oy, angle, len, depth, seed) => {
      if (depth <= 0 || len < 3.5) return;
      const ex = ox + Math.cos(angle) * len;
      const ey = oy + Math.sin(angle) * len;

      ctx.strokeStyle = `rgba(0, ${Math.round(135 + depth * 28)}, 0, ${(0.16 + depth * 0.08).toFixed(2)})`;
      ctx.lineWidth = Math.max(0.7, depth * 0.65);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      const steps = depth >= 3 ? 4 : 3;
      for (let i = 1; i <= steps; i++) {
        const frac = i / (steps + 0.6);
        const bx = ox + (ex - ox) * frac;
        const by = oy + (ey - oy) * frac;
        const spread = 0.52 + hash2(seed + i * 7, depth * 13) * 0.24;
        const subLen = len * (0.56 - frac * 0.22);
        drawIceFern(bx, by, angle + spread, subLen, depth - 1, seed + i * 19);
        drawIceFern(bx, by, angle - spread, subLen, depth - 1, seed + i * 31);
      }
    };

    const corners = [
      { x: 0, y: 0, baseAng: Math.PI * 0.25 },
      { x: pw, y: 0, baseAng: Math.PI * 0.75 },
      { x: 0, y: ph, baseAng: -Math.PI * 0.25 },
      { x: pw, y: ph, baseAng: -Math.PI * 0.75 },
    ];

    const frondsPerCorner = this.lowPerf ? 5 : 8;
    const fernDepth = this.lowPerf ? 2 : 3;
    corners.forEach((c, ci) => {
      for (let k = 0; k < frondsPerCorner; k++) {
        const t = frondsPerCorner > 1 ? k / (frondsPerCorner - 1) - 0.5 : 0;
        const ang = c.baseAng + t * 1.48 + (hash2(ci * 17 + k, 5) - 0.5) * 0.22;
        const len = shortSide * (0.16 + hash2(ci * 23 + k, 9) * 0.22);
        const ox = c.x + (hash2(ci * 13 + k, 3) - 0.5) * shortSide * 0.06;
        const oy = c.y + (hash2(ci * 29 + k, 7) - 0.5) * shortSide * 0.06;
        drawIceFern(ox, oy, ang, len, fernDepth, ci * 101 + k * 29);
      }
    });

    // Organic irregular frost wisps clinging near the corners along top/bottom edges
    const edgeClusters = this.lowPerf ? 4 : 8;
    for (let i = 0; i < edgeClusters; i++) {
      const sideBias = i % 2 === 0 ? 0.08 + hash2(i, 41) * 0.22 : 0.70 + hash2(i, 43) * 0.22;
      const topLen = shortSide * (0.055 + hash2(i, 47) * 0.075);
      const topAng = Math.PI * 0.5 + (sideBias < 0.5 ? -0.38 : 0.38) + (hash2(i, 53) - 0.5) * 0.55;
      drawIceFern(sideBias * pw, 0, topAng, topLen, 2, 500 + i * 11);

      const botBias = i % 2 === 0 ? 0.08 + hash2(i, 59) * 0.22 : 0.70 + hash2(i, 61) * 0.22;
      const botLen = shortSide * (0.055 + hash2(i, 67) * 0.075);
      const botAng = -Math.PI * 0.5 + (botBias < 0.5 ? 0.38 : -0.38) + (hash2(i, 71) - 0.5) * 0.55;
      drawIceFern(botBias * pw, ph, botAng, botLen, 2, 700 + i * 13);
    }

    ctx.restore();
  }

  _buildMethodBCanvas(preserveMask) {
    if (!this.methodBCanvas && this.stageEl) {
      this.methodBCanvas = document.createElement('canvas');
      this.methodBCanvas.className = 'frost-fx-canvas';
      this.methodBCanvas.style.zIndex = '0';
      this.stageEl.insertBefore(this.methodBCanvas, this.fxCanvas || this.stageEl.firstChild);
      this.methodBCtx = this.methodBCanvas.getContext('2d');
    }
    if (!this.methodBCanvas || !this.methodBCtx) return;

    const dpr = this._getDprCapped();
    const w = Math.max(1, Math.floor(this.cssWidth * dpr * 0.5));
    const h = Math.max(1, Math.floor(this.cssHeight * dpr * 0.5));
    this.methodBCanvas.width = w;
    this.methodBCanvas.height = h;

    const ctx = this.methodBCtx;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);

    // Base frosted winter veil (#0f1c2e -> #cfe8ff) at opacity <= 0.75 + soft faux bokeh teal/gold glow
    ctx.fillStyle = 'rgba(15, 28, 46, 0.74)';
    ctx.fillRect(0, 0, w, h);

    const gTeal = ctx.createRadialGradient(w * 0.5, h * 0.48, 0, w * 0.5, h * 0.48, Math.min(w, h) * 0.36);
    gTeal.addColorStop(0, 'rgba(79, 216, 192, 0.24)');
    gTeal.addColorStop(0.55, 'rgba(207, 232, 255, 0.14)');
    gTeal.addColorStop(1, 'rgba(15, 28, 46, 0)');
    ctx.fillStyle = gTeal;
    ctx.fillRect(0, 0, w, h);

    ctx.globalAlpha = 0.26;
    ctx.drawImage(this.patternCanvas, 0, 0, w, h);
    ctx.globalAlpha = 1;

    if (preserveMask) {
      // Re-apply already wiped regions via mask
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(this.maskCanvas, 0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  _attachVisualPipeline() {
    if (this.method === 'A' && this.postProcessing) {
      this.frostPass = new FrostPostPass(
        this.cssWidth,
        this.cssHeight,
        this.maskTexture,
        this.patternTexture,
        clamp(frost.opacity ?? 0.72, 0.0, 0.95),
        frost.blurStrength ?? 1.45
      );
      this.postProcessing.attachFrostPass(this.frostPass);
    }
  }

  _showStage() {
    if (!this.stageEl) return;
    this.stageEl.hidden = false;
    this.stageEl.classList.remove('is-non-interactive');
  }

  _bindEvents() {
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onTouchBlock = this._handleTouchBlock.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onSkipClick = this._handleSkipClick.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);

    if (this.stageEl) {
      this.stageEl.addEventListener('pointerdown', this._onPointerDown);
      this.stageEl.addEventListener('touchstart', this._onTouchBlock, { passive: false });
      this.stageEl.addEventListener('touchmove', this._onTouchBlock, { passive: false });
    }
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('keydown', this._onKeyDown, { capture: true });
    document.addEventListener('visibilitychange', this._onVisibilityChange);

    if (this.skipBtnEl) {
      this.skipBtnEl.addEventListener('click', this._onSkipClick);
    }
  }

  _fireFirstInteraction() {
    if (this._hasFiredInteraction) return;
    this._hasFiredInteraction = true;
    if (this.onFirstInteraction) {
      this.onFirstInteraction();
    }
  }

  _handleVisibilityChange() {
    this._tabHidden = Boolean(document.hidden);
  }

  _handleTouchBlock(e) {
    if (this.disposed || this.phase !== 'OPEN') return;
    if (this.skipBtnEl && (e.target === this.skipBtnEl || this.skipBtnEl.contains(e.target))) {
      return;
    }
    e.preventDefault();
  }

  _handleSkipClick(e) {
    if (frost.allowSkip === false) return;
    e.stopPropagation();
    this.skip();
  }

  _handleKeyDown(e) {
    if (this.disposed || this.phase === 'DONE') return;

    if (e.key === 'Escape') {
      if (frost.allowSkip === false) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.skip();
      return;
    }

    if (this.phase === 'OPEN' && (e.key === 'Enter' || e.key === ' ' || e.code === 'Space')) {
      if (frost.tapToClear === false) return;
      if (this.skipBtnEl && document.activeElement === this.skipBtnEl) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      this._triggerWarmMelt(this.cssWidth * 0.5, this.cssHeight * 0.5);
    }
  }

  _handlePointerDown(e) {
    if (this.disposed || this.phase !== 'OPEN') return;
    if (this.skipBtnEl && (e.target === this.skipBtnEl || this.skipBtnEl.contains(e.target))) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this._activePointerId !== null) return;

    this._activePointerId = e.pointerId;
    this._startX = e.clientX;
    this._startY = e.clientY;
    this._lastX = e.clientX;
    this._lastY = e.clientY;
    this._dragDistance = 0;
    this._startedSwipe = false;
    this.idleElapsed = 0;

    if (this.stageEl && this.stageEl.setPointerCapture) {
      try {
        this.stageEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointers
      }
    }
  }

  _handlePointerMove(e) {
    if (this.disposed || this.phase !== 'OPEN') return;
    if (this._activePointerId !== e.pointerId) return;

    const x = e.clientX;
    const y = e.clientY;
    this.idleElapsed = 0;

    const distFromStart = Math.hypot(x - this._startX, y - this._startY);
    if (distFromStart > this._dragDistance) {
      this._dragDistance = distFromStart;
    }

    // Swipe starts once movement crosses 6px so clean taps (<6px) launch an unblemished warm circle
    if (this._dragDistance >= 6) {
      if (!this._startedSwipe) {
        this._startedSwipe = true;
        this._fireFirstInteraction();
        this._wipeSegment(this._startX, this._startY, x, y);
      } else {
        this._wipeSegment(this._lastX, this._lastY, x, y);
      }
      this._lastX = x;
      this._lastY = y;

      const now = performance.now();
      if (now - this._lastSampleMs >= 75) {
        this._lastSampleMs = now;
        this._recomputeClearedRatio();
      }
    }
  }

  _handlePointerUp(e) {
    if (this._activePointerId !== e.pointerId) return;
    this._activePointerId = null;

    if (this.disposed || this.phase !== 'OPEN') return;

    if (!this._startedSwipe && this._dragDistance < 6) {
      // Single tap/click (< 6px drag) -> expanding warm circle melts entire frost if frost.tapToClear is enabled
      if (frost.tapToClear !== false) {
        this._triggerWarmMelt(e.clientX, e.clientY);
      }
    } else if (this._startedSwipe) {
      this._recomputeClearedRatio();
    }
  }

  _wipeSegment(x0, y0, x1, y1) {
    const shortSide = Math.min(this.cssWidth, this.cssHeight);
    const isPortrait = this.cssWidth / Math.max(this.cssHeight, 1) < 0.88;
    const mobileScale = isPortrait ? (frost.mobileBrushScale ?? 1.38) : 1.0;
    const brushCssR = Math.max(18, shortSide * (frost.brushRadius || 0.09) * mobileScale);
    const step = Math.max(4, brushCssR * 0.22);
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const count = Math.max(1, Math.ceil(dist / step));

    const sx = this.maskCanvas.width / this.cssWidth;
    const sy = this.maskCanvas.height / this.cssHeight;
    const brushMaskR = brushCssR * ((sx + sy) * 0.5);

    const ctx = this.maskCtx;
    ctx.globalCompositeOperation = 'source-over';

    for (let i = 0; i <= count; i++) {
      const t = count > 0 ? i / count : 1;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const mx = cx * sx;
      const my = cy * sy;

      const grad = ctx.createRadialGradient(mx, my, brushMaskR * 0.05, mx, my, brushMaskR * 1.12);
      grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.82)');
      grad.addColorStop(0.36, 'rgba(0, 0, 0, 0.52)');
      grad.addColorStop(0.72, 'rgba(0, 0, 0, 0.18)');
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, brushMaskR * 1.12, 0, Math.PI * 2);
      ctx.fill();

      if (this.method === 'B' && this.methodBCtx) {
        const bx = cx * (this.methodBCanvas.width / this.cssWidth);
        const by = cy * (this.methodBCanvas.height / this.cssHeight);
        const br = brushCssR * (this.methodBCanvas.width / this.cssWidth);
        const bctx = this.methodBCtx;
        bctx.save();
        bctx.globalCompositeOperation = 'destination-out';
        const bgrad = bctx.createRadialGradient(bx, by, br * 0.14, bx, by, br);
        bgrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.95)');
        bgrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.60)');
        bgrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
        bctx.fillStyle = bgrad;
        bctx.beginPath();
        bctx.arc(bx, by, br, 0, Math.PI * 2);
        bctx.fill();
        bctx.restore();
      }
    }

    this._maskDirty = true;

    // Spawn 20–30 capped sparkling ice-dust particles drifting along the wipe rim
    if (!this.getReducedMotion() && dist > 3) {
      this._spawnWipeEdgeDust(x1, y1, brushCssR);
    }
  }

  _spawnWipeEdgeDust(cx, cy, brushCssR) {
    const maxDust = 28;
    const toSpawn = Math.min(2, maxDust - this._wipeDust.length);
    for (let i = 0; i < toSpawn; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = brushCssR * (0.72 + Math.random() * 0.32);
      this._wipeDust.push({
        x: cx + Math.cos(ang) * rad,
        y: cy + Math.sin(ang) * rad,
        vx: Math.cos(ang) * (10 + Math.random() * 22) + (Math.random() - 0.5) * 14,
        vy: 18 + Math.random() * 44,
        size: 1.4 + Math.random() * 2.4,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /**
   * Samples wiped area using a tiny 64x64 offscreen probe (4,096 pixels — never full-res readback).
   */
  _recomputeClearedRatio() {
    if (this.disposed) return 0;
    this.sampleCtx.drawImage(this.maskCanvas, 0, 0, 64, 64);
    const data = this.sampleCtx.getImageData(0, 0, 64, 64).data;
    let clearedAcc = 0;
    const total = 64 * 64;
    for (let i = 0; i < data.length; i += 4) {
      clearedAcc += 1 - data[i] / 255;
    }
    this.clearedRatio = clamp(clearedAcc / total, 0, 1);
    this._syncCopyOpacity(this.clearedRatio);

    if (this.phase === 'OPEN' && this.clearedRatio >= (frost.clearThreshold || 0.38)) {
      this._beginBeat3Burst();
    }
    return this.clearedRatio;
  }

  _syncCopyOpacity(progressVal) {
    if (!this.copyEl) return;
    // Copy fades out completely by 25% cleared (or 25% into warm melt / auto-melt)
    const op = clamp(1 - progressVal / 0.25, 0, 1);
    this.copyEl.style.opacity = op.toFixed(3);
    this.copyEl.style.visibility = op <= 0.004 ? 'hidden' : 'visible';
  }

  _triggerWarmMelt(clientX, clientY) {
    if (this.phase !== 'OPEN') return;
    this._activePointerId = null;
    this._fireFirstInteraction();

    if (this.skipBtnEl) this.skipBtnEl.classList.add('is-hidden');
    if (this.stageEl) this.stageEl.classList.add('is-non-interactive');

    if (this.getReducedMotion()) {
      this.phase = 'REDUCED_FADE';
      this.phaseElapsed = 0;
      this.phaseDuration = 1.0;
      return;
    }

    const ux = clamp(clientX / Math.max(this.cssWidth, 1), 0, 1);
    const uy = clamp(1 - clientY / Math.max(this.cssHeight, 1), 0, 1); // WebGL bottom-up UV
    this._meltCenterUv.set(ux, uy);

    const aspect = this.cssWidth / Math.max(this.cssHeight, 1);
    const corners = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    let maxDist = 0;
    for (const [cx, cy] of corners) {
      const d = Math.hypot((cx - ux) * aspect, cy - uy);
      if (d > maxDist) maxDist = d;
    }
    this._meltMaxRadius = maxDist + 0.28;
    this._meltShatterSpawned = false;

    if (this.frostPass) {
      this.frostPass.compositeMat.uniforms.uMeltCenter.value.copy(this._meltCenterUv);
      this.frostPass.compositeMat.uniforms.uMeltEdge.value = 0.22;
      this.frostPass.compositeMat.uniforms.uMeltRadius.value = 0.001;
    }

    this.phase = 'MELTING';
    this.phaseElapsed = 0;
    this.phaseDuration = 1.6;
  }

  _beginAutoMelt() {
    if (this.phase !== 'OPEN') return;
    this._activePointerId = null;
    this._fireFirstInteraction();

    if (this.skipBtnEl) this.skipBtnEl.classList.add('is-hidden');
    if (this.stageEl) this.stageEl.classList.add('is-non-interactive');

    if (this.getReducedMotion()) {
      this.phase = 'REDUCED_FADE';
      this.phaseElapsed = 0;
      this.phaseDuration = 1.0;
      return;
    }

    this.phase = 'AUTO_MELT';
    this.phaseElapsed = 0;
    this.phaseDuration = 2.0;
  }

  _beginBeat3Burst() {
    if (this.phase !== 'OPEN') return;
    this._activePointerId = null;
    if (this.skipBtnEl) this.skipBtnEl.classList.add('is-hidden');
    if (this.stageEl) this.stageEl.classList.add('is-non-interactive');
    this._syncCopyOpacity(1);

    if (this.getReducedMotion()) {
      this.phase = 'REDUCED_FADE';
      this.phaseElapsed = 0;
      this.phaseDuration = 1.0;
      return;
    }

    this._spawnCornerCrystalBurst(52);
    this.phase = 'BURST';
    this.phaseElapsed = 0;
    this.phaseDuration = 1.65;
  }

  /**
   * Spawns 40–60 white crystalline ice shards around the remaining frosted corners/edges,
   * bursting outward toward the window frame and fading away cleanly during Beat 3.
   */
  _spawnCornerCrystalBurst(count = 52) {
    this._burstShards.length = 0;
    const w = this.cssWidth;
    const h = this.cssHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;

    for (let i = 0; i < count; i++) {
      // Cluster 75% of shards near the 4 frosted corners and 25% around edges
      let x;
      let y;
      if (i < count * 0.75) {
        const corner = i % 4;
        const spreadX = w * (0.04 + Math.random() * 0.24);
        const spreadY = h * (0.04 + Math.random() * 0.24);
        x = corner === 0 || corner === 2 ? spreadX : w - spreadX;
        y = corner === 0 || corner === 1 ? spreadY : h - spreadY;
      } else {
        const edge = i % 4;
        if (edge === 0) {
          x = Math.random() * w;
          y = h * (0.03 + Math.random() * 0.14);
        } else if (edge === 1) {
          x = Math.random() * w;
          y = h * (0.83 + Math.random() * 0.14);
        } else if (edge === 2) {
          x = w * (0.03 + Math.random() * 0.14);
          y = Math.random() * h;
        } else {
          x = w * (0.83 + Math.random() * 0.14);
          y = Math.random() * h;
        }
      }

      const outX = x - cx;
      const outY = y - cy;
      const len = Math.max(1, Math.hypot(outX, outY));
      const speed = 135 + Math.random() * 220;

      this._burstShards.push({
        x,
        y,
        vx: (outX / len) * speed + (Math.random() - 0.5) * 42,
        vy: (outY / len) * speed + (Math.random() - 0.5) * 42,
        size: 3.0 + Math.random() * 5.8,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 5.2,
        life: 0,
        maxLife: 1.05 + Math.random() * 0.55,
      });
    }
  }

  _enterCleanPause() {
    // Detach & free FrostPostPass immediately so the 0.5s clean pause already has zero GPU frost overhead
    this._detachFrostVisuals();
    this._syncCopyOpacity(1);
    if (this.skipBtnEl) this.skipBtnEl.classList.add('is-hidden');
    if (this.stageEl) this.stageEl.classList.add('is-non-interactive');

    this.phase = 'CLEAN_PAUSE';
    this.phaseElapsed = 0;
    this.phaseDuration = 0.5;
  }

  _detachFrostVisuals() {
    if (this.frostPass && this.postProcessing) {
      this.postProcessing.detachFrostPass();
      this.frostPass = null;
    }
    if (this.methodBCanvas && this.methodBCanvas.parentNode) {
      this.methodBCanvas.parentNode.removeChild(this.methodBCanvas);
      this.methodBCanvas.width = 0;
      this.methodBCanvas.height = 0;
      this.methodBCanvas = null;
      this.methodBCtx = null;
    }
  }

  _finishComplete() {
    if (this.phase === 'DONE') return;
    this.phase = 'DONE';
    const cb = this.onComplete;
    this.dispose();
    if (cb) {
      cb();
    }
  }

  skip() {
    if (this.disposed || this.phase === 'DONE') return;
    this._finishComplete();
  }

  _maybeDowngradeWeakGpu(dt) {
    if (this.lowPerf || this.phase !== 'OPEN' || this._tabHidden) return;
    this._perfWarmupFrames += 1;
    if (this._perfWarmupFrames <= 6) return;

    this._perfSampleCount += 1;
    this._perfDtSum += dt;

    if (this._perfSampleCount >= 20) {
      const avgDt = this._perfDtSum / this._perfSampleCount;
      const thresholdDt = this.cssWidth <= 500 ? 0.038 : 0.030;
      if (avgDt > thresholdDt) {
        this.lowPerf = true;
        this._allocateSurfaces(true);
        if (this.frostPass) {
          this.frostPass.setTextures(this.maskTexture, this.patternTexture);
          this.frostPass.setLowPerfMode(true, this.cssWidth, this.cssHeight);
        }
      }
      this._perfSampleCount = 0;
      this._perfDtSum = 0;
    }
  }

  resize(cssWidth, cssHeight) {
    if (this.disposed) return;
    this.cssWidth = Math.max(cssWidth || 1, 1);
    this.cssHeight = Math.max(cssHeight || 1, 1);

    // Rebuild mask & pattern preserving exact wiped strokes & cleared ratio
    this._allocateSurfaces(true);
    if (this.frostPass) {
      this.frostPass.setTextures(this.maskTexture, this.patternTexture);
      this.frostPass.resizeCss(this.cssWidth, this.cssHeight);
    }
  }

  update(dt) {
    if (this.disposed || this.phase === 'DONE') return;

    // Tab switch guard: freeze timers while hidden so timeline never skews
    if (this._tabHidden) return;

    // Upload CanvasTexture ONLY when a new stroke actually modified the mask
    if (this._maskDirty && this.maskTexture) {
      this.maskTexture.needsUpdate = true;
      this._maskDirty = false;
    }

    this._maybeDowngradeWeakGpu(dt);

    if (this.phase === 'OPEN') {
      const autoDelay = frost.autoClearDelay ?? 5.0;
      if (autoDelay > 0) {
        this.idleElapsed += dt;
        if (this.idleElapsed >= autoDelay) {
          this._beginAutoMelt();
        }
      }
    } else if (this.phase === 'MELTING') {
      this.phaseElapsed += dt;
      const rawT = clamp(this.phaseElapsed / this.phaseDuration, 0, 1);
      const eased = easeOutCubic(rawT);

      this._syncCopyOpacity(rawT);

      if (this.frostPass) {
        const u = this.frostPass.compositeMat.uniforms;
        u.uMeltRadius.value = eased * this._meltMaxRadius;
        u.uScale.value = 1.0 + 0.07 * easeInOutCubic(rawT);
        u.uGlobalFade.value = 1.0 - smoothstep(0.76, 1.0, rawT);
      } else if (this.methodBCanvas) {
        this.methodBCanvas.style.opacity = String(clamp(1 - eased, 0, 1));
      }

      if (!this._meltShatterSpawned && rawT >= 0.65 && !this.getReducedMotion()) {
        this._meltShatterSpawned = true;
        this._spawnCornerCrystalBurst(44);
      }

      if (rawT >= 1.0) {
        this._enterCleanPause();
      }
    } else if (this.phase === 'AUTO_MELT') {
      this.phaseElapsed += dt;
      const rawT = clamp(this.phaseElapsed / this.phaseDuration, 0, 1);
      const eased = easeInOutCubic(rawT);

      this._syncCopyOpacity(Math.max(this.clearedRatio, rawT));

      if (this.frostPass) {
        const u = this.frostPass.compositeMat.uniforms;
        u.uGlobalFade.value = 1.0 - eased;
        u.uMaskLoosen.value = eased * 0.85;
        u.uScale.value = 1.0 + 0.09 * eased;
      } else if (this.methodBCanvas) {
        this.methodBCanvas.style.opacity = String(clamp(1 - eased, 0, 1));
      }

      if (rawT >= 1.0) {
        this._enterCleanPause();
      }
    } else if (this.phase === 'BURST') {
      this.phaseElapsed += dt;
      const rawT = clamp(this.phaseElapsed / this.phaseDuration, 0, 1);
      const eased = easeInOutCubic(rawT);

      if (this.frostPass) {
        const u = this.frostPass.compositeMat.uniforms;
        u.uScale.value = 1.0 + 0.12 * eased; // 1.0 -> 1.12 step-through-windowpane feel
        u.uMaskLoosen.value = eased;
        u.uGlobalFade.value = 1.0 - eased;
      } else if (this.methodBCanvas) {
        this.methodBCanvas.style.transform = `scale(${(1 + 0.12 * eased).toFixed(4)})`;
        this.methodBCanvas.style.opacity = String(clamp(1 - eased, 0, 1));
      }

      if (rawT >= 1.0) {
        this._enterCleanPause();
      }
    } else if (this.phase === 'REDUCED_FADE') {
      this.phaseElapsed += dt;
      const rawT = clamp(this.phaseElapsed / this.phaseDuration, 0, 1);
      this._syncCopyOpacity(1);

      if (this.frostPass) {
        const u = this.frostPass.compositeMat.uniforms;
        u.uScale.value = 1.0;
        u.uMaskLoosen.value = 0.0;
        u.uGlobalFade.value = 1.0 - rawT;
      } else if (this.methodBCanvas) {
        this.methodBCanvas.style.opacity = String(clamp(1 - rawT, 0, 1));
      }

      if (rawT >= 1.0) {
        this._enterCleanPause();
      }
    } else if (this.phase === 'CLEAN_PAUSE') {
      this.phaseElapsed += dt;
      if (this.phaseElapsed >= this.phaseDuration) {
        this._finishComplete();
        return;
      }
    }

    this._renderFxParticles(dt);
  }

  _renderFxParticles(dt) {
    if (!this.fxCtx || !this.fxCanvas) return;

    const hasDust = this._wipeDust.length > 0;
    const hasShards = this._burstShards.length > 0;
    if (!hasDust && !hasShards) {
      if (this._fxCanvasDirty) {
        this.fxCtx.clearRect(0, 0, this.cssWidth, this.cssHeight);
        this._fxCanvasDirty = false;
      }
      return;
    }

    const ctx = this.fxCtx;
    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);
    this._fxCanvasDirty = true;

    // 1. Wipe-edge falling ice-dust sparkles (20–30 active cap, self-destructing)
    for (let i = this._wipeDust.length - 1; i >= 0; i--) {
      const p = this._wipeDust[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this._wipeDust.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 26 * dt;
      p.vx *= Math.exp(-1.8 * dt);

      const t = p.life / p.maxLife;
      const twinkle = 0.65 + 0.35 * Math.sin(p.life * 16 + p.phase);
      const alpha = (1 - t) * (1 - t) * 0.85 * twinkle;
      const r = p.size * (1 - t * 0.35);

      ctx.fillStyle = `rgba(220, 242, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Beat 3 outward-bursting icy crystal shards (40–60 shards)
    for (let i = this._burstShards.length - 1; i >= 0; i--) {
      const s = this._burstShards[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this._burstShards.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-0.55 * dt);
      s.vy *= Math.exp(-0.55 * dt);
      s.angle += s.spin * dt;

      const t = s.life / s.maxLife;
      const alpha = smoothstep(0, 0.12, t) * (1 - smoothstep(0.45, 1.0, t)) * 0.88;
      const sz = s.size * (1 - t * 0.25);

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = `rgba(224, 244, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.lineTo(sz * 0.48, 0);
      ctx.lineTo(0, sz);
      ctx.lineTo(-sz * 0.48, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  getDebugInfo() {
    return {
      active: !this.disposed && this.phase !== 'DONE',
      phase: this.phase,
      method: this.method,
      lowPerf: this.lowPerf,
      clearedRatio: Number(this.clearedRatio.toFixed(4)),
      wipeDustCount: this._wipeDust.length,
      burstShardCount: this._burstShards.length,
    };
  }

  /**
   * Complete teardown: detaches & disposes FrostPostPass, disposes CanvasTextures,
   * frees offscreen canvases (width=height=0), clears particles & removes all listeners.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    this._detachFrostVisuals();

    if (this.stageEl) {
      this.stageEl.removeEventListener('pointerdown', this._onPointerDown);
      this.stageEl.removeEventListener('touchstart', this._onTouchBlock);
      this.stageEl.removeEventListener('touchmove', this._onTouchBlock);
      this.stageEl.hidden = true;
      this.stageEl.classList.remove('is-non-interactive');
    }
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown, { capture: true });
    document.removeEventListener('visibilitychange', this._onVisibilityChange);

    if (this.skipBtnEl) {
      this.skipBtnEl.removeEventListener('click', this._onSkipClick);
      this.skipBtnEl.classList.remove('is-hidden');
    }

    if (this.maskTexture) {
      this.maskTexture.dispose();
      this.maskTexture = null;
    }
    if (this.patternTexture) {
      this.patternTexture.dispose();
      this.patternTexture = null;
    }

    // Release 2D backing buffers to prevent memory leaks across repeated cycles
    this.maskCanvas.width = 0;
    this.maskCanvas.height = 0;
    this.patternCanvas.width = 0;
    this.patternCanvas.height = 0;
    this.sampleCanvas.width = 0;
    this.sampleCanvas.height = 0;
    if (this.fxCanvas) {
      this.fxCanvas.width = 0;
      this.fxCanvas.height = 0;
    }

    this._wipeDust.length = 0;
    this._burstShards.length = 0;
  }
}
