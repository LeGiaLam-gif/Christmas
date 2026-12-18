import { AUDIO_CONFIG } from '../config.js';

/**
 * Checks whether optional `/public/audio/bgm.mp3` and `/public/audio/music-box.mp3` exist
 * via `/__optional-assets` (zero 404 console errors) and controls playback:
 * - Never auto-plays `bgm.mp3` on page load.
 * - If `/public/audio/music-box.mp3` exists, `startFrostMusicBox()` starts playing with a
 *   smooth volume fade-in on the first frost wipe/tap or auto-clear and shows the mute toggle.
 * - If missing, silently ignores without error and hides the audio button unless `bgm.mp3` exists.
 */
export class AudioController {
  constructor(buttonEl) {
    this.buttonEl = buttonEl;
    this.audio = null;
    this.isPlaying = false;
    this.isAvailable = false;

    this._hasBgm = false;
    this._hasMusicBox = false;
    this._probeDone = false;
    this._pendingFrostStart = false;
    this._musicBoxStarted = false;
    this._fadeRafId = 0;

    if (this.buttonEl) {
      this.buttonEl.hidden = true;
      this.buttonEl.addEventListener('click', () => this.toggle());
    }

    this._probeAvailability();
  }

  async _probeAvailability() {
    let hasBgm = false;
    let hasMusicBox = false;

    try {
      const manifestRes = await fetch('/__optional-assets', { cache: 'no-store' });
      if (manifestRes.ok) {
        const data = await manifestRes.json();
        hasBgm = Boolean(data && data.bgm);
        hasMusicBox = Boolean(data && data.musicBox);
      } else {
        const [bgmHead, mbHead] = await Promise.all([
          fetch(AUDIO_CONFIG.bgmUrl, { method: 'HEAD' }).catch(() => ({ ok: false })),
          fetch(AUDIO_CONFIG.musicBoxUrl, { method: 'HEAD' }).catch(() => ({ ok: false })),
        ]);
        hasBgm = Boolean(bgmHead.ok);
        hasMusicBox = Boolean(mbHead.ok);
      }
    } catch {
      hasBgm = false;
      hasMusicBox = false;
    }

    this._hasBgm = hasBgm;
    this._hasMusicBox = hasMusicBox;
    this._probeDone = true;

    if (hasBgm) {
      this.isAvailable = true;
      this.audio = new Audio(AUDIO_CONFIG.bgmUrl);
      this.audio.loop = true;
      this.audio.volume = AUDIO_CONFIG.volume;
      this.audio.preload = 'none';

      if (this.buttonEl) {
        this.buttonEl.hidden = false;
        this._syncButtonUI();
      }
    }

    if (this._pendingFrostStart && hasMusicBox) {
      this._pendingFrostStart = false;
      this._playMusicBoxFadeIn();
    }
  }

  /**
   * Called on first frost swipe/tap/Enter/Space or when 5s auto-clear begins.
   * Silently skips if `/public/audio/music-box.mp3` is not present.
   */
  startFrostMusicBox() {
    if (this._musicBoxStarted) return;
    if (!this._probeDone) {
      this._pendingFrostStart = true;
      return;
    }
    if (!this._hasMusicBox) return;
    this._playMusicBoxFadeIn();
  }

  async _playMusicBoxFadeIn() {
    if (this._musicBoxStarted || !this._hasMusicBox) return;
    this._musicBoxStarted = true;

    // Prefer music-box track when triggered from FROST
    if (this.audio && this.isPlaying) {
      this.audio.pause();
    }
    this.audio = new Audio(AUDIO_CONFIG.musicBoxUrl);
    this.audio.loop = true;
    this.audio.volume = 0;
    this.audio.preload = 'auto';
    this.isAvailable = true;

    if (this.buttonEl) {
      this.buttonEl.hidden = false;
    }

    try {
      await this.audio.play();
      this.isPlaying = true;
      this._syncButtonUI();
      this._fadeInVolume(AUDIO_CONFIG.volume, 2200);
    } catch {
      // Browser blocked autoplay without user gesture (e.g. silent auto-clear) -> stay silent cleanly
      this.isPlaying = false;
      this.audio.volume = AUDIO_CONFIG.volume;
      this._syncButtonUI();
    }
  }

  _fadeInVolume(targetVol, durationMs) {
    this._cancelFade();
    const startMs = performance.now();
    const step = (nowMs) => {
      if (!this.audio || !this.isPlaying) {
        this._fadeRafId = 0;
        return;
      }
      const t = Math.min(1, (nowMs - startMs) / Math.max(1, durationMs));
      const eased = t * t * (3 - 2 * t);
      this.audio.volume = Math.max(0, Math.min(1, targetVol * eased));
      if (t < 1) {
        this._fadeRafId = requestAnimationFrame(step);
      } else {
        this._fadeRafId = 0;
      }
    };
    this._fadeRafId = requestAnimationFrame(step);
  }

  _cancelFade() {
    if (this._fadeRafId) {
      cancelAnimationFrame(this._fadeRafId);
      this._fadeRafId = 0;
    }
  }

  async toggle() {
    if (!this.isAvailable || !this.audio) return;
    this._cancelFade();

    if (this.isPlaying) {
      this.audio.pause();
      this.isPlaying = false;
    } else {
      try {
        this.audio.volume = AUDIO_CONFIG.volume;
        await this.audio.play();
        this.isPlaying = true;
      } catch {
        this.isPlaying = false;
      }
    }
    this._syncButtonUI();
  }

  _syncButtonUI() {
    if (!this.buttonEl) return;
    this.buttonEl.classList.toggle('is-active', this.isPlaying);
    this.buttonEl.setAttribute('aria-pressed', String(this.isPlaying));
    this.buttonEl.title = this.isPlaying ? 'Pause Music' : 'Play Music';
  }
}
