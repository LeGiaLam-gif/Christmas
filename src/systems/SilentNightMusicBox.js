/**
 * Pure Web Audio API Music-Box Synthesizer for "Silent Night" (Stille Nacht, 3/4 time).
 * Zero external audio files required:
 * - Synthesizes warm Swiss music-box plucked steel tines (fundamental sine + crystalline bell overtones + soft tine strike).
 * - Adds a procedurally generated stereo hall reverb impulse response for dreamy holiday atmosphere.
 * - Plays full melody + delicate waltz accompaniment in a smooth seamless loop with fade-in / fade-out.
 */

const NOTE_FREQ = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51, F6: 1396.91, G6: 1567.98,
};

// Beat unit = 1 quarter note in 3/4 waltz (~96 BPM => 0.625s/beat)
// Format: [beatOffset, noteName, durationBeats, velocity, isHarmony]
const SILENT_NIGHT_EVENTS = [
  // Measure 1-2: "Silent night" (G5. A5 G5 | E5---)
  [0.0, 'G5', 1.5, 0.92, false], [0.0, 'C4', 3.0, 0.34, true], [1.0, 'G4', 1.8, 0.25, true], [2.0, 'E5', 1.2, 0.22, true],
  [1.5, 'A5', 0.5, 0.78, false],
  [2.0, 'G5', 1.0, 0.85, false],
  [3.0, 'E5', 3.0, 0.90, false], [3.0, 'C4', 3.0, 0.32, true], [4.0, 'G4', 1.8, 0.24, true], [5.0, 'C5', 1.4, 0.22, true],

  // Measure 3-4: "Holy night" (G5. A5 G5 | E5---)
  [6.0, 'G5', 1.5, 0.92, false], [6.0, 'C4', 3.0, 0.34, true], [7.0, 'G4', 1.8, 0.25, true], [8.0, 'E5', 1.2, 0.22, true],
  [7.5, 'A5', 0.5, 0.78, false],
  [8.0, 'G5', 1.0, 0.85, false],
  [9.0, 'E5', 3.0, 0.90, false], [9.0, 'C4', 3.0, 0.32, true], [10.0, 'G4', 1.8, 0.24, true], [11.0, 'C5', 1.4, 0.22, true],

  // Measure 5-6: "All is calm" (D6-- D6 | B5---)
  [12.0, 'D6', 2.0, 0.94, false], [12.0, 'G4', 3.0, 0.33, true], [13.0, 'B4', 1.8, 0.24, true], [14.0, 'F5', 1.3, 0.22, true],
  [14.0, 'D6', 1.0, 0.84, false],
  [15.0, 'B5', 3.0, 0.90, false], [15.0, 'G4', 3.0, 0.32, true], [16.0, 'D5', 1.8, 0.24, true], [17.0, 'G5', 1.4, 0.22, true],

  // Measure 7-8: "All is bright" (C6-- C6 | G5---)
  [18.0, 'C6', 2.0, 0.94, false], [18.0, 'C4', 3.0, 0.34, true], [19.0, 'G4', 1.8, 0.25, true], [20.0, 'E5', 1.3, 0.22, true],
  [20.0, 'C6', 1.0, 0.84, false],
  [21.0, 'G5', 3.0, 0.88, false], [21.0, 'C4', 3.0, 0.32, true], [22.0, 'E4', 1.8, 0.24, true], [23.0, 'C5', 1.4, 0.22, true],

  // Measure 9-12: "Round yon virgin, mother and child"
  [24.0, 'A5', 2.0, 0.92, false], [24.0, 'F4', 3.0, 0.34, true], [25.0, 'A4', 1.8, 0.25, true], [26.0, 'C5', 1.3, 0.23, true],
  [26.0, 'A5', 1.0, 0.82, false],
  [27.0, 'C6', 1.5, 0.95, false], [27.0, 'F4', 3.0, 0.33, true], [28.0, 'C5', 1.8, 0.24, true], [29.0, 'F5', 1.2, 0.22, true],
  [28.5, 'B5', 0.5, 0.80, false],
  [29.0, 'A5', 1.0, 0.86, false],
  [30.0, 'G5', 1.5, 0.92, false], [30.0, 'C4', 3.0, 0.34, true], [31.0, 'G4', 1.8, 0.25, true], [32.0, 'E5', 1.2, 0.22, true],
  [31.5, 'A5', 0.5, 0.78, false],
  [32.0, 'G5', 1.0, 0.85, false],
  [33.0, 'E5', 3.0, 0.90, false], [33.0, 'C4', 3.0, 0.32, true], [34.0, 'G4', 1.8, 0.24, true], [35.0, 'C5', 1.4, 0.22, true],

  // Measure 13-16: "Holy infant so tender and mild"
  [36.0, 'A5', 2.0, 0.92, false], [36.0, 'F4', 3.0, 0.34, true], [37.0, 'A4', 1.8, 0.25, true], [38.0, 'C5', 1.3, 0.23, true],
  [38.0, 'A5', 1.0, 0.82, false],
  [39.0, 'C6', 1.5, 0.95, false], [39.0, 'F4', 3.0, 0.33, true], [40.0, 'C5', 1.8, 0.24, true], [41.0, 'F5', 1.2, 0.22, true],
  [40.5, 'B5', 0.5, 0.80, false],
  [41.0, 'A5', 1.0, 0.86, false],
  [42.0, 'G5', 1.5, 0.92, false], [42.0, 'C4', 3.0, 0.34, true], [43.0, 'G4', 1.8, 0.25, true], [44.0, 'E5', 1.2, 0.22, true],
  [43.5, 'A5', 0.5, 0.78, false],
  [44.0, 'G5', 1.0, 0.85, false],
  [45.0, 'E5', 3.0, 0.90, false], [45.0, 'C4', 3.0, 0.32, true], [46.0, 'G4', 1.8, 0.24, true], [47.0, 'C5', 1.4, 0.22, true],

  // Measure 17-20: "Sleep in heavenly peace"
  [48.0, 'D6', 2.0, 0.96, false], [48.0, 'G4', 3.0, 0.34, true], [49.0, 'B4', 1.8, 0.25, true], [50.0, 'F5', 1.3, 0.23, true],
  [50.0, 'D6', 1.0, 0.86, false],
  [51.0, 'F6', 1.5, 0.96, false], [51.0, 'G4', 3.0, 0.33, true], [52.0, 'D5', 1.8, 0.24, true], [53.0, 'G5', 1.2, 0.22, true],
  [52.5, 'D6', 0.5, 0.82, false],
  [53.0, 'B5', 1.0, 0.86, false],
  [54.0, 'C6', 3.0, 0.96, false], [54.0, 'C4', 3.0, 0.35, true], [55.0, 'G4', 1.8, 0.25, true], [56.0, 'E5', 1.5, 0.24, true],
  [57.0, 'E6', 3.0, 0.92, false], [57.0, 'C4', 3.0, 0.32, true], [58.0, 'G4', 1.8, 0.24, true], [59.0, 'C5', 1.5, 0.22, true],

  // Measure 21-24: "Sleep in heavenly peace" (gentle ritardando resolution)
  [60.0, 'C6', 1.0, 0.90, false], [60.0, 'C4', 3.0, 0.34, true], [61.0, 'E4', 1.8, 0.24, true],
  [61.0, 'G5', 1.0, 0.84, false],
  [62.0, 'E5', 1.0, 0.82, false],
  [63.0, 'G5', 1.5, 0.88, false], [63.0, 'G4', 3.0, 0.32, true], [64.0, 'B4', 1.8, 0.24, true],
  [64.5, 'F5', 0.5, 0.78, false],
  [65.0, 'D5', 1.0, 0.80, false],
  [66.0, 'C5', 4.5, 0.92, false], [66.0, 'C4', 4.5, 0.36, true], [66.35, 'E4', 4.1, 0.24, true], [66.7, 'G4', 3.8, 0.24, true], [67.05, 'C5', 3.4, 0.28, true],
];

