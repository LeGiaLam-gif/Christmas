import { APP_STATES, AUDIO_CONFIG } from '../config.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Encodes local audio paths safely for BOTH Vite dev/build (`decodeURI`) and `server.mjs` (`decodeURIComponent`).
 * Important: uses `encodeURI` rather than `encodeURIComponent` per segment because Vite's static
 * middleware decodes with `decodeURI`, which leaves `%2C` (`,`) and `%26` (`&`) encoded and would
 * otherwise fail to match filenames containing commas or ampersands!
 */
function encodeAudioUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str) return '';
  if (/^(https?:|data:|blob:)/i.test(str)) {
    return str;
  }
  let normalized = str;
  try {
    normalized = decodeURI(str);
  } catch {
    normalized = str;
  }
  return encodeURI(normalized).replace(/#/g, '%23').replace(/\?/g, '%3F');
}

const ACTIVATION_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'click', 'touchend', 'keydown'];

/**
 * Ambient Background Music Controller driven entirely by `AUDIO_CONFIG` in `src/config.js`.
 *
 * Features:
 * - Pure HTMLAudioElement streaming (zero WebGL main-thread stutter, works with both Vite and server.mjs).
 * - Automatic start on first valid browser user activation (frost swipe, mouse click/drag, touch, or keypress).
 * - Real-time smooth fade-in, fade-out, and per-scene volume ducking/swelling (`FROST`, `TREE`, `EXPLODE`, `PHOTO`, `SNOW`).
 * - Optional pause/resume on tab visibility changes (`pauseWhenTabHidden`).
 * - Syncs all speaker toggle buttons (`[data-audio-toggle]`).
 */
export class BackgroundAudio {
  constructor({ toggleButtons = [], initialState = APP_STATES.TREE } = {}) {
    this.enabled = Boolean(AUDIO_CONFIG && AUDIO_CONFIG.enabled && AUDIO_CONFIG.url);
    this.toggleButtons = toggleButtons.filter(Boolean);
    this.currentState = initialState;

    this.audio = null;
    this.resolvedUrl = '';
    this.isLoaded = false;
    this.hasError = false;
    this.errorMessage = '';
    this._triedViteFallback = false;

    this.isPlaying = false;
    this.isUserMuted = false;
    this._hasStartedOnce = false;
    this._appliedStartTime = false;
    this._wasPlayingBeforeHide = false;
    this._pendingPauseAfterFade = false;
    this._playRequestInFlight = false;
    this._wantsPlayWhenReady = false;
    this._listenersAttached = false;

    this.currentVolume = 0;
    this.targetVolume = 0;
    this._rampDuration = Math.max(0.05, Number(AUDIO_CONFIG.fadeInDuration) || 1.6);
    this._lastTickMs = typeof performance !== 'undefined' ? performance.now() : 0;

    this._onFirstGesture = this._handleFirstGesture.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._onToggleClick = this._handleToggleClick.bind(this);

    if (!this.enabled) {
      this._setButtonsVisible(false);
      return;
    }

    this._initAudioElement();
    this._bindControls();
    this._syncButtonUI();
  }

