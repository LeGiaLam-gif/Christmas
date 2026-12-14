import { GESTURES, HAND_CONFIG } from '../config.js';

function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Classifies 21 mirrored landmarks normalized by hand size S = d(wrist 0, middle MCP 9):
 * - Checks PINCH FIRST with hysteresis (enter < 0.30, exit > 0.45)
 * - Anatomically accurate per-finger extension thresholds (including shorter pinky & thumb)
 * - Debounces over 8 consecutive real detection frames before confirming state changes
 */
export class GestureClassifier {
  constructor() {
    this.palmSmooth = { x: 0.5, y: 0.5 };
    this.hasPalm = false;

    this.isPinchLatched = false;
    this.candidateGesture = GESTURES.NONE;
    this.candidateFrames = 0;
    this.confirmedGesture = GESTURES.NONE;
    this.previousConfirmed = GESTURES.NONE;
  }

  reset() {
    this.hasPalm = false;
    this.isPinchLatched = false;
    this.candidateGesture = GESTURES.NONE;
    this.candidateFrames = 0;
    this.confirmedGesture = GESTURES.NONE;
    this.previousConfirmed = GESTURES.NONE;
  }

  /**
   * Evaluates one new hand-tracking frame.
   * @param {Array<{x:number,y:number,z:number}> | null} landmarks
   */
  update(landmarks) {
    if (!landmarks || landmarks.length < 21) {
      this.hasPalm = false;
      this.isPinchLatched = false;
      const changed = this._debounce(GESTURES.NONE);
      return {
        detected: false,
        rawGesture: GESTURES.NONE,
        gesture: this.confirmedGesture,
        changed,
        palm: { ...this.palmSmooth },
        panTarget: null,
      };
    }

    const wrist = landmarks[0];
    const middleMcp = landmarks[9];

    // Normalize all distances by hand scale S = d(0, 9)
    const S = dist2D(wrist, middleMcp);
    if (S < 1e-4) {
      return {
        detected: false,
        rawGesture: GESTURES.NONE,
        gesture: this.confirmedGesture,
        changed: false,
        palm: { ...this.palmSmooth },
        panTarget: null,
      };
    }

    // EMA filter on palm landmark 9
    if (!this.hasPalm) {
      this.palmSmooth.x = middleMcp.x;
      this.palmSmooth.y = middleMcp.y;
      this.hasPalm = true;
    } else {
      const alpha = HAND_CONFIG.emaAlpha;
      this.palmSmooth.x += alpha * (middleMcp.x - this.palmSmooth.x);
      this.palmSmooth.y += alpha * (middleMcp.y - this.palmSmooth.y);
    }

    const rawGesture = this._classifyRaw(landmarks, wrist, S);
    const changed = this._debounce(rawGesture);

    const panTarget = {
      rotY: (this.palmSmooth.x - 0.5) * HAND_CONFIG.panRotYScale,
      rotX: (this.palmSmooth.y - 0.5) * HAND_CONFIG.panRotXScale,
    };

    return {
      detected: true,
      rawGesture,
      gesture: this.confirmedGesture,
      changed,
      palm: { ...this.palmSmooth },
      panTarget,
    };
  }

  _classifyRaw(landmarks, wrist, S) {
    // Distances from wrist normalized by S for index (8), middle (12), ring (16), pinky (20)
    const dTip = [
      dist2D(landmarks[8], wrist) / S,
      dist2D(landmarks[12], wrist) / S,
      dist2D(landmarks[16], wrist) / S,
      dist2D(landmarks[20], wrist) / S,
    ];
    const dPip = [
      dist2D(landmarks[6], wrist) / S,
      dist2D(landmarks[10], wrist) / S,
      dist2D(landmarks[14], wrist) / S,
      dist2D(landmarks[18], wrist) / S,
    ];
    const isFingerExtended = (mcpIdx, pipIdx, tipIdx, minWristRatio) => {
      const tipW = dist2D(landmarks[tipIdx], wrist) / S;
      const pipW = dist2D(landmarks[pipIdx], wrist) / S;
      const tipM = dist2D(landmarks[tipIdx], landmarks[mcpIdx]);
      const pipM = dist2D(landmarks[pipIdx], landmarks[mcpIdx]);
      return tipW > pipW && tipM > pipM * 1.15 && tipW > minWristRatio;
    };

    // Helper: check if all 4 non-thumb fingers are tightly clenched (fist)
    const isFistPose =
      dTip[0] < 1.22 &&
      dTip[1] < 1.22 &&
      dTip[2] < 1.18 &&
      dTip[3] < 1.12 &&
      dTip[0] <= dPip[0] * 1.12 &&
      dTip[1] <= dPip[1] * 1.12 &&
      dTip[2] <= dPip[2] * 1.12 &&
      dTip[3] <= dPip[3] * 1.12;

    // 1. CHECK PINCH FIRST with hysteresis: enter < 0.30, exit > 0.45
    const pinchRatio = dist2D(landmarks[4], landmarks[8]) / S;
    if (this.isPinchLatched) {
      if (pinchRatio > HAND_CONFIG.pinchExitRatio || isFistPose) {
        this.isPinchLatched = false;
      } else {
        return GESTURES.PINCH;
      }
    } else if (pinchRatio < HAND_CONFIG.pinchEnterRatio && !isFistPose) {
      this.isPinchLatched = true;
      return GESTURES.PINCH;
    }

    // 2. FIST -> TREE
    if (isFistPose) {
      return GESTURES.FIST;
    }

    const indexExtended = isFingerExtended(5, 6, 8, 1.38);
    const middleExtended = isFingerExtended(9, 10, 12, 1.44);
    const ringExtended = isFingerExtended(13, 14, 16, 1.32);
    const pinkyExtended = isFingerExtended(17, 18, 20, 1.08);

    // 3. PEACE (2 fingers: index 8 + middle 12 extended, ring 16 + pinky 20 folded) -> SNOW
    const ringFolded = !ringExtended && dTip[2] < 1.26;
    const pinkyFolded = !pinkyExtended && dTip[3] < 1.20;

    if (indexExtended && middleExtended && ringFolded && pinkyFolded) {
      return GESTURES.PEACE;
    }

    // 4. OPEN_PALM (all 5 fingers extended) -> EXPLODE
    const thumbSpread = dist2D(landmarks[4], landmarks[17]) / S > 1.02;
    const thumbAwayFromIndexMcp = dist2D(landmarks[4], landmarks[5]) / S > 0.34;

    if (
      thumbSpread &&
      thumbAwayFromIndexMcp &&
      indexExtended &&
      middleExtended &&
      ringExtended &&
      pinkyExtended
    ) {
      return GESTURES.OPEN_PALM;
    }

    return GESTURES.NONE;
  }

  /**
   * Requires 8 consecutive frames of the same gesture before confirming.
   */
  _debounce(rawGesture) {
    this.previousConfirmed = this.confirmedGesture;

    if (rawGesture === this.candidateGesture) {
      this.candidateFrames += 1;
    } else {
      this.candidateGesture = rawGesture;
      this.candidateFrames = 1;
    }

    if (
      this.candidateFrames >= HAND_CONFIG.debounceFrames &&
      this.confirmedGesture !== this.candidateGesture
    ) {
      this.confirmedGesture = this.candidateGesture;
      return true;
    }

    return false;
  }
}
