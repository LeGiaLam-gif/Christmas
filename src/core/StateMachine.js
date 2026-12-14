import {
  APP_STATES,
  SNOW_TIMELINE,
  TRANSITION_CONFIG,
} from '../config.js';

export function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function damp(current, target, speed, dt) {
  return current + (target - current) * (1 - Math.exp(-speed * dt));
}

/**
 * Single-state Finite State Machine: TREE, EXPLODE, PHOTO, SNOW.
 * All state transitions interpolate smoothly over 1.2–1.8s with easeInOutCubic
 * without jerking or recreating any 3D objects.
 */
export class StateMachine {
  constructor() {
    this.state = APP_STATES.TREE;
    this.previousState = APP_STATES.TREE;

    // Live interpolated scene parameters
    this.progress = 0;      // 0 = TREE/SNOW, 1 = EXPLODE/PHOTO (uProgress)
    this.snowBlend = 0;     // 0 = non-SNOW, 1 = SNOW
    this.photoBlend = 0;    // 0 = non-PHOTO, 1 = PHOTO
    this.treeOffsetX = 0;   // 0 -> ~25% viewport width in SNOW
    this.treeScale = 1.0;   // 1.0 -> 0.84 in SNOW

    // Dynamic right shift (~72% viewport width on landscape) & responsive scale in SNOW
    this.snowShiftWorldX = 3.8;
    this.snowTreeScale = SNOW_TIMELINE.treeScaleInSnow;

    // Active easeInOutCubic transition tween state
    this._from = this._snapshotValues();
    this._to = this._snapshotValues();
    this._transitionElapsed = 1;
    this._transitionDuration = TRANSITION_CONFIG.defaultDuration;

    // Smooth camera/world rotation angles
    this.rotY = 0;
    this.rotX = 0;
    this.targetRotY = 0;
    this.targetRotX = 0;
    this.isUserRotating = false;

    // Elapsed time inside SNOW scene (for 3s delayed typography reveal)
    this.snowTime = 0;

    // Explicit photo index (-1 means pick closest to center via NDC)
    this.selectedPhotoIndex = -1;

    this._listeners = [];
  }

  _snapshotValues() {
    return {
      progress: this.progress ?? 0,
      snowBlend: this.snowBlend ?? 0,
      photoBlend: this.photoBlend ?? 0,
      treeOffsetX: this.treeOffsetX ?? 0,
      treeScale: this.treeScale ?? 1.0,
    };
  }

  _targetsForState(state) {
    const isExploded = state === APP_STATES.EXPLODE || state === APP_STATES.PHOTO;
    const isSnow = state === APP_STATES.SNOW;
    const isPhoto = state === APP_STATES.PHOTO;

    return {
      progress: isExploded ? 1.0 : 0.0,
      snowBlend: isSnow ? 1.0 : 0.0,
      photoBlend: isPhoto ? 1.0 : 0.0,
      treeOffsetX: isSnow ? this.snowShiftWorldX : 0.0,
      treeScale: isSnow ? this.snowTreeScale : 1.0,
    };
  }

  _durationForTransition(fromState, toState) {
    if (toState === APP_STATES.PHOTO || fromState === APP_STATES.PHOTO) {
      return TRANSITION_CONFIG.photoDuration; // 1.25s
    }
    if (toState === APP_STATES.SNOW || fromState === APP_STATES.SNOW) {
      return TRANSITION_CONFIG.snowDuration; // 1.6s
    }
    return TRANSITION_CONFIG.defaultDuration; // 1.5s
  }

  /**
   * Computes world-space X shift placing islandGroup center at ~72% viewport width on landscape
   * (+22% right of center) and safely lower-right on portrait so text & girl never overlap the tree.
   */
  updateViewportMetrics(camera) {
    const dist = Math.abs(camera.position.z);
    const vFovRad = (camera.fov * Math.PI) / 180;
    const visibleHeight = 2 * dist * Math.tan(vFovRad * 0.5);
    const visibleWidth = visibleHeight * camera.aspect;
    const isPortrait = camera.aspect < 0.9;

    const shiftRatio = isPortrait ? 0.17 : SNOW_TIMELINE.treeViewportShiftRatio;
    this.snowShiftWorldX = Math.max(
      1.35,
      Math.min(5.2, visibleWidth * shiftRatio)
    );
    this.snowTreeScale = isPortrait ? 0.66 : SNOW_TIMELINE.treeScaleInSnow;

    if (this.state === APP_STATES.SNOW) {
      this._to.treeOffsetX = this.snowShiftWorldX;
      this._to.treeScale = this.snowTreeScale;
    }
  }