  _initAudioElement() {
    this.resolvedUrl = encodeAudioUrl(AUDIO_CONFIG.url);
    const audio = new Audio();
    audio.preload = 'auto';
    audio.loop = AUDIO_CONFIG.loop !== false;
    audio.playbackRate = clamp(Number(AUDIO_CONFIG.playbackRate) || 1.0, 0.5, 2.0);
    audio.volume = 0;
    audio.src = this.resolvedUrl;

    audio.addEventListener('loadedmetadata', () => {
      this.isLoaded = true;
      this.hasError = false;
      this.errorMessage = '';
      this._applyInitialStartTime();
      this._syncButtonUI();
    });

    audio.addEventListener('canplay', () => {
      this.isLoaded = true;
      this.hasError = false;
      this.errorMessage = '';
      this._syncButtonUI();
      if (this._wantsPlayWhenReady && !this.isUserMuted && audio.paused && !this._playRequestInFlight) {
        this._wantsPlayWhenReady = false;
        this._playWithFade(Math.max(0.1, Number(AUDIO_CONFIG.fadeInDuration) || 1.6));
      }
    });

    audio.addEventListener('play', () => {
      this.isPlaying = true;
      this._syncButtonUI();
    });

    audio.addEventListener('playing', () => {
      this.isPlaying = true;
      this._hasStartedOnce = true;
      this._playRequestInFlight = false;
      this._detachFirstGestureListeners();
      this._syncButtonUI();
    });

    audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this._syncButtonUI();
    });

    audio.addEventListener('error', () => {
      // If running under Vite (which serves public/ at root '/sounds/...'), automatically retry once without '/public'
      if (!this._triedViteFallback && /^\/public\//i.test(this.resolvedUrl)) {
        this._triedViteFallback = true;
        this.resolvedUrl = this.resolvedUrl.replace(/^\/public/i, '');
        audio.src = this.resolvedUrl;
        audio.load();
        return;
      }
      const code = audio.error ? audio.error.code : 'unknown';
      this.hasError = true;
      this.isLoaded = false;
      this.isPlaying = false;
      this._playRequestInFlight = false;
      this.errorMessage = `Không tải được file nhạc (code ${code}): ${this.resolvedUrl}`;
      console.warn('[BackgroundAudio]', this.errorMessage);
      this._syncButtonUI();
    });

    this.audio = audio;
  }

  _applyInitialStartTime() {
    if (!this.audio || this._appliedStartTime) return;
    const startSec = Math.max(0, Number(AUDIO_CONFIG.startTime) || 0);
    if (startSec <= 0) {
      this._appliedStartTime = true;
      return;
    }
    const dur = this.audio.duration;
    if (Number.isFinite(dur) && dur > 0) {
      this.audio.currentTime = Math.min(startSec, Math.max(0, dur - 0.5));
      this._appliedStartTime = true;
    }
  }

  _bindControls() {
    const showBtn = AUDIO_CONFIG.showToggleButton !== false;
    this._setButtonsVisible(showBtn);

    for (const btn of this.toggleButtons) {
      btn.addEventListener('click', this._onToggleClick);
    }

    if (AUDIO_CONFIG.autoStartOnFirstInteraction !== false) {
      this._attachFirstGestureListeners();
    }

    if (AUDIO_CONFIG.pauseWhenTabHidden !== false) {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  _attachFirstGestureListeners() {
    if (this._listenersAttached) return;
    this._listenersAttached = true;
    for (const evt of ACTIVATION_EVENTS) {
      window.addEventListener(evt, this._onFirstGesture, { capture: true, passive: true });
    }
  }

  _detachFirstGestureListeners() {
    if (!this._listenersAttached) return;
    this._listenersAttached = false;
    for (const evt of ACTIVATION_EVENTS) {
      window.removeEventListener(evt, this._onFirstGesture, { capture: true });
    }
  }

  _handleFirstGesture(e) {
    if (!this.enabled || this.hasError || this.isUserMuted) return;
    // Ignore clicks on the toggle button itself so mute/play never double-triggers
    if (e && e.target && typeof e.target.closest === 'function' && e.target.closest('[data-audio-toggle]')) {
      return;
    }
    // Let dedicated 'm' mute toggle key handle itself cleanly
    if (e && e.type === 'keydown' && (e.key === 'm' || e.key === 'M')) {
      return;
    }
    this.startFromInteraction();
  }

  _handleToggleClick(e) {
    if (e) e.stopPropagation();
    this.toggle();
  }

  _handleVisibilityChange() {
    if (!this.enabled || !this.audio || this.hasError) return;
    if (document.hidden) {
      this._wasPlayingBeforeHide = !this.audio.paused && !this.isUserMuted && !this._pendingPauseAfterFade;
      if (this._wasPlayingBeforeHide) {
        this.audio.pause();
        this.currentVolume = 0;
        this.audio.volume = 0;
      }
    } else if (this._wasPlayingBeforeHide && !this.isUserMuted) {
      this._wasPlayingBeforeHide = false;
      this._playWithFade(Math.min(1.2, Math.max(0.35, Number(AUDIO_CONFIG.fadeInDuration) || 1.6)));
    }
  }

  _computeTargetVolume(stateName = this.currentState) {
    const base = clamp(Number(AUDIO_CONFIG.volume) || 0, 0, 1);
    const scales = AUDIO_CONFIG.sceneVolumeScale || {};
    const rawScale = scales[stateName];
    const scale = typeof rawScale === 'number' && Number.isFinite(rawScale) ? rawScale : 1.0;
    return clamp(base * scale, 0, 1);
  }

  /**
   * Starts ambient playback cleanly from any trusted user interaction (frost swipe, mouse, touch, keyboard).
   */
  startFromInteraction() {
    if (!this.enabled || !this.audio || this.hasError || this.isUserMuted) return;
    if (this._playRequestInFlight) return;
    if (!this.audio.paused && !this._pendingPauseAfterFade) {
      this._detachFirstGestureListeners();
      return;
    }
    const fadeSec = this._hasStartedOnce
      ? Math.min(1.0, Math.max(0.25, Number(AUDIO_CONFIG.fadeInDuration) || 1.0))
      : Math.max(0.1, Number(AUDIO_CONFIG.fadeInDuration) || 1.6);
    this._playWithFade(fadeSec);
  }

  _playWithFade(fadeDurationSec) {
    if (!this.audio || this.hasError) return;
    if (this._playRequestInFlight) return;

    this._pendingPauseAfterFade = false;
    this._applyInitialStartTime();
    this.audio.playbackRate = clamp(Number(AUDIO_CONFIG.playbackRate) || 1.0, 0.5, 2.0);
    this.audio.loop = AUDIO_CONFIG.loop !== false;
    this.audio.muted = false;

    const target = this._computeTargetVolume();
    this.targetVolume = target;
    this._rampDuration = Math.max(0.05, fadeDurationSec);
    if (this.audio.paused) {
      // Start at a tiny non-zero floor so sound begins smoothly with zero perceived dead gap
      this.currentVolume = Math.min(target, 0.03);
      this.audio.volume = this.currentVolume;
    }

    this._playRequestInFlight = true;
    const playPromise = this.audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          this._playRequestInFlight = false;
          this._wantsPlayWhenReady = false;
          this._hasStartedOnce = true;
          this.isPlaying = true;
          this._detachFirstGestureListeners();
          this._syncButtonUI();
        })
        .catch((err) => {
          this._playRequestInFlight = false;
          this.isPlaying = false;
          // If interrupted while switching to fallback URL, mark to resume as soon as ready
          if (err && err.name === 'AbortError') {
            this._wantsPlayWhenReady = true;
          }
          // Keep activation listeners attached so the very next pointerup/click/tap starts playback cleanly
          this._attachFirstGestureListeners();
          this._syncButtonUI();
        });
    } else {
      this._playRequestInFlight = false;
      this._hasStartedOnce = true;
      this.isPlaying = true;
      this._detachFirstGestureListeners();
      this._syncButtonUI();
    }
  }

  /**
   * Updates target scene volume smoothly when moving across FROST / TREE / EXPLODE / PHOTO / SNOW.
   */
  setSceneState(nextState) {
    this.currentState = nextState;
    if (!this.enabled || !this.audio || this.hasError) return;
    if (!this.isUserMuted && !this.audio.paused && !this._pendingPauseAfterFade) {
      this.targetVolume = this._computeTargetVolume(nextState);
      this._rampDuration = Math.max(0.1, Number(AUDIO_CONFIG.sceneFadeDuration) || 1.5);
    }
  }

  /**
   * Toggles background music smoothly on/off (button click or keyboard `M`).
   */
  toggle() {
    if (!this.enabled || !this.audio) return;

    // Allow manual click to retry loading if an earlier network/server restart error occurred
    if (this.hasError) {
      this.hasError = false;
      this.errorMessage = '';
      this._triedViteFallback = false;
      this.resolvedUrl = encodeAudioUrl(AUDIO_CONFIG.url);
      this.audio.src = this.resolvedUrl;
      this.audio.load();
    }

    if (this.isUserMuted || this.audio.paused || this._pendingPauseAfterFade) {
      this.isUserMuted = false;
      const resumeFade = this._hasStartedOnce
        ? Math.min(1.0, Math.max(0.25, Number(AUDIO_CONFIG.fadeInDuration) || 1.0))
        : Math.max(0.1, Number(AUDIO_CONFIG.fadeInDuration) || 1.6);
      this._playWithFade(resumeFade);
    } else {
      this.isUserMuted = true;
      this._wantsPlayWhenReady = false;
      this._detachFirstGestureListeners();
      this.targetVolume = 0;
      this._rampDuration = Math.max(0.08, Number(AUDIO_CONFIG.fadeOutDuration) || 0.75);
      this._pendingPauseAfterFade = true;
      this._syncButtonUI();
    }
  }

  /**
   * Frame update called from main render loop; uses real wall-clock delta for accurate fade durations.
   */
  update() {
    if (!this.enabled || !this.audio || this.hasError) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const realDt = clamp((nowMs - this._lastTickMs) / 1000, 0, 0.25);
    this._lastTickMs = nowMs;

    if (this.audio.paused && !this._pendingPauseAfterFade) return;

    const diff = this.targetVolume - this.currentVolume;
    if (Math.abs(diff) <= 0.0015) {
      this.currentVolume = this.targetVolume;
      this.audio.volume = clamp(this.currentVolume, 0, 1);
      if (this._pendingPauseAfterFade && this.currentVolume <= 0.002) {
        this._pendingPauseAfterFade = false;
        this.audio.pause();
        this.isPlaying = false;
        this._syncButtonUI();
      }
      return;
    }

    const baseMax = Math.max(0.1, clamp(Number(AUDIO_CONFIG.volume) || 0.45, 0.1, 1.0));
    const maxStep = (baseMax / Math.max(0.05, this._rampDuration)) * realDt;
    if (Math.abs(diff) <= maxStep) {
      this.currentVolume = this.targetVolume;
    } else {
      this.currentVolume += Math.sign(diff) * maxStep;
    }

    this.audio.volume = clamp(this.currentVolume, 0, 1);

    if (this._pendingPauseAfterFade && this.currentVolume <= 0.002) {
      this._pendingPauseAfterFade = false;
      this.currentVolume = 0;
      this.audio.volume = 0;
      this.audio.pause();
      this.isPlaying = false;
      this._syncButtonUI();
    }
  }

  _setButtonsVisible(visible) {
    for (const btn of this.toggleButtons) {
      btn.hidden = !visible;
    }
  }

  _syncButtonUI() {
    const active = this.isPlaying && !this.isUserMuted && !this._pendingPauseAfterFade && !this.hasError;
    const label = this.hasError
      ? `${this.errorMessage} — Bấm để thử tải lại`
      : active
        ? 'Tắt nhạc nền (M)'
        : 'Bật nhạc nền (M)';
    for (const btn of this.toggleButtons) {
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-muted', !active);
      btn.classList.toggle('is-error', this.hasError);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  getDebugInfo() {
    return {
      enabled: this.enabled,
      url: this.resolvedUrl,
      loaded: this.isLoaded,
      hasError: this.hasError,
      errorMessage: this.errorMessage,
      isPlaying: this.isPlaying,
      isUserMuted: this.isUserMuted,
      state: this.currentState,
      volume: Number(this.currentVolume.toFixed(4)),
      targetVolume: Number(this.targetVolume.toFixed(4)),
      configuredVolume: AUDIO_CONFIG.volume,
      currentTime: this.audio ? Number((this.audio.currentTime || 0).toFixed(2)) : 0,
      duration:
        this.audio && Number.isFinite(this.audio.duration)
          ? Number(this.audio.duration.toFixed(2))
          : null,
    };
  }
}
