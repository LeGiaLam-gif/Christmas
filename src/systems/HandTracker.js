import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { HAND_CONFIG } from '../config.js';

/**
 * Manages Webcam stream and MediaPipe HandLandmarker (1 hand, VIDEO mode).
 * Decouples detection from 60 FPS rendering via video.currentTime and guarantees
 * strictly monotonic timestamps & non-zero video dimensions.
 */
export class HandTracker {
  constructor(videoElement, onStatusChange = () => {}) {
    this.video = videoElement;
    this.onStatusChange = onStatusChange;

    this.handLandmarker = null;
    this.stream = null;
    this.isRunning = false;
    this.isLoading = false;

    this.lastVideoTime = -1;
    this.lastTimestampMs = -1;
    this.lastLandmarks = null;
  }

  async _resolveVisionFileset() {
    // Check if local node_modules WASM (exact version 0.10.35) is actually served
    try {
      const probe = await fetch(
        `${HAND_CONFIG.wasmLocalPath}/vision_wasm_internal.js`,
        { method: 'HEAD' }
      );
      if (probe.ok) {
        return await FilesetResolver.forVisionTasks(HAND_CONFIG.wasmLocalPath);
      }
    } catch {
      // Fall through to CDN
    }
    return await FilesetResolver.forVisionTasks(HAND_CONFIG.wasmCdnPath);
  }

  async _ensureLandmarker() {
    if (this.handLandmarker) return this.handLandmarker;

    const vision = await this._resolveVisionFileset();

    const makeOptions = (delegate) => ({
      baseOptions: {
        modelAssetPath: HAND_CONFIG.modelAssetPath,
        delegate,
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });

    try {
      this.handLandmarker = await HandLandmarker.createFromOptions(
        vision,
        makeOptions('GPU')
      );
    } catch (gpuErr) {
      console.warn('[HandTracker] GPU delegate failed, falling back to CPU:', gpuErr);
      this.handLandmarker = await HandLandmarker.createFromOptions(
        vision,
        makeOptions('CPU')
      );
    }

    return this.handLandmarker;
  }

  async start() {
    if (this.isRunning || this.isLoading) return true;
    this.isLoading = true;
    this.onStatusChange('loading', 'Starting Camera...');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Webcam API unavailable (requires localhost or HTTPS)');
      }

      // Step 1: Request webcam first so user immediately sees permission prompt
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.stream = stream;
      this.video.srcObject = stream;
      await this.video.play();

      // Step 2: Load MediaPipe HandLandmarker model
      this.onStatusChange('loading', 'Loading Hand AI...');
      await this._ensureLandmarker();

      this.isRunning = true;
      this.isLoading = false;
      this.lastVideoTime = -1;
      this.lastTimestampMs = -1;
      this.lastLandmarks = null;
      this.onStatusChange('active', 'Camera On');
      return true;
    } catch (err) {
      console.error('[HandTracker] Failed to initialize:', err);
      this.stop(false);
      this.isLoading = false;
      const isPerm =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      this.onStatusChange('error', isPerm ? 'Camera Denied' : 'AI Load Error');
      return false;
    }
  }

  stop(notify = true) {
    this.isRunning = false;
    this.lastVideoTime = -1;
    this.lastTimestampMs = -1;
    this.lastLandmarks = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.video) {
      this.video.srcObject = null;
    }

    if (notify) {
      this.onStatusChange('idle', 'Enable Camera');
    }
  }

  async toggle() {
    if (this.isRunning) {
      this.stop(true);
      return false;
    }
    return this.start();
  }

  /**
   * Detects mirrored 21 hand landmarks when a fresh webcam frame is ready.
   * Returns { isNewFrame, landmarks } so debounce counts real detection frames.
   */
  detect(nowMs) {
    if (
      !this.isRunning ||
      !this.handLandmarker ||
      !this.video ||
      this.video.readyState < 2 ||
      this.video.videoWidth === 0 ||
      this.video.videoHeight === 0
    ) {
      return { isNewFrame: false, landmarks: null };
    }

    const currentTime = this.video.currentTime;
    if (currentTime === this.lastVideoTime) {
      return { isNewFrame: false, landmarks: this.lastLandmarks };
    }
    this.lastVideoTime = currentTime;

    // Guarantee strictly increasing timestamp for MediaPipe VIDEO mode
    let ts = Math.floor(nowMs);
    if (ts <= this.lastTimestampMs) {
      ts = this.lastTimestampMs + 1;
    }
    this.lastTimestampMs = ts;

    try {
      const results = this.handLandmarker.detectForVideo(this.video, ts);
      if (results && results.landmarks && results.landmarks.length > 0) {
        const raw = results.landmarks[0];
        this.lastLandmarks = raw.map((lm) => ({
          x: 1 - lm.x,
          y: lm.y,
          z: lm.z,
        }));
      } else {
        this.lastLandmarks = null;
      }
    } catch (err) {
      console.warn('[HandTracker] Frame detection error:', err);
    }

    return { isNewFrame: true, landmarks: this.lastLandmarks };
  }

  dispose() {
    this.stop(false);
    if (this.handLandmarker) {
      this.handLandmarker.close();
      this.handLandmarker = null;
    }
  }
}
