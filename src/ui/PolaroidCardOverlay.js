import { CARD_CONFIG, PHOTO_ITEMS } from '../config.js';

const STORAGE_WISH_PREFIX = 'christmas_card_wish_v2_';
const STORAGE_SIG_PREFIX = 'christmas_card_sig_v2_';
const STORAGE_FRONT_IMG_PREFIX = 'christmas_card_front_img_v1_';
const STORAGE_BACK_IMG_PREFIX = 'christmas_card_back_img_v1_';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function createCornerFiligreeSvg(gradId) {
  return `
    <svg viewBox="0 0 84 84" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="84" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#f7e1a0"/>
          <stop offset="50%" stop-color="#d8b468"/>
          <stop offset="100%" stop-color="#b89146"/>
        </linearGradient>
      </defs>
      <!-- Mask sharp outer corner of inner frame so the vintage stepped notch reads cleanly -->
      <path d="M0 0 H14 V14 H0 Z" fill="#081529"/>
      <!-- Stepped vintage corner double-frame brackets -->
      <path d="M5 78 V13 H13 V5 H78" stroke="url(#${gradId})" stroke-width="1.45" stroke-linecap="square"/>
      <path d="M10.5 74 V18.5 H18.5 V10.5 H74" stroke="url(#${gradId})" stroke-width="1.0" stroke-opacity="0.88" stroke-linecap="square"/>
      <!-- Baroque corner scrolling tendrils -->
      <path d="M15 36 C16 25 22 18 32 16 C39 14.5 44 19 41 23 C38.5 26 33.5 24 34.5 20.5" stroke="url(#${gradId})" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M36 15 C25 16 18 22 16 32 C14.5 39 19 44 23 41 C26 38.5 24 33.5 20.5 34.5" stroke="url(#${gradId})" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M18 18 C25 20 28 24 28 30" stroke="url(#${gradId})" stroke-width="0.95" stroke-opacity="0.82" stroke-linecap="round"/>
      <path d="M18 18 C20 25 24 28 30 28" stroke="url(#${gradId})" stroke-width="0.95" stroke-opacity="0.82" stroke-linecap="round"/>
      <path d="M44 13 C50 11 54 14 58 13" stroke="url(#${gradId})" stroke-width="1.0" stroke-linecap="round"/>
      <path d="M13 44 C11 50 14 54 13 58" stroke="url(#${gradId})" stroke-width="1.0" stroke-linecap="round"/>
      <!-- Delicate corner sparkle star & dots -->
      <path class="filigree-star" d="M22.5 22.5 L24.2 18.2 L25.9 22.5 L30.2 24.2 L25.9 25.9 L24.2 30.2 L22.5 25.9 L18.2 24.2 Z" fill="#f6dfa0"/>
      <path class="filigree-star" d="M13 64 L13.8 61.5 L14.6 64 L16.4 64.8 L14.6 65.6 L13.8 68.1 L13 65.6 L11.2 64.8 Z" fill="#ebd08c"/>
      <path class="filigree-star" d="M64 13 L64.8 11.2 L65.6 13 L68.1 13.8 L65.6 14.6 L64.8 16.4 L64 14.6 L61.5 13.8 Z" fill="#ebd08c"/>
      <circle cx="48" cy="14" r="1.25" fill="#e6c880"/>
      <circle cx="14" cy="48" r="1.25" fill="#e6c880"/>
      <circle cx="33" cy="33" r="1.15" fill="#f0d590"/>
    </svg>
  `;
}

function createTopOrnamentSvg() {
  return `
    <svg viewBox="0 0 220 38" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="topStarGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fff8dc" stop-opacity="0.95"/>
          <stop offset="45%" stop-color="#f2cd78" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#f2cd78" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <!-- Left symmetric calligraphic scroll -->
      <path d="M94 19 C84 19 80 12 70 12 C60 12 54 22 42 22 C33 22 29 17 33 14 C36 12 39 14.5 37.5 17" stroke="#dfbd76" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M88 21 C78 23 72 26 62 24" stroke="#dfbd76" stroke-width="0.85" stroke-opacity="0.72" stroke-linecap="round"/>
      <!-- Right symmetric calligraphic scroll -->
      <path d="M126 19 C136 19 140 12 150 12 C160 12 166 22 178 22 C187 22 191 17 187 14 C184 12 181 14.5 182.5 17" stroke="#dfbd76" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M132 21 C142 23 148 26 158 24" stroke="#dfbd76" stroke-width="0.85" stroke-opacity="0.72" stroke-linecap="round"/>
      <!-- Radiant central 8-point starburst + stardust specks -->
      <circle cx="110" cy="19" r="15" fill="url(#topStarGlow)"/>
      <path class="filigree-star" d="M110 5 L112.1 16.2 L123 19 L112.1 21.8 L110 33 L107.9 21.8 L97 19 L107.9 16.2 Z" fill="#fff4cf"/>
      <path d="M110 11 L111.2 17.8 L117 19 L111.2 20.2 L110 27 L108.8 20.2 L103 19 L108.8 17.8 Z" transform="rotate(45 110 19)" fill="#f7da8e" fill-opacity="0.85"/>
      <circle cx="96" cy="11" r="1.2" fill="#f7e2a4"/>
      <circle cx="125" cy="12" r="1.1" fill="#f7e2a4"/>
      <circle cx="101" cy="28" r="1.0" fill="#edd088"/>
      <circle cx="121" cy="27" r="1.15" fill="#edd088"/>
      <circle cx="52" cy="16" r="1.1" fill="#e5c57e"/>
      <circle cx="168" cy="16" r="1.1" fill="#e5c57e"/>
    </svg>
  `;
}

function createBottomOrnamentSvg() {
  return `
    <svg viewBox="0 0 180 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M77 14 C68 14 64 9 54 9 C44 9 39 17 29 17 C22 17 19 13 22 10.5 C24.5 8.8 27 10.8 25.8 13" stroke="#dfbd76" stroke-width="1.15" stroke-linecap="round"/>
      <path d="M103 14 C112 14 116 9 126 9 C136 9 141 17 151 17 C158 17 161 13 158 10.5 C155.5 8.8 153 10.8 154.2 13" stroke="#dfbd76" stroke-width="1.15" stroke-linecap="round"/>
      <path class="filigree-star" d="M90 5 L92 12 L99 14 L92 16 L90 23 L88 16 L81 14 L88 12 Z" fill="#f2d68c"/>
      <circle cx="44" cy="12" r="1.1" fill="#dfbd76"/>
      <circle cx="136" cy="12" r="1.1" fill="#dfbd76"/>
    </svg>
  `;
}