  onStateChange(callback) {
    this._listeners.push(callback);
  }

  setState(nextState, options = {}) {
    if (!Object.values(APP_STATES).includes(nextState)) return;

    const changed = nextState !== this.state;
    const photoIndexChanged =
      nextState === APP_STATES.PHOTO &&
      typeof options.photoIndex === 'number' &&
      options.photoIndex !== this.selectedPhotoIndex;

    if (!changed && !photoIndexChanged) return;

    this.previousState = this.state;
    this.state = nextState;

    // Start smooth easeInOutCubic transition from current interpolated pose
    this._from = this._snapshotValues();
    this._to = this._targetsForState(nextState);
    this._transitionDuration = this._durationForTransition(this.previousState, nextState);
    this._transitionElapsed = 0;

    if (nextState === APP_STATES.SNOW && changed) {
      this.snowTime = 0;
      this.selectedPhotoIndex = -1;
      this.targetRotX = 0;
    } else if (nextState === APP_STATES.TREE && changed) {
      this.selectedPhotoIndex = -1;
      this.targetRotX = 0;
    } else if (nextState === APP_STATES.EXPLODE && changed) {
      this.selectedPhotoIndex = -1;
    } else if (nextState === APP_STATES.PHOTO) {
      this.selectedPhotoIndex =
        typeof options.photoIndex === 'number' ? options.photoIndex : -1;
    }

    for (const listener of this._listeners) {
      listener(this.state, this.previousState, options);
    }
  }

  /**
   * Navigates one step back (Esc): PHOTO -> EXPLODE, EXPLODE/SNOW -> TREE.
   */
  goBack() {
    if (this.state === APP_STATES.PHOTO) {
      this.setState(APP_STATES.EXPLODE);
    } else if (this.state !== APP_STATES.TREE) {
      this.setState(APP_STATES.TREE);
    }
  }

  setPanTarget(rotY, rotX) {
    this.targetRotY = rotY;
    this.targetRotX = Math.max(-0.55, Math.min(0.55, rotX));
  }

  update(dt, { autoSpinMultiplier = 1.0 } = {}) {
    // Advance easeInOutCubic transition
    if (this._transitionElapsed < this._transitionDuration) {
      this._transitionElapsed = Math.min(
        this._transitionDuration,
        this._transitionElapsed + dt
      );
      const t = this._transitionElapsed / this._transitionDuration;
      const e = easeInOutCubic(t);

      this.progress = lerp(this._from.progress, this._to.progress, e);
      this.snowBlend = lerp(this._from.snowBlend, this._to.snowBlend, e);
      this.photoBlend = lerp(this._from.photoBlend, this._to.photoBlend, e);
      this.treeOffsetX = lerp(this._from.treeOffsetX, this._to.treeOffsetX, e);
      this.treeScale = lerp(this._from.treeScale, this._to.treeScale, e);
    } else {
      this.progress = this._to.progress;
      this.snowBlend = this._to.snowBlend;
      this.photoBlend = this._to.photoBlend;
      this.treeOffsetX = this._to.treeOffsetX;
      this.treeScale = this._to.treeScale;
    }

    // Gentle idle spin: 60s per full revolution, smoothly slowed to 30% on desktop tree hover
    // Continues smoothly after user releases mouse drag
    if (!this.isUserRotating) {
      const autoSpinSpeed = ((Math.PI * 2.0) / 60.0) * autoSpinMultiplier;
      if (this.state === APP_STATES.TREE || this.state === APP_STATES.SNOW) {
        this.targetRotY += dt * autoSpinSpeed;
        this.targetRotX = damp(this.targetRotX, 0, 2.5, dt);
      }
    }

    this.rotY = damp(this.rotY, this.targetRotY, 5.0, dt);
    this.rotX = damp(this.rotX, this.targetRotX, 5.0, dt);

    if (this.state === APP_STATES.SNOW) {
      this.snowTime += dt;
    } else if (this.snowBlend < 0.02) {
      this.snowTime = 0;
    }
  }
}