const TOTAL_BEATS = 73.5; // includes gentle 3-beat breathing pause before looping

export class SilentNightMusicBox {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.dryGain = null;
    this.wetGain = null;
    this.reverbNode = null;

    this.isPlaying = false;
    this._beatDuration = 0.62; // ~96.8 BPM serene lullaby tempo
    this._schedulerTimer = 0;
    this._nextEventIndex = 0;
    this._loopStartTime = 0;
    this._targetVolume = 0.42;
    this._listeners = [];
  }

  onStateChange(cb) {
    this._listeners.push(cb);
  }

  _emitState() {
    for (const cb of this._listeners) {
      cb(this.isPlaying);
    }
  }

  _ensureAudioContext() {
    if (this.ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;

    // Gentle low-pass smoothing so high bell partials stay silky and never brittle
    const toneFilter = this.ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 5400;
    toneFilter.Q.value = 0.7;

    this.dryGain = this.ctx.createGain();
    this.dryGain.gain.value = 0.74;

    this.wetGain = this.ctx.createGain();
    this.wetGain.gain.value = 0.42;

    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this._createReverbImpulse(2.35, 2.8);

    this.dryGain.connect(toneFilter);
    this.reverbNode.connect(this.wetGain);
    this.wetGain.connect(toneFilter);
    toneFilter.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    return true;
  }

  _createReverbImpulse(durationSec, decay) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const buffer = this.ctx.createBuffer(2, length, rate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.55;
      }
    }
    return buffer;
  }

  /**
   * Plucks a single crystalline music-box steel tine at exact Web Audio time `when`.
   */
  _playTine(freq, when, durationSec, velocity, isHarmony) {
    if (!this.ctx || !freq) return;
    const ctx = this.ctx;
    const ringTime = Math.max(1.15, Math.min(3.4, durationSec * 1.45));
    const peakGain = (isHarmony ? 0.14 : 0.24) * velocity;

    const noteOut = ctx.createGain();
    noteOut.gain.setValueAtTime(0.0001, when);
    noteOut.gain.linearRampToValueAtTime(peakGain, when + 0.0055);
    noteOut.gain.exponentialRampToValueAtTime(peakGain * 0.34, when + 0.24);
    noteOut.gain.exponentialRampToValueAtTime(0.0001, when + ringTime);

    // 1. Warm pure fundamental sine
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, when);
    osc1.connect(noteOut);

    // 2. Octave crystalline shimmer
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2.0, when);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.24, when);
    g2.gain.exponentialRampToValueAtTime(0.001, when + ringTime * 0.52);
    osc2.connect(g2);
    g2.connect(noteOut);

    // 3. Delicate music-box metallic inharmonic bell chime (2.756x steel tine partial)
    const osc3 = ctx.createOscillator();
    osc3.type = 'triangle';
    osc3.frequency.setValueAtTime(freq * 2.756, when);
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(isHarmony ? 0.035 : 0.075, when);
    g3.gain.exponentialRampToValueAtTime(0.0001, when + 0.11);
    osc3.connect(g3);
    g3.connect(noteOut);

    noteOut.connect(this.dryGain);
    noteOut.connect(this.reverbNode);

    osc1.start(when);
    osc2.start(when);
    osc3.start(when);

    const stopAt = when + ringTime + 0.05;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(stopAt);
  }

  /**
   * Optional soft sparkly chime chord when user clicks/flips the card or saves a wish.
   */
  playSparkleChime() {
    if (!this.isPlaying || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + 0.01;
    const notes = [NOTE_FREQ.G5, NOTE_FREQ.C6, NOTE_FREQ.E6, NOTE_FREQ.G6];
    notes.forEach((f, idx) => {
      this._playTine(f, now + idx * 0.055, 0.9, 0.42 - idx * 0.05, true);
    });
  }

  _scheduleAhead() {
    if (!this.isPlaying || !this.ctx) return;
    const lookAheadSec = 0.25;
    const now = this.ctx.currentTime;

    while (this.isPlaying) {
      if (this._nextEventIndex >= SILENT_NIGHT_EVENTS.length) {
        this._loopStartTime += TOTAL_BEATS * this._beatDuration;
        this._nextEventIndex = 0;
      }

      const [beat, note, durBeats, vel, isHarmony] = SILENT_NIGHT_EVENTS[this._nextEventIndex];
      const eventTime = this._loopStartTime + beat * this._beatDuration;

      if (eventTime > now + lookAheadSec) {
        break;
      }

      if (eventTime >= now - 0.05) {
        this._playTine(
          NOTE_FREQ[note],
          Math.max(now + 0.005, eventTime),
          durBeats * this._beatDuration,
          vel,
          isHarmony
        );
      }

      this._nextEventIndex += 1;
    }
  }

  async start() {
    if (!this._ensureAudioContext()) return false;
    try {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
    } catch {
      return false;
    }

    if (this.isPlaying) return true;

    this.isPlaying = true;
    const now = this.ctx.currentTime;
    this._loopStartTime = now + 0.08;
    this._nextEventIndex = 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(this._targetVolume, now + 0.65);

    this._scheduleAhead();
    this._schedulerTimer = window.setInterval(() => this._scheduleAhead(), 80);
    this._emitState();
    return true;
  }

  stop(fadeSec = 0.45) {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this._schedulerTimer) {
      clearInterval(this._schedulerTimer);
      this._schedulerTimer = 0;
    }

    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.08, fadeSec));
    }

    this._emitState();
  }

  async toggle() {
    if (this.isPlaying) {
      this.stop(0.35);
      return false;
    }
    return this.start();
  }

  dispose() {
    this.stop(0.05);
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch {}
      this.ctx = null;
    }
  }
}
