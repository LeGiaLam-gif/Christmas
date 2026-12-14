import { AUDIO_CONFIG } from '../config.js';

/**
 * Checks whether optional `/public/audio/bgm.mp3` exists and controls playback.
 * - Never auto-plays on load.
 * - Hides the audio button cleanly when `/public/audio/bgm.mp3` is missing.
 */
export class AudioController {
  constructor(buttonEl) {
    this.buttonEl = buttonEl;
    this.audio = null;
    this.isPlaying = false;
    this.isAvailable = false;

    if (this.buttonEl) {
      this.buttonEl.hidden = true;
      this.buttonEl.addEventListener('click', () => this.toggle());
    }

    this._probeAvailability();
  }

  async _probeAvailability() {
    let exists = false;
    try {
      const manifestRes = await fetch('/__optional-assets', { cache: 'no-store' });
      if (manifestRes.ok) {
        const data = await manifestRes.json();
        exists = Boolean(data && data.bgm);
      } else {
        const headRes = await fetch(AUDIO_CONFIG.bgmUrl, { method: 'HEAD' });
        exists = headRes.ok;
      }
    } catch {
      exists = false;
    }

    this.isAvailable = exists;
    if (!exists || !this.buttonEl) return;

    this.audio = new Audio(AUDIO_CONFIG.bgmUrl);
    this.audio.loop = true;
    this.audio.volume = AUDIO_CONFIG.volume;
    this.audio.preload = 'none';

    this.buttonEl.hidden = false;
    this._syncButtonUI();
  }

  async toggle() {
    if (!this.isAvailable || !this.audio) return;

    if (this.isPlaying) {
      this.audio.pause();
      this.isPlaying = false;
    } else {
      try {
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
