import { GESTURES, TYPOGRAPHY_CONFIG } from '../config.js';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],        // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],        // Index
  [5, 9], [9, 10], [10, 11], [11, 12],   // Middle
  [9, 13], [13, 14], [14, 15], [15, 16], // Ring
  [13, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [0, 17],                               // Palm base
];

const GESTURE_DISPLAY_NAMES = {
  [GESTURES.NONE]: 'Tracking',
  [GESTURES.OPEN_PALM]: 'Open Palm (Explode)',
  [GESTURES.PINCH]: 'Pinch (Photo)',
  [GESTURES.FIST]: 'Fist (Tree)',
  [GESTURES.PEACE]: '2 Fingers (Snow)',
};

/**
 * Draws the mirrored 21-point hand skeleton and active gesture name
 * in the bottom-right widget.
 */
export class HandSkeletonCanvas {
  constructor(canvasElement, labelElement) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');
    this.labelEl = labelElement;
    this.width = canvasElement.width;
    this.height = canvasElement.height;
  }

  draw(landmarks, gesture = GESTURES.NONE, cameraActive = false) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.clearRect(0, 0, w, h);

    if (!landmarks || landmarks.length < 21) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.44, 15, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.font = `400 13px ${TYPOGRAPHY_CONFIG.fontFamily || 'Belinda, "Great Vibes", cursive'}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cameraActive ? 'No hand' : 'Camera off', w * 0.5, h * 0.78);
      ctx.restore();

      if (this.labelEl) {
        this.labelEl.textContent = cameraActive ? 'Show hand' : 'Keys: 1 2 3 4';
      }
      return;
    }

    const padX = 12;
    const padY = 10;
    const drawW = w - padX * 2;
    const drawH = h - padY * 2;

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowBlur = 5;
    ctx.shadowColor = '#7fe8cf';

    ctx.beginPath();
    for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
      const [startIdx, endIdx] = HAND_CONNECTIONS[i];
      const a = landmarks[startIdx];
      const b = landmarks[endIdx];
      ctx.moveTo(padX + a.x * drawW, padY + a.y * drawH);
      ctx.lineTo(padX + b.x * drawW, padY + b.y * drawH);
    }
    ctx.stroke();

    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const px = padX + lm.x * drawW;
      const py = padY + lm.y * drawH;
      const isPinchTip = gesture === GESTURES.PINCH && (i === 4 || i === 8);
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;

      ctx.fillStyle = isPinchTip ? '#ffc933' : '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, isPinchTip ? 3.2 : isTip ? 2.4 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (this.labelEl) {
      this.labelEl.textContent = GESTURE_DISPLAY_NAMES[gesture] || 'Tracking';
    }
  }
}
