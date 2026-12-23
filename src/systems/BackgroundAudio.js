import { APP_STATES, AUDIO_CONFIG } from '../config.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Safely encodes local file paths that contain spaces, commas, ampersands,
 * or special Unicode characters (such as U+2800) while leaving full URLs intact.
 */
function encodeAudioUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str) return '';
  if (/^(https?:|data:|blob:)/i.test(str)) {
    return str;
  }
  const hasLeadingSlash = str.startsWith('/');
  const encodedParts = str
    .split('/')
    .filter((part, idx) => !(idx === 0 && hasLeadingSlash && part === ''))
    .map((segment) => {
      try {
        return encodeURIComponent(decodeURIComponent(segment));
      } catch {
        return encodeURIComponent(segment);
      }
    });
  return (hasLeadingSlash ? '/' : '') + encodedParts.join('/');
}

/**
 * Ambient Background Music Controller driven entirely by `AUDIO_CONFIG` in `src/config.js`.
 *
 * Features:
 * - Pure HTMLAudioElement streaming (zero WebGL main-thread stutter, supports HTTP Range).
 * - Automatic start on first user gesture (frost swipe, click, tap, or keypress) respecting browser autoplay policy.
 * - Real-time smooth fade-in, fade-out, and per-scene volume ducking/swelling (`FROST`, `TREE`, `EXPLODE`, `PHOTO`, `SNOW`).
 * - Optional pause/resume on tab visibility changes (`pauseWhenTabHidden`).
 * - Syncs all speaker toggle buttons (`[data-audio-toggle]`) and hides cleanly if disabled or asset missing.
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

    this.currentVolume = 0;
    this.targetVolume = 0;
    this._rampDuration = Math.max(0.05, Number(AUDIO_CONFIG.fadeInDuration) || 2.8);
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
      this._syncButtonUI();
    });

    audio.addEventListener('play', () => {
      this.isPlaying = true;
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
      this.errorMessage = `Audio load error (code ${code})`;
      this._setButtonsVisible(false);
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
      window.addEventListener('pointerdown', this._onFirstGesture, { capture: true, passive: true });
      window.addEventListener('keydown', this._onFirstGesture, { capture: true, passive: true });
    }

    if (AUDIO_CONFIG.pauseWhenTabHidden !== false) {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  _detachFirstGestureListeners() {
    window.removeEventListener('pointerdown', this._onFirstGesture, { capture: true });
    window.removeEventListener('keydown', this._onFirstGesture, { capture: true });
  }

  _handleFirstGesture(e) {
    if (!this.enabled || this.hasError || this.isUserMuted) return;
    // Do not auto-start on the toggle button itself so clicking mute/play never double-triggers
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
      this._playWithFade(Math.min(1.2, Math.max(0.35, Number(AUDIO_CONFIG.fadeInDuration) || 2.8)));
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
   * Starts ambient playback cleanly from any trusted user interaction (e.g. first FROST swipe, click, tap).
   */
  startFromInteraction() {
    if (!this.enabled || !this.audio || this.hasError || this.isUserMuted) return;
    if (!this.audio.paused && !this._pendingPauseAfterFade) {
      this._detachFirstGestureListeners();
      return;
    }
    const fadeSec = this._hasStartedOnce
      ? Math.min(1.0, Math.max(0.25, Number(AUDIO_CONFIG.fadeInDuration) || 1.0))
      : Math.max(0.1, Number(AUDIO_CONFIG.fadeInDuration) || 2.8);
    this._playWithFade(fadeSec);
  }

  _playWithFade(fadeDurationSec) {
    if (!this.audio || this.hasError) return;
    this._pendingPauseAfterFade = false;
    this._applyInitialStartTime();
    this.audio.playbackRate = clamp(Number(AUDIO_CONFIG.playbackRate) || 1.0, 0.5, 2.0);
    this.audio.loop = AUDIO_CONFIG.loop !== false;
    this.audio.muted = false;

    const target = this._computeTargetVolume();
    this.targetVolume = target;
    this._rampDuration = Math.max(0.05, fadeDurationSec);
    if (this.audio.paused) {
      this.currentVolume = 0;
      this.audio.volume = 0;
    }

    const playPromise = this.audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          this._hasStartedOnce = true;
          this.isPlaying = true;
          this._detachFirstGestureListeners();
          this._syncButtonUI();
        })
        .catch(() => {
          // Autoplay was still blocked (e.g., non-trusted synthetic event); keep listeners ready for next real gesture
          this.isPlaying = false;
          this._syncButtonUI();
        });
    } else {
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
    if (!this.enabled || !this.audio || this.hasError) return;

    if (this.isUserMuted || this.audio.paused || this._pendingPauseAfterFade) {
      this.isUserMuted = false;
      const resumeFade = this._hasStartedOnce
        ? Math.min(1.1, Math.max(0.3, Number(AUDIO_CONFIG.fadeInDuration) || 1.1))
        : Math.max(0.1, Number(AUDIO_CONFIG.fadeInDuration) || 2.8);
      this._playWithFade(resumeFade);
    } else {
      this.isUserMuted = true;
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

    const baseMax = Math.max(0.1, clamp(Number(AUDIO_CONFIG.volume) || 0.35, 0.1, 1.0));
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
    const active = this.isPlaying && !this.isUserMuted && !this._pendingPauseAfterFade;
    const label = active ? 'Tắt nhạc nền (M)' : 'Bật nhạc nền (M)';
    for (const btn of this.toggleButtons) {
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-muted', !active);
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