function createBokehSprite(hasInnerRing) {
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size * 0.5;
  const r = size * 0.48;
  const grad = ctx.createRadialGradient(cx, cx, r * 0.05, cx, cx, r);
  grad.addColorStop(0.0, 'rgba(255, 246, 210, 0.95)');
  grad.addColorStop(0.36, 'rgba(248, 202, 108, 0.72)');
  grad.addColorStop(0.66, 'rgba(232, 162, 68, 0.28)');
  grad.addColorStop(1.0, 'rgba(220, 140, 55, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0, Math.PI * 2);
  ctx.fill();

  if (hasInnerRing) {
    ctx.fillStyle = 'rgba(255, 240, 186, 0.62)';
    ctx.beginPath();
    ctx.arc(cx, cx, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

/**
 * Interactive 3D Polaroid Greeting Card Overlay for APP_STATES.PHOTO:
 * - Animated conic-gradient metallic gold border, warm outer aura & sparkling SVG corner filigree.
 * - Front Polaroid frame with live 3D-parallax winter dark pine forest on luminous snow,
 *   deep twilight purple night sky & drifting multi-depth warm golden bokeh orbs + italic caption & date.
 * - Smooth damped 3D mouse tilt + dynamic foil sheen + click-to-flip 180° revealing poetic back face.
 * - Direct in-place wish & signature editing on the back of the card (persisted in localStorage).
 * - Fullscreen shooting stars & golden stardust burst on click/flip/save.
 */
export class PolaroidCardOverlay {
  constructor({ onRequestClose, onFrontImageChange, getReducedMotion }) {
    this.onRequestClose = onRequestClose || null;
    this.onFrontImageChange = onFrontImageChange || null;
    this.getReducedMotion = getReducedMotion || (() => false);

    this.isOpen = false;
    this.isFlipped = false;
    this.isSecretModalOpen = false;
    this.activeIndex = CARD_CONFIG.defaultPhotoIndex ?? 0;
    this.activeItem = PHOTO_ITEMS[this.activeIndex] || PHOTO_ITEMS[0];
    this._hasCustomFrontImg = false;
    this._hasCustomBackImg = false;
    this._secretTapCount = 0;
    this._secretTapTimer = 0;
    this._autoFlipTimer = 0;
    this._autoFlipDeadlineMs = 0;

    // 3D tilt damping state
    this._targetTiltX = 0;
    this._targetTiltY = 0;
    this._tiltX = 0;
    this._tiltY = 0;
    this._glareX = 50;
    this._glareY = 30;

    // Live artwork scene particles (stars, 3-layer 3D bokeh orbs, falling snow, pine silhouettes)
    this._artTime = 0;
    this._artStars = [];
    this._artBokeh = [];
    this._artSnow = [];
    this._artPinesFar = [];
    this._artPinesNear = [];
    this._bokehSoftSprite = createBokehSprite(false);
    this._bokehRingSprite = createBokehSprite(true);
    this._initWinterArtData();

    // Fullscreen shooting stars & golden stardust FX (driven by main.js's single 60 FPS rAF loop)
    this._shootingStars = [];
    this._goldDust = [];
    this._sparkleDirty = false;
    this._lastTiltStr = '';
    this._lastGlareStr = '';

    // Per-card persisted custom wish & signature (defaults to each card's own letter verbatim)
    this._wishText = '';
    this._sigText = '';

    this._bindDom();
    this._populateCornerFiligree();
    this._loadCardContent(this.activeIndex);
    this._bindEvents();
  }

  _getCardStorageId(index) {
    const item = PHOTO_ITEMS[index] || PHOTO_ITEMS[0];
    return item?.number || String(index + 1).padStart(2, '0');
  }

  _getDefaultWishForActive() {
    return (this.activeItem && this.activeItem.wish) || CARD_CONFIG.defaultWish || '';
  }

  _getDefaultSigForActive() {
    return (this.activeItem && this.activeItem.signature) || CARD_CONFIG.defaultSignature || '';
  }

  _loadCardContent(index) {
    const id = this._getCardStorageId(index);
    this._wishText = this._loadStorage(`${STORAGE_WISH_PREFIX}${id}`, this._getDefaultWishForActive());
    this._sigText = this._loadStorage(`${STORAGE_SIG_PREFIX}${id}`, this._getDefaultSigForActive());
    this._renderBackText();
  }

  _loadStorage(key, fallback) {
    try {
      const v = window.localStorage.getItem(key);
      if (v !== null && v.trim().length > 0) return v;
    } catch {}
    return fallback;
  }

  _saveStorage(key, value) {
    try {
      if (!value || !value.trim()) {
        window.localStorage.removeItem(key);
      } else {
        window.localStorage.setItem(key, value);
      }
    } catch {}
  }

  _bindDom() {
    this.overlayEl = document.getElementById('photo-card-overlay');
    this.backdropEl = document.getElementById('photo-card-backdrop');
    this.stageColumnEl = this.overlayEl ? this.overlayEl.querySelector('.card-stage-column') : null;
    this.sparkleCanvas = document.getElementById('card-sparkle-canvas');
    this.sparkleCtx = this.sparkleCanvas ? this.sparkleCanvas.getContext('2d') : null;

    this.tiltShellEl = document.getElementById('card-tilt-shell');
    this.flipperEl = document.getElementById('card-flipper');
    this.frontGlareEl = document.getElementById('card-front-glare');
    this.backGlareEl = document.getElementById('card-back-glare');

    this.artCanvas = document.getElementById('card-art-canvas');
    this.artCtx = this.artCanvas ? this.artCanvas.getContext('2d') : null;
    this.customPhotoImg = document.getElementById('card-custom-photo');
    this.polaroidFooterEl = this.overlayEl ? this.overlayEl.querySelector('.card-polaroid-footer') : null;
    this.captionEl = document.getElementById('card-caption-title');
    this.dateEl = document.getElementById('card-caption-date');

    this.backCustomPhotoImg = document.getElementById('card-back-custom-photo');
    this.backPhotoScrimEl = document.getElementById('card-back-photo-scrim');
    this.backHeaderEl = this.overlayEl ? this.overlayEl.querySelector('.card-back-header') : null;
    this.backKickerEl = document.getElementById('card-back-kicker');
    this.backTitleEl = document.getElementById('card-back-title');
    this.backDisplayEl = document.getElementById('card-back-display');
    this.backTopOrnamentEl = document.getElementById('card-back-top-ornament');
    this.backBottomOrnamentEl = document.getElementById('card-back-bottom-ornament');
    this.backWishDisplayEl = document.getElementById('card-back-wish-display');
    this.backDividerEl = document.getElementById('card-back-divider');
    this.backSigDisplayEl = document.getElementById('card-back-sig-display');

    // Hidden image uploader DOM (Shift + U or triple-click header/date)
    this.secretModalEl = document.getElementById('card-secret-upload-modal');
    this.secretTitleEl = document.getElementById('card-secret-title');
    this.btnCloseSecret = document.getElementById('btn-close-secret-upload');
    this.btnPickFrontImg = document.getElementById('btn-pick-front-img');
    this.btnClearFrontImg = document.getElementById('btn-clear-front-img');
    this.frontUploadInput = document.getElementById('card-upload-front-input');
    this.frontPreviewImg = document.getElementById('card-secret-front-preview');
    this.btnPickBackImg = document.getElementById('btn-pick-back-img');
    this.btnClearBackImg = document.getElementById('btn-clear-back-img');
    this.backUploadInput = document.getElementById('card-upload-back-input');
    this.backPreviewImg = document.getElementById('card-secret-back-preview');
  }

  _populateCornerFiligree() {
    if (!this.overlayEl) return;
    const corners = this.overlayEl.querySelectorAll('.card-corner-svg');
    corners.forEach((node, idx) => {
      node.innerHTML = createCornerFiligreeSvg(`goldFiligreeGrad_${idx}`);
    });
    if (this.backTopOrnamentEl) {
      this.backTopOrnamentEl.innerHTML = createTopOrnamentSvg();
    }
    if (this.backBottomOrnamentEl) {
      this.backBottomOrnamentEl.innerHTML = createBottomOrnamentSvg();
    }
  }

  _initWinterArtData() {
    // Deterministic seeded PRNG so the pine forest composition always looks exquisitely balanced
    let seed = 19122025;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967295;
    };

    // 46 pinprick stars across the deep twilight purple night sky
    for (let i = 0; i < 46; i++) {
      this._artStars.push({
        x: rand(),
        y: 0.03 + rand() * 0.58,
        r: 0.6 + rand() * 1.45,
        phase: rand() * Math.PI * 2,
        speed: 1.1 + rand() * 2.2,
      });
    }

    // 26 warm golden 3D bokeh orbs across 3 parallax depth planes (0=far, 1=mid, 2=near)
    for (let i = 0; i < 26; i++) {
      const layer = i < 10 ? 0 : i < 21 ? 1 : 2;
      const depth = layer === 0 ? 0.25 : layer === 1 ? 0.62 : 1.05;
      this._artBokeh.push({
        x: 0.06 + rand() * 0.88,
        y: 0.08 + rand() * 0.66,
        radius: layer === 0 ? 7 + rand() * 9 : layer === 1 ? 12 + rand() * 16 : 22 + rand() * 18,
        layer,
        depth,
        vx: (rand() - 0.5) * (0.008 + layer * 0.004),
        vy: -(0.004 + rand() * 0.009) * (0.6 + layer * 0.4),
        phase: rand() * Math.PI * 2,
        warmHue: rand(), // mixes champagne-gold, honey-amber, pale-cream gold
      });
    }

    // 32 delicate drifting snow particles inside the Polaroid frame
    for (let i = 0; i < 32; i++) {
      this._artSnow.push({
        x: rand(),
        y: rand(),
        r: 0.9 + rand() * 2.1,
        vy: 0.025 + rand() * 0.055,
        driftFreq: 0.8 + rand() * 1.4,
        phase: rand() * Math.PI * 2,
        depth: 0.55 + rand() * 0.55,
      });
    }

    // Distant silhouette pine ridge (9 soft midnight pines)
    const farXs = [0.05, 0.16, 0.27, 0.40, 0.53, 0.64, 0.77, 0.88, 0.96];
    farXs.forEach((bx, idx) => {
      this._artPinesFar.push({
        x: bx + (rand() - 0.5) * 0.03,
        h: 0.14 + (idx % 3) * 0.035 + rand() * 0.035,
        w: 0.085 + rand() * 0.035,
        tiers: 4 + (idx % 2),
      });
    });

    // Foreground rich dark winter pines standing on curved luminous white snow (7 signature pines)
    const nearSpecs = [
      { x: 0.07, h: 0.28, w: 0.145, tiers: 5 },
      { x: 0.19, h: 0.35, w: 0.165, tiers: 6 },
      { x: 0.35, h: 0.20, w: 0.115, tiers: 4 },
      { x: 0.49, h: 0.33, w: 0.160, tiers: 6 },
      { x: 0.63, h: 0.23, w: 0.125, tiers: 5 },
      { x: 0.79, h: 0.32, w: 0.155, tiers: 6 },
      { x: 0.92, h: 0.27, w: 0.140, tiers: 5 },
    ];
    this._artPinesNear = nearSpecs;
  }

  _bindEvents() {
    this._touchPressActive = false;
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onResize = this._resizeCanvases.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);

    window.addEventListener('pointerdown', this._onPointerDown, { passive: true });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    window.addEventListener('pointerup', this._onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this._onPointerUp, { passive: true });
    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onKeyDown, { capture: true });

    if (this.backdropEl) {
      this.backdropEl.addEventListener('click', (e) => {
        if (e.target === this.backdropEl && this.isOpen) {
          this.requestClose();
        }
      });
    }

    if (this.flipperEl) {
      this.flipperEl.addEventListener('click', (e) => {
        if (!this.isOpen || this.isSecretModalOpen) return;
        // Clicking inside secret triple-click triggers must NOT flip unexpectedly
        if (e.target.closest('button, .card-caption-date, .card-back-header')) {
          return;
        }
        e.stopPropagation();
        this.toggleFlip(e.clientX, e.clientY);
      });
    }

    // Secret triple-click triggers on front date label & back header to open hidden front/back image uploader
    const bindSecretTrigger = (el) => {
      if (!el) return;
      el.addEventListener('click', (e) => {
        if (!this.isOpen) return;
        e.stopPropagation();
        this._secretTapCount += 1;
        if (this._secretTapTimer) clearTimeout(this._secretTapTimer);
        if (this._secretTapCount >= 3) {
          this._secretTapCount = 0;
          this.openSecretUpload();
        } else {
          this._secretTapTimer = window.setTimeout(() => {
            this._secretTapCount = 0;
          }, 850);
        }
      });
    };
    bindSecretTrigger(this.dateEl);
    bindSecretTrigger(this.backHeaderEl);

    if (this.secretModalEl) {
      this.secretModalEl.addEventListener('click', (e) => {
        if (e.target === this.secretModalEl) {
          this.closeSecretUpload();
        }
      });
    }
    if (this.btnCloseSecret) {
      this.btnCloseSecret.addEventListener('click', () => this.closeSecretUpload());
    }
    if (this.btnPickFrontImg && this.frontUploadInput) {
      this.btnPickFrontImg.addEventListener('click', () => this.frontUploadInput.click());
      this.frontUploadInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) this._handleUploadFile(file, 'front');
        e.target.value = '';
      });
    }
    if (this.btnClearFrontImg) {
      this.btnClearFrontImg.addEventListener('click', () => this._clearCustomImage('front'));
    }
    if (this.btnPickBackImg && this.backUploadInput) {
      this.btnPickBackImg.addEventListener('click', () => this.backUploadInput.click());
      this.backUploadInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) this._handleUploadFile(file, 'back');
        e.target.value = '';
      });
    }
    if (this.btnClearBackImg) {
      this.btnClearBackImg.addEventListener('click', () => this._clearCustomImage('back'));
    }
  }

  _handleKeyDown(e) {
    if (!this.isOpen) return;

    const inInput =
      e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT');

    // Hidden shortcut: Shift + U opens/closes the secret front/back photo uploader
    if (!inInput && e.shiftKey && (e.key === 'U' || e.key === 'u')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.isSecretModalOpen) this.closeSecretUpload();
      else this.openSecretUpload();
      return;
    }

    if (e.key === 'Escape') {
      if (this.isSecretModalOpen) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.closeSecretUpload();
        return;
      }
      // Let InputFallback's Escape close PHOTO cleanly
    }
  }

  _handlePointerDown(e) {
    if (!this.isOpen || this.getReducedMotion() || this.isSecretModalOpen) return;
    if (e.pointerType === 'touch') {
      this._touchPressActive = true;
    }
  }

  _handlePointerUp(e) {
    if (e.pointerType === 'touch') {
      this._touchPressActive = false;
      this._targetTiltX = 0;
      this._targetTiltY = 0;
    }
  }

  _handlePointerMove(e) {
    if (!this.isOpen || this.getReducedMotion() || this.isSecretModalOpen) {
      this._targetTiltX = 0;
      this._targetTiltY = 0;
      return;
    }

    // On touchscreens, only tilt gently while finger is actively held down so the card always rests flat & straight
    if (e.pointerType === 'touch' && !this._touchPressActive) {
      this._targetTiltX = 0;
      this._targetTiltY = 0;
      return;
    }

    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    const nx = clamp((e.clientX / w) * 2 - 1, -1, 1);
    const ny = clamp((e.clientY / h) * 2 - 1, -1, 1);
    const tiltScale = e.pointerType === 'touch' ? 0.42 : 1.0;

    this._targetTiltY = nx * 13.5 * tiltScale;
    this._targetTiltX = -ny * 11.0 * tiltScale;
    this._glareX = clamp(50 + nx * 38 * tiltScale, 8, 92);
    this._glareY = clamp(45 + ny * 38 * tiltScale, 8, 92);
  }

  _renderBackText() {
    const num = this.activeItem?.number || String(this.activeIndex + 1).padStart(2, '0');
    const title = this.activeItem?.caption || '';

    if (this.backKickerEl) {
      this.backKickerEl.textContent = `Letter ${num} / ${String(PHOTO_ITEMS.length).padStart(2, '0')}`;
    }
    if (this.backTitleEl) {
      this.backTitleEl.textContent = `${num}. ${title}`;
    }
    if (this.backWishDisplayEl) {
      const displayWish =
        this._wishText && this._wishText.trim().length > 0
          ? this._wishText
          : this._getDefaultWishForActive();

      // Split stanzas on blank lines and place a delicate golden 4-point star (✦) between paragraphs
      const stanzas = displayWish
        .split(/\n\s*\n/)
        .map((s) => s.trim())
        .filter(Boolean);

      this.backWishDisplayEl.innerHTML = '';
      stanzas.forEach((stanza, idx) => {
        if (idx > 0) {
          const star = document.createElement('span');
          star.className = 'card-stanza-star';
          star.setAttribute('aria-hidden', 'true');
          star.textContent = '✦';
          this.backWishDisplayEl.appendChild(star);
        }
        const p = document.createElement('p');
        p.className = 'card-stanza-text';
        p.textContent = stanza;
        this.backWishDisplayEl.appendChild(p);
      });
    }

    const displaySig = (this._sigText || '').trim();
    if (this.backSigDisplayEl) {
      this.backSigDisplayEl.textContent = displaySig;
      this.backSigDisplayEl.hidden = displaySig.length === 0;
    }
    if (this.backDividerEl) {
      this.backDividerEl.hidden = displaySig.length === 0;
    }

    if (this.isOpen) {
      this._fitFrontTypography();
      this._fitBackTypography();
    }
  }

  /**
   * Automatically fits the front Polaroid caption title inside the bottom footer band
   * so long 2-line titles (such as Card 07) never clip vertically or horizontally on narrow phone screens.
   */
  _fitFrontTypography() {
    if (!this.polaroidFooterEl || !this.captionEl) return;
    if (this.polaroidFooterEl.clientHeight <= 14 || this.polaroidFooterEl.clientWidth <= 20) return;

    this.captionEl.style.fontSize = '';
    if (
      this.polaroidFooterEl.scrollHeight <= this.polaroidFooterEl.clientHeight + 1 &&
      this.captionEl.scrollWidth <= this.captionEl.clientWidth + 6
    ) {
      return;
    }

    let lo = 12.0;
    let hi = 34.0;
    let best = 14.0;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) * 0.5;
      this.captionEl.style.fontSize = `${mid.toFixed(1)}px`;
      const fitsV = this.polaroidFooterEl.scrollHeight <= this.polaroidFooterEl.clientHeight + 1;
      const fitsH = this.captionEl.scrollWidth <= this.captionEl.clientWidth + 6;
      if (fitsV && fitsH) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    this.captionEl.style.fontSize = `${Math.max(12.0, best * 0.95).toFixed(1)}px`;
  }

  /**
   * Automatically scales the back-face title and wish text to fill the available card area
   * as large and readable as possible without overflowing or clipping (works for any card length & mobile screen).
   */
  _fitBackTypography() {
    if (!this.backDisplayEl || !this.backTitleEl || !this.backWishDisplayEl) return;
    if (this.backDisplayEl.clientHeight <= 20 || this.backDisplayEl.clientWidth <= 20) return;

    let lo = 11.2;
    let hi = 40;
    let best = 16;

    for (let i = 0; i < 11; i++) {
      const mid = (lo + hi) * 0.5;
      // Match the noble editorial title-to-body ratio in the reference stationery (~1.36x)
      const titlePx = mid * 1.36;
      this.backWishDisplayEl.style.fontSize = `${mid.toFixed(1)}px`;
      this.backTitleEl.style.fontSize = `${titlePx.toFixed(1)}px`;
      if (this.backSigDisplayEl && !this.backSigDisplayEl.hidden) {
        this.backSigDisplayEl.style.fontSize = `${(mid * 0.96).toFixed(1)}px`;
      }

      const fitsVertical =
        this.backDisplayEl.scrollHeight <= this.backDisplayEl.clientHeight + 1 &&
        this.backWishDisplayEl.scrollHeight <= this.backWishDisplayEl.clientHeight + 1;
      const fitsHorizontal =
        this.backWishDisplayEl.scrollWidth <= this.backWishDisplayEl.clientWidth + 10 &&
        this.backTitleEl.scrollWidth <= this.backTitleEl.clientWidth + 10;

      if (fitsVertical && fitsHorizontal) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }

    // Apply 94% of max fitting size for refined stationery breathing room inside the double gold border
    const finalWishPx = Math.max(11.2, best * 0.94);
    const finalTitlePx = finalWishPx * 1.36;
    this.backWishDisplayEl.style.fontSize = `${finalWishPx.toFixed(1)}px`;
    this.backTitleEl.style.fontSize = `${finalTitlePx.toFixed(1)}px`;
    if (this.backSigDisplayEl && !this.backSigDisplayEl.hidden) {
      this.backSigDisplayEl.style.fontSize = `${(finalWishPx * 0.96).toFixed(1)}px`;
    }
    if (this.backKickerEl) {
      this.backKickerEl.style.fontSize = `${clamp(finalWishPx * 0.64, 12.5, 21).toFixed(1)}px`;
    }
  }

  _clearAutoFlipTimer() {
    if (this._autoFlipTimer) {
      window.clearTimeout(this._autoFlipTimer);
      this._autoFlipTimer = 0;
    }
    this._autoFlipDeadlineMs = 0;
  }

  setFlipped(flipped, burstX, burstY) {
    const next = Boolean(flipped);
    this.isFlipped = next;
    this._clearAutoFlipTimer();
    if (this.flipperEl) {
      this.flipperEl.classList.toggle('is-flipped', next);
    }

    const bx = typeof burstX === 'number' ? burstX : window.innerWidth * 0.5;
    const by = typeof burstY === 'number' ? burstY : window.innerHeight * 0.5;
    this.triggerCelestialBurst(bx, by);
  }

  toggleFlip(burstX, burstY) {
    this.setFlipped(!this.isFlipped, burstX, burstY);
  }

  requestClose() {
    if (!this.isOpen) return;
    if (this.onRequestClose) {
      this.onRequestClose();
    } else {
      this.close();
    }
  }

  _applyCustomImages(index) {
    const id = this._getCardStorageId(index);
    const frontData = this._loadStorage(`${STORAGE_FRONT_IMG_PREFIX}${id}`, '');
    const backData = this._loadStorage(`${STORAGE_BACK_IMG_PREFIX}${id}`, '');

    this._hasCustomFrontImg = Boolean(frontData);
    this._hasCustomBackImg = Boolean(backData);

    // Front photo: show uploaded custom photo if present, or card's configured photo when useLiveWinterArt is false
    const showFrontPhoto =
      this._hasCustomFrontImg || (!CARD_CONFIG.useLiveWinterArt && Boolean(this.activeItem?.url));
    this._showingFrontPhoto = showFrontPhoto;
    if (this.customPhotoImg) {
      this.customPhotoImg.hidden = !showFrontPhoto;
      if (showFrontPhoto) {
        this.customPhotoImg.src = frontData || this.activeItem.url;
        this.customPhotoImg.alt = this.activeItem?.caption || 'Christmas Card Front';
      } else {
        this.customPhotoImg.removeAttribute('src');
      }
    }
    if (this.artCanvas) {
      this.artCanvas.hidden = showFrontPhoto;
    }

    // Back photo: full-bleed background behind golden-red Belinda text with subtle dark velvet readability scrim
    if (this.backCustomPhotoImg) {
      this.backCustomPhotoImg.hidden = !this._hasCustomBackImg;
      if (this._hasCustomBackImg) {
        this.backCustomPhotoImg.src = backData;
        this.backCustomPhotoImg.alt = 'Christmas Card Back';
      } else {
        this.backCustomPhotoImg.removeAttribute('src');
      }
    }
    if (this.backPhotoScrimEl) {
      this.backPhotoScrimEl.hidden = !this._hasCustomBackImg;
    }

    // Sync hidden modal previews if open
    if (this.frontPreviewImg) {
      this.frontPreviewImg.hidden = !this._hasCustomFrontImg;
      if (this._hasCustomFrontImg) this.frontPreviewImg.src = frontData;
    }
    if (this.backPreviewImg) {
      this.backPreviewImg.hidden = !this._hasCustomBackImg;
      if (this._hasCustomBackImg) this.backPreviewImg.src = backData;
    }
  }

  openSecretUpload() {
    if (!this.isOpen || !this.secretModalEl) return;
    this.isSecretModalOpen = true;
    this._clearAutoFlipTimer();
    const num = this.activeItem?.number || String(this.activeIndex + 1).padStart(2, '0');
    if (this.secretTitleEl) {
      this.secretTitleEl.textContent = `Ảnh mặt trước & sau — Thẻ ${num}`;
    }
    this._applyCustomImages(this.activeIndex);
    this.secretModalEl.hidden = false;
  }

  closeSecretUpload() {
    this.isSecretModalOpen = false;
    if (this.secretModalEl) {
      this.secretModalEl.hidden = true;
    }
  }

  _compressImageFile(file, maxSide = 1024) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
          const cw = Math.max(1, Math.round(img.width * scale));
          const ch = Math.max(1, Math.round(img.height * scale));
          const c = document.createElement('canvas');
          c.width = cw;
          c.height = ch;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, cw, ch);
          const dataUrl = c.toDataURL('image/jpeg', 0.86);
          c.width = 0;
          c.height = 0;
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async _handleUploadFile(file, side) {
    try {
      const dataUrl = await this._compressImageFile(file, 1024);
      const id = this._getCardStorageId(this.activeIndex);
      const key = side === 'front' ? `${STORAGE_FRONT_IMG_PREFIX}${id}` : `${STORAGE_BACK_IMG_PREFIX}${id}`;
      this._saveStorage(key, dataUrl);
      this._applyCustomImages(this.activeIndex);
      if (side === 'front' && this.onFrontImageChange) {
        this.onFrontImageChange(this.activeIndex, dataUrl);
      }
      this.triggerCelestialBurst(window.innerWidth * 0.5, window.innerHeight * 0.5);
    } catch {
      // Ignore invalid or unreadable image files safely
    }
  }

  _clearCustomImage(side) {
    const id = this._getCardStorageId(this.activeIndex);
    const key = side === 'front' ? `${STORAGE_FRONT_IMG_PREFIX}${id}` : `${STORAGE_BACK_IMG_PREFIX}${id}`;
    this._saveStorage(key, '');
    this._applyCustomImages(this.activeIndex);
    if (side === 'front' && this.onFrontImageChange) {
      this.onFrontImageChange(this.activeIndex, '');
    }
  }

  /**
   * Opens the 3D central Polaroid card synchronized to `photoIndex` in PHOTO_ITEMS,
   * gliding smoothly from `originPoint` (clicked 3D Polaroid screen position) to center over ~1.0s.
   */
  open(photoIndex = CARD_CONFIG.defaultPhotoIndex, originPoint = null) {
    const idx =
      typeof photoIndex === 'number' && photoIndex >= 0 && photoIndex < PHOTO_ITEMS.length
        ? photoIndex
        : CARD_CONFIG.defaultPhotoIndex ?? 0;
    this.activeIndex = idx;
    this.activeItem = PHOTO_ITEMS[idx] || PHOTO_ITEMS[0];

    const num = this.activeItem.number || String(idx + 1).padStart(2, '0');
    if (this.captionEl) {
      this.captionEl.textContent = this.activeItem.caption || '';
    }
    if (this.dateEl) {
      this.dateEl.textContent = `✦  No. ${num} · ${this.activeItem.date || `${num} / 07`}  ✦`;
    }

    this._loadCardContent(idx);
    this._applyCustomImages(idx);

    // Position the smooth 1.0s fly-out origin directly at the clicked Polaroid's 3D screen position
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const ox = originPoint && typeof originPoint.x === 'number' ? originPoint.x : vw * 0.5;
    const oy = originPoint && typeof originPoint.y === 'number' ? originPoint.y : vh * 0.62;
    const dx = clamp(ox - vw * 0.5, -vw * 0.44, vw * 0.44);
    const dy = clamp(oy - vh * 0.5, -vh * 0.42, vh * 0.42);

    this.isOpen = true;
    this.isFlipped = false;
    this.closeSecretUpload();
    this._tiltX = 0;
    this._tiltY = 0;
    this._targetTiltX = 0;
    this._targetTiltY = 0;

    // Schedule smooth automatic flip to the back face after CARD_CONFIG.autoFlipDelay seconds (default 3.0s)
    this._clearAutoFlipTimer();
    const autoFlipDelay = Number(CARD_CONFIG.autoFlipDelay ?? 3.0);
    if (autoFlipDelay > 0) {
      const delayMs = Math.round(autoFlipDelay * 1000);
      this._autoFlipDeadlineMs = performance.now() + delayMs;
      this._autoFlipTimer = window.setTimeout(() => {
        this._autoFlipTimer = 0;
        this._autoFlipDeadlineMs = 0;
        if (!this.isOpen || this.isFlipped || this.isSecretModalOpen) return;
        this.setFlipped(true);
      }, delayMs);
    }

    if (this.flipperEl) {
      this.flipperEl.classList.remove('is-flipped');
    }
    if (this.overlayEl && this.stageColumnEl) {
      const flySec = Math.max(0.2, Number(CARD_CONFIG.flyOutDuration ?? 1.5));
      this.overlayEl.style.setProperty('--card-fly-duration', `${flySec}s`);
      this.overlayEl.hidden = false;
      this.overlayEl.setAttribute('aria-hidden', 'false');
      this.overlayEl.classList.remove('is-open');
      this.stageColumnEl.classList.add('is-instant');
      this.stageColumnEl.style.setProperty('--fly-from-x', `${dx.toFixed(1)}px`);
      this.stageColumnEl.style.setProperty('--fly-from-y', `${dy.toFixed(1)}px`);
      // Force layout at origin point before gliding smoothly over flyOutDuration (1.5s) into center stage
      void this.stageColumnEl.offsetWidth;
      this.stageColumnEl.classList.remove('is-instant');
      this.overlayEl.classList.add('is-open');
    }

    this._resizeCanvases();
    this._fitFrontTypography();
    this._fitBackTypography();
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (this.isOpen) {
          this._fitFrontTypography();
          this._fitBackTypography();
        }
      });
    }
    this.triggerCelestialBurst(ox, oy);

    if (!this._showingFrontPhoto) {
      this._renderWinterArt(0);
    }
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this._clearAutoFlipTimer();
    this.closeSecretUpload();

    if (this.overlayEl) {
      const flyMs = Math.round(Math.max(0.2, Number(CARD_CONFIG.flyOutDuration ?? 1.5)) * 1000) + 60;
      this.overlayEl.classList.remove('is-open');
      this.overlayEl.setAttribute('aria-hidden', 'true');
      window.setTimeout(() => {
        if (!this.isOpen && this.overlayEl) {
          this.overlayEl.hidden = true;
        }
      }, flyMs);
    }
  }

  /**
   * Launches shooting stars (vệt sao băng) and golden stardust (bụi vàng lấp lánh) across the entire screen.
   */
  triggerCelestialBurst(originX, originY) {
    if (this.getReducedMotion()) return;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const ox = typeof originX === 'number' ? originX : w * 0.5;
    const oy = typeof originY === 'number' ? originY : h * 0.5;

    // 1. 7–9 sweeping celestial shooting stars across screen chords
    const starCount = 8;
    for (let i = 0; i < starCount; i++) {
      const fromLeft = i % 2 === 0;
      const startX = fromLeft ? -40 + Math.random() * (w * 0.45) : w * 0.55 + Math.random() * (w * 0.45 + 40);
      const startY = Math.random() * (h * 0.52);
      const angle = fromLeft
        ? 0.24 + Math.random() * 0.42
        : Math.PI - (0.24 + Math.random() * 0.42);
      const speed = 640 + Math.random() * 440;

      this._shootingStars.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        tailLen: 120 + Math.random() * 120,
        width: 1.8 + Math.random() * 1.6,
        life: -Math.random() * 0.26, // staggered launch over 260ms
        maxLife: 0.72 + Math.random() * 0.48,
      });
    }

    // 2. 72 golden stardust sparkles radiating from click point + shimmering across screen
    const dustCount = 72;
    for (let i = 0; i < dustCount; i++) {
      const isGlobal = i >= 44;
      const ang = Math.random() * Math.PI * 2;
      const speed = isGlobal ? 35 + Math.random() * 110 : 95 + Math.random() * 290;
      const sx = isGlobal ? Math.random() * w : ox + (Math.random() - 0.5) * 34;
      const sy = isGlobal ? Math.random() * h : oy + (Math.random() - 0.5) * 34;

      this._goldDust.push({
        x: sx,
        y: sy,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - (isGlobal ? 12 : 42),
        size: 1.6 + Math.random() * 3.8,
        isStarShape: i % 3 === 0,
        hueMix: Math.random(),
        phase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 0.95 + Math.random() * 1.15,
      });
    }

    if (this.sparkleCanvas) {
      this.sparkleCanvas.style.visibility = 'visible';
    }
  }

  _resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    if (this.sparkleCanvas && this.sparkleCtx) {
      const w = Math.max(window.innerWidth || 1, 1);
      const h = Math.max(window.innerHeight || 1, 1);
      this.sparkleCanvas.width = Math.floor(w * dpr);
      this.sparkleCanvas.height = Math.floor(h * dpr);
      this.sparkleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this._shootingStars.length === 0 && this._goldDust.length === 0) {
        this.sparkleCanvas.style.visibility = 'hidden';
      }
    }

    if (this.artCanvas && this.artCtx) {
      const rect = this.artCanvas.getBoundingClientRect();
      const aw = Math.max(Math.round(rect.width), 240);
      const ah = Math.max(Math.round(rect.height), 240);
      this.artCanvas.width = Math.floor(aw * dpr);
      this.artCanvas.height = Math.floor(ah * dpr);
      this.artCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._artCssW = aw;
      this._artCssH = ah;
    }

    if (this.isOpen) {
      this._fitFrontTypography();
      this._fitBackTypography();
    }
  }

  /**
   * Synchronized update driven directly by main.js's single 60 FPS requestAnimationFrame loop.
   * Zero CPU/GPU work when card is closed and all shooting stars/dust have finished fading.
   */
  update(dt) {
    const hasFx = this._shootingStars.length > 0 || this._goldDust.length > 0;
    if (!this.isOpen && !hasFx) {
      if (this._sparkleDirty && this.sparkleCtx) {
        this.sparkleCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        this._sparkleDirty = false;
        if (this.sparkleCanvas) this.sparkleCanvas.style.visibility = 'hidden';
      }
      return;
    }

    if (this.isOpen) {
      this._updateTilt(dt);
      // Skip redrawing hidden front winter art canvas while flipped or showing a photo on the front face
      if (!this.isFlipped && !this._showingFrontPhoto) {
        this._renderWinterArt(dt);
      }
    }

    this._renderCelestialFx(dt);
  }

  _updateTilt(dt) {
    const alpha = 1 - Math.exp(-8.5 * dt);
    this._tiltX += (this._targetTiltX - this._tiltX) * alpha;
    this._tiltY += (this._targetTiltY - this._tiltY) * alpha;

    const tiltStr = `rotateX(${this._tiltX.toFixed(2)}deg) rotateY(${this._tiltY.toFixed(2)}deg)`;
    if (this.tiltShellEl && tiltStr !== this._lastTiltStr) {
      this._lastTiltStr = tiltStr;
      this.tiltShellEl.style.transform = tiltStr;
    }

    const tx = ((this._glareX - 50) * 0.55).toFixed(1);
    const ty = ((this._glareY - 50) * 0.55).toFixed(1);
    const glareStr = `translate3d(${tx}%, ${ty}%, 0)`;
    if (glareStr !== this._lastGlareStr) {
      this._lastGlareStr = glareStr;
      if (this.frontGlareEl) this.frontGlareEl.style.transform = glareStr;
      if (this.backGlareEl) this.backGlareEl.style.transform = `translate3d(${(-Number(tx)).toFixed(1)}%, ${ty}%, 0)`;
    }
  }

  /**
   * Renders the artistic winter dark pine forest on luminous white snow, deep twilight purple sky,
   * and 3D-depth moving warm golden bokeh orbs directly onto the front Polaroid canvas.
   */
  _renderWinterArt(dt) {
    if (!this.artCtx || !this.artCanvas) return;
    if (!CARD_CONFIG.useLiveWinterArt) return;

    const w = this._artCssW || 300;
    const h = this._artCssH || 300;
    const ctx = this.artCtx;
    const reduced = this.getReducedMotion();

    if (!reduced) {
      this._artTime += dt;
    }

    // Parallax offset driven smoothly by card 3D tilt (gives unmistakable depth inside the Polaroid window!)
    const px = (this._tiltY / 13.5) * 14.0;
    const py = (-this._tiltX / 11.0) * 10.0;

    // 1. Deep twilight purple-violet night sky with subtle warm dusk horizon glow
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.80);
    skyGrad.addColorStop(0.0, '#130c22');
    skyGrad.addColorStop(0.38, '#261438');
    skyGrad.addColorStop(0.72, '#431f44');
    skyGrad.addColorStop(0.92, '#69364f');
    skyGrad.addColorStop(1.0, '#854e59');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle twilight violet nebula shimmer
    const nebula = ctx.createRadialGradient(
      w * 0.52 - px * 0.25,
      h * 0.34 - py * 0.2,
      w * 0.04,
      w * 0.52 - px * 0.25,
      h * 0.34 - py * 0.2,
      w * 0.62
    );
    nebula.addColorStop(0.0, 'rgba(138, 72, 138, 0.24)');
    nebula.addColorStop(0.55, 'rgba(72, 34, 88, 0.10)');
    nebula.addColorStop(1.0, 'rgba(19, 12, 34, 0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, w, h);

    // 2. Twinkling night stars (far parallax)
    for (let i = 0; i < this._artStars.length; i++) {
      const s = this._artStars[i];
      const tw = 0.45 + 0.55 * Math.sin(this._artTime * s.speed + s.phase);
      const sx = s.x * w - px * 0.35;
      const sy = s.y * h - py * 0.35;
      ctx.fillStyle = `rgba(255, 246, 232, ${(0.32 + tw * 0.62).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Helper for warm glowing 3D bokeh orb (uses pre-baked sprite for 60 FPS zero-gradient-alloc drawing)
    const drawBokehOrb = (b) => {
      if (!reduced) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y < -0.10) b.y = 0.78;
        if (b.x < -0.10) b.x = 1.10;
        if (b.x > 1.10) b.x = -0.10;
      }
      const bx = b.x * w + px * (b.depth - 0.35);
      const by = b.y * h + py * (b.depth - 0.35);
      const pulse = 0.86 + 0.14 * Math.sin(this._artTime * 1.45 + b.phase);
      const drawR = b.radius * 1.75 * pulse * (w / 320);

      const sprite = b.layer === 1 ? this._bokehRingSprite : this._bokehSoftSprite;
      ctx.globalAlpha = b.layer === 0 ? 0.42 : b.layer === 1 ? 0.74 : 0.48;
      ctx.drawImage(sprite, bx - drawR, by - drawR, drawR * 2, drawR * 2);
    };

    // 3. Far & mid golden 3D bokeh orbs behind foreground pines
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < this._artBokeh.length; i++) {
      if (this._artBokeh[i].layer < 2) drawBokehOrb(this._artBokeh[i]);
    }
    ctx.restore();

    // 4. Distant snow hill & dark blue-green silhouette pine ridge (mid parallax)
    const hillBackY = h * 0.72 + py * 0.22;
    ctx.fillStyle = '#c9d7ea';
    ctx.beginPath();
    ctx.moveTo(-24, h);
    ctx.quadraticCurveTo(w * 0.32 + px * 0.22, hillBackY - h * 0.055, w + 24, hillBackY + h * 0.02);
    ctx.lineTo(w + 24, h);
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < this._artPinesFar.length; i++) {
      const p = this._artPinesFar[i];
      this._drawLayeredPine(
        ctx,
        p.x * w + px * 0.26,
        hillBackY + h * 0.015,
        p.w * w,
        p.h * h,
        p.tiers,
        '#162432',
        '#25394a',
        false
      );
    }

    // 5. Foreground curved luminous white snowdrift (near parallax)
    const snowFrontY = h * 0.745 + py * 0.55;
    const snowGrad = ctx.createLinearGradient(0, snowFrontY - h * 0.05, 0, h);
    snowGrad.addColorStop(0.0, '#f3f7ff');
    snowGrad.addColorStop(0.42, '#dde8f6');
    snowGrad.addColorStop(1.0, '#c6d6ea');
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(-28, h + 16);
    ctx.lineTo(-28, snowFrontY + h * 0.035);
    ctx.quadraticCurveTo(w * 0.48 + px * 0.55, snowFrontY - h * 0.068, w + 28, snowFrontY + h * 0.042);
    ctx.lineTo(w + 28, h + 16);
    ctx.closePath();
    ctx.fill();

    // Subtle warm golden light reflection across the crest of the white snow
    const snowWarm = ctx.createRadialGradient(
      w * 0.5 + px * 0.45,
      snowFrontY - h * 0.02,
      w * 0.04,
      w * 0.5 + px * 0.45,
      snowFrontY + h * 0.02,
      w * 0.48
    );
    snowWarm.addColorStop(0.0, 'rgba(255, 224, 158, 0.26)');
    snowWarm.addColorStop(1.0, 'rgba(255, 224, 158, 0)');
    ctx.fillStyle = snowWarm;
    ctx.fillRect(0, snowFrontY - h * 0.1, w, h * 0.35);

    // 6. Foreground dark winter pines standing cleanly on the luminous white snow
    for (let i = 0; i < this._artPinesNear.length; i++) {
      const p = this._artPinesNear[i];
      const baseX = p.x * w + px * 0.72;
      const curveT = p.x - 0.48;
      const baseY = snowFrontY - h * 0.028 + curveT * curveT * h * 0.24 + (i % 2) * h * 0.018;

      // Soft blue-slate pine shadow cast onto white snow
      ctx.fillStyle = 'rgba(42, 62, 92, 0.22)';
      ctx.beginPath();
      ctx.ellipse(baseX + p.w * w * 0.1, baseY + 2, p.w * w * 0.48, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      this._drawLayeredPine(
        ctx,
        baseX,
        baseY,
        p.w * w,
        p.h * h,
        p.tiers,
        '#091820',
        '#142c38',
        true
      );
    }

    // 7. Near dreamy foreground bokeh flares & delicate drifting snow specks
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < this._artBokeh.length; i++) {
      if (this._artBokeh[i].layer === 2) drawBokehOrb(this._artBokeh[i]);
    }
    ctx.restore();

    for (let i = 0; i < this._artSnow.length; i++) {
      const sn = this._artSnow[i];
      if (!reduced) {
        sn.y += sn.vy * dt;
        if (sn.y > 1.04) {
          sn.y = -0.04;
          sn.x = (sn.x + 0.37) % 1;
        }
      }
      const sway = Math.sin(this._artTime * sn.driftFreq + sn.phase) * 5.5;
      const sx = sn.x * w + sway + px * sn.depth;
      const sy = sn.y * h + py * sn.depth;
      ctx.fillStyle = 'rgba(255, 252, 246, 0.72)';
      ctx.beginPath();
      ctx.arc(sx, sy, sn.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawLayeredPine(ctx, cx, baseY, width, height, tiers, darkColor, highlightColor, snowTips) {
    // Slender trunk peeking subtly into snow
    ctx.fillStyle = '#0c1319';
    ctx.fillRect(cx - width * 0.055, baseY - height * 0.14, width * 0.11, height * 0.16);

    for (let t = 0; t < tiers; t++) {
      const frac = t / Math.max(tiers - 1, 1);
      const tierY = baseY - height * (0.10 + frac * 0.68);
      const tipY = tierY - height * (0.34 - frac * 0.10);
      const halfW = width * 0.54 * (1 - frac * 0.58);

      ctx.fillStyle = t % 2 === 0 ? darkColor : highlightColor;
      ctx.beginPath();
      ctx.moveTo(cx, tipY);
      ctx.quadraticCurveTo(cx + halfW * 0.45, (tipY + tierY) * 0.56, cx + halfW, tierY);
      ctx.quadraticCurveTo(cx, tierY - 3.5, cx - halfW, tierY);
      ctx.quadraticCurveTo(cx - halfW * 0.45, (tipY + tierY) * 0.56, cx, tipY);
      ctx.closePath();
      ctx.fill();

      // Delicate moonlit frost dust along upper branch edges
      if (snowTips && t >= 1) {
        ctx.strokeStyle = 'rgba(220, 236, 255, 0.22)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx - halfW * 0.72, tierY - 2);
        ctx.quadraticCurveTo(cx, tipY + (tierY - tipY) * 0.45, cx + halfW * 0.72, tierY - 2);
        ctx.stroke();
      }
    }
  }

  _renderCelestialFx(dt) {
    if (!this.sparkleCtx || !this.sparkleCanvas) return;
    const hasStars = this._shootingStars.length > 0;
    const hasDust = this._goldDust.length > 0;

    if (!hasStars && !hasDust) {
      if (this._sparkleDirty) {
        this.sparkleCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        this._sparkleDirty = false;
        if (this.sparkleCanvas) this.sparkleCanvas.style.visibility = 'hidden';
      }
      return;
    }

    const ctx = this.sparkleCtx;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    this._sparkleDirty = true;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Shooting Stars with tapered glowing golden-white tails & 4-point starhead
    for (let i = this._shootingStars.length - 1; i >= 0; i--) {
      const s = this._shootingStars[i];
      s.life += dt;
      if (s.life < 0) continue;
      if (s.life >= s.maxLife) {
        this._shootingStars.splice(i, 1);
        continue;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 95 * dt; // subtle graceful arc

      const t = s.life / s.maxLife;
      const alpha = Math.sin(Math.min(1, t) * Math.PI) * 0.96;
      const speed = Math.max(1, Math.hypot(s.vx, s.vy));
      const dx = s.vx / speed;
      const dy = s.vy / speed;
      const tailX = s.x - dx * s.tailLen;
      const tailY = s.y - dy * s.tailLen;

      const grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
      grad.addColorStop(0.0, `rgba(255, 252, 232, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.28, `rgba(255, 218, 122, ${(alpha * 0.78).toFixed(3)})`);
      grad.addColorStop(0.70, `rgba(235, 168, 56, ${(alpha * 0.28).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(235, 168, 56, 0)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      // Bright 4-point star flare at meteor head
      this._drawFourPointStar(ctx, s.x, s.y, s.width * 3.8, `rgba(255, 250, 224, ${alpha.toFixed(3)})`);
    }

    // 2. Golden Stardust Sparkles drifting & twinkling across the screen
    for (let i = this._goldDust.length - 1; i >= 0; i--) {
      const p = this._goldDust[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this._goldDust.splice(i, 1);
        continue;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 115 * dt;
      p.vx *= Math.exp(-1.55 * dt);

      const t = p.life / p.maxLife;
      const twinkle = 0.55 + 0.45 * Math.sin(p.life * 15 + p.phase);
      const alpha = (1 - t) * (1 - t * 0.65) * 0.92 * twinkle;
      const sz = p.size * (1 - t * 0.35);

      const color =
        p.hueMix > 0.5
          ? `rgba(255, 236, 168, ${alpha.toFixed(3)})`
          : `rgba(248, 198, 88, ${alpha.toFixed(3)})`;

      if (p.isStarShape) {
        this._drawFourPointStar(ctx, p.x, p.y, sz * 2.1, color);
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _drawFourPointStar(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.closePath();
    ctx.fill();
  }

  getDebugInfo() {
    const autoFlipPending = Boolean(this._autoFlipTimer);
    const autoFlipRemaining = autoFlipPending
      ? Number(Math.max(0, (this._autoFlipDeadlineMs - performance.now()) / 1000).toFixed(2))
      : 0;
    return {
      isOpen: this.isOpen,
      isFlipped: this.isFlipped,
      autoFlipPending,
      autoFlipRemaining,
      isSecretModalOpen: this.isSecretModalOpen,
      activeIndex: this.activeIndex,
      hasCustomFrontImg: this._hasCustomFrontImg,
      hasCustomBackImg: this._hasCustomBackImg,
      caption: this.activeItem?.caption || '',
      date: this.activeItem?.date || '',
      wish: this._wishText,
      signature: this._sigText,
      shootingStarCount: this._shootingStars.length,
      goldDustCount: this._goldDust.length,
    };
  }

  dispose() {
    this._clearAutoFlipTimer();
    this.close();
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown, { capture: true });
  }
}
