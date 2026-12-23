import {
  APP_STATES,
  SNOW_TIMELINE,
  TRANSITION_CONFIG,
} from '../config.js';

export function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function stageEase(elapsed, startSec, endSec) {
  if (elapsed <= startSec) return 0;
  if (elapsed >= endSec) return 1;
  return easeInOutCubic((elapsed - startSec) / Math.max(1e-4, endSec - startSec));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function damp(current, target, speed, dt) {
  return current + (target - current) * (1 - Math.exp(-speed * dt));
}

/**
 * Single-state Finite State Machine: TREE, EXPLODE, PHOTO, SNOW.
 * - Enforces a strict transition lock (`isTransitioning`) blocking rapid clicks, keys, and gestures.
 * - Tracks `viewedCount` (reset to 0 when entering EXPLODE from TREE or replaying to TREE; increments on every PHOTO open).
 * - Orchestrates the 3.0-second 4-stage easeInOutCubic transition into SNOW:
 *     0.0–0.6s: Polaroids shrink to 0 & fade; snow island + 2 rings lower gently & dissolve into mist
 *     0.5–1.8s: Tree particles, baubles, cubes & ribbon gather into full tree on right; separate cloud gathers into girl on left
 *     1.2–2.5s: Wide snow ground, hills & lit cottages fade in; camera glides to eye-level; tree stands still on ground
 *     2.2–3.0s: Reveal editorial quote & 2 bottom-left buttons (↺ & camera)
 */
export class StateMachine {
  constructor(initialState = APP_STATES.TREE) {
    this.state =
      initialState === APP_STATES.FROST ? APP_STATES.FROST : APP_STATES.TREE;
    this.previousState = this.state;

    // Live interpolated scene parameters
    this.progress = 0;         // 0 = TREE/SNOW, 1 = EXPLODE/PHOTO (uProgress)
    this.snowBlend = 0;        // 0 = non-SNOW, 1 = SNOW overall
    this.photoBlend = 0;       // 0 = non-PHOTO, 1 = PHOTO
    this.treeOffsetX = 0;      // 0 -> right side in SNOW
    this.treeOffsetZ = 0;      // 0 -> slight forward Z in SNOW to stand on the same snow plane as the girl
    this.treeScale = 1.0;      // 1.0 -> SNOW_TIMELINE.treeScaleInSnow in SNOW

    // Staged 3.0s SNOW choreography channels
    this.photoSnowOpacity = 1.0; // 1 -> 0 over 0.0-0.6s into SNOW
    this.islandDissolve = 0.0;   // 0 -> 1 over 0.0-0.6s into SNOW (restores 1 -> 0 on replay to TREE)
    this.girlOpacity = 0.0;      // 0 -> 1 over 0.5-1.15s into SNOW
    this.girlConverge = 0.0;     // 0 -> 1 over 0.5-1.8s into SNOW (1.0 in reduced-motion)
    this.landscapeBlend = 0.0;   // 0 -> 1 over 1.2-2.5s into SNOW (ground, hills, cottages, atmosphere)
    this.snowCamBlend = 0.0;     // 0 -> 1 over 1.2-2.5s into SNOW (eye-level camera)
    this.storyUiBlend = 0.0;     // 0 -> 1 over 2.2-3.0s into SNOW (story text + 2 bottom-left buttons)

    // Story unlock counter: increments every time a Polaroid photo is opened (mouse, touch, pinch, or key 3)
    this.viewedCount = 0;

    // Dynamic right shift & foreground Z alignment in SNOW
    this.snowShiftWorldX = 2.8;
    this.snowShiftWorldZ = SNOW_TIMELINE.treeOffsetZInSnow ?? 0.52;
    this.snowTreeScale = SNOW_TIMELINE.treeScaleInSnow;

    // Active transition tween state
    this._from = this._snapshotValues();
    this._to = this._snapshotValues();
    this._transitionElapsed = 1;
    this._transitionDuration = 1;
    this._isStagedSnowTransition = false;
    this._transitionReducedMotion = false;

    // Smooth camera/world rotation angles
    this.rotY = 0;
    this.rotX = 0;
    this.targetRotY = 0;
    this.targetRotX = 0;
    this.isUserRotating = false;

    // Elapsed time inside SNOW scene
    this.snowTime = 0;

    // Explicit photo index (-1 means pick closest to center via NDC)
    this.selectedPhotoIndex = -1;

    this._listeners = [];
  }

  get isFrostLocked() {
    return this.state === APP_STATES.FROST;
  }

  get isTransitioning() {
    return this._transitionElapsed < this._transitionDuration;
  }

  get canContinueToSnow() {
    return (
      this.state === APP_STATES.EXPLODE &&
      !this.isTransitioning &&
      this.viewedCount >= 1
    );
  }

  _snapshotValues() {
    return {
      progress: this.progress ?? 0,
      snowBlend: this.snowBlend ?? 0,
      photoBlend: this.photoBlend ?? 0,
      treeOffsetX: this.treeOffsetX ?? 0,
      treeOffsetZ: this.treeOffsetZ ?? 0,
      treeScale: this.treeScale ?? 1.0,
      photoSnowOpacity: this.photoSnowOpacity ?? 1.0,
      islandDissolve: this.islandDissolve ?? 0.0,
      girlOpacity: this.girlOpacity ?? 0.0,
      girlConverge: this.girlConverge ?? 0.0,
      landscapeBlend: this.landscapeBlend ?? 0.0,
      snowCamBlend: this.snowCamBlend ?? 0.0,
      storyUiBlend: this.storyUiBlend ?? 0.0,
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
      treeOffsetZ: isSnow ? this.snowShiftWorldZ : 0.0,
      treeScale: isSnow ? this.snowTreeScale : 1.0,
      photoSnowOpacity: isSnow ? 0.0 : 1.0,
      islandDissolve: isSnow ? 1.0 : 0.0,
      girlOpacity: isSnow ? 1.0 : 0.0,
      girlConverge: isSnow ? 1.0 : 0.0,
      landscapeBlend: isSnow ? 1.0 : 0.0,
      snowCamBlend: isSnow ? 1.0 : 0.0,
      storyUiBlend: isSnow ? 1.0 : 0.0,
    };
  }

  _durationForTransition(fromState, toState, reducedMotion = false) {
    if (reducedMotion) {
      return toState === APP_STATES.SNOW ? 1.2 : 0.85;
    }
    if (toState === APP_STATES.SNOW) {
      return TRANSITION_CONFIG.snowDuration; // 3.0s staged choreography
    }
    if (toState === APP_STATES.PHOTO || fromState === APP_STATES.PHOTO) {
      return TRANSITION_CONFIG.photoDuration; // 1.25s
    }
    return TRANSITION_CONFIG.defaultDuration; // 1.5s
  }

  /**
   * Computes world-space X shift placing tree center at ~72% viewport width on landscape
   * (+22% right of center) and safely lower-right on portrait so text & girl never overlap the tree.
   */
  updateViewportMetrics(camera) {
    const dist = Math.abs(camera.position.z);
    const vFovRad = (camera.fov * Math.PI) / 180;
    const visibleHeight = 2 * dist * Math.tan(vFovRad * 0.5);
    const visibleWidth = visibleHeight * camera.aspect;
    const isPortrait = camera.aspect < 0.9;

    const shiftRatio = isPortrait
      ? (SNOW_TIMELINE.treeViewportShiftRatioPortrait ?? 0.135)
      : SNOW_TIMELINE.treeViewportShiftRatio;
    this.snowShiftWorldX = Math.max(
      1.1,
      Math.min(5.2, visibleWidth * shiftRatio)
    );
    this.snowShiftWorldZ = isPortrait
      ? (SNOW_TIMELINE.treeOffsetZInSnow ?? 0.52) * 0.75
      : (SNOW_TIMELINE.treeOffsetZInSnow ?? 0.52);
    this.snowTreeScale = isPortrait
      ? (SNOW_TIMELINE.treeScaleInSnowPortrait ?? 0.78)
      : SNOW_TIMELINE.treeScaleInSnow;

    if (this.state === APP_STATES.SNOW) {
      this._to.treeOffsetX = this.snowShiftWorldX;
      this._to.treeOffsetZ = this.snowShiftWorldZ;
      this._to.treeScale = this.snowTreeScale;
    }
  }

  onStateChange(callback) {
    this._listeners.push(callback);
  }

  setState(nextState, options = {}) {
    if (!Object.values(APP_STATES).includes(nextState)) return false;

    // During FROST, lock ALL transitions (tree clicks, keys 1-4, hand gestures) until FROST finishes
    if (this.state === APP_STATES.FROST && !options.fromFrost) return false;

    // Safety lock: ignore ALL new state triggers while a transition is actively running
    if (this.isTransitioning && !options.force && !options.fromFrost) return false;

    const changed = nextState !== this.state;
    const photoIndexChanged =
      nextState === APP_STATES.PHOTO &&
      typeof options.photoIndex === 'number' &&
      options.photoIndex !== this.selectedPhotoIndex;

    if (!changed && !photoIndexChanged) return false;

    const prevState = this.state;
    this.previousState = prevState;
    this.state = nextState;

    // Cancel any previous tween cleanly and capture exact current values
    const reduced = Boolean(options.reducedMotion);
    this._from = this._snapshotValues();
    this._to = this._targetsForState(nextState);
    this._transitionDuration =
      prevState === APP_STATES.FROST && nextState === APP_STATES.TREE
        ? 0
        : this._durationForTransition(prevState, nextState, reduced);
    this._transitionElapsed =
      prevState === APP_STATES.FROST && nextState === APP_STATES.TREE ? 1 : 0;
    this._isStagedSnowTransition = nextState === APP_STATES.SNOW && !reduced;
    this._transitionReducedMotion = reduced;

    // Update viewedCount strictly per story-flow specification
    if (nextState === APP_STATES.TREE) {
      this.viewedCount = 0;
      this.selectedPhotoIndex = -1;
      this.targetRotX = 0;
      this.isUserRotating = false;
    } else if (nextState === APP_STATES.EXPLODE) {
      if (prevState === APP_STATES.TREE) {
        this.viewedCount = 0;
      }
      this.selectedPhotoIndex = -1;
    } else if (nextState === APP_STATES.PHOTO) {
      this.viewedCount += 1;
      this.selectedPhotoIndex =
        typeof options.photoIndex === 'number' ? options.photoIndex : -1;
    } else if (nextState === APP_STATES.SNOW) {
      this.snowTime = 0;
      this.selectedPhotoIndex = -1;
      this.isUserRotating = false;
      this.targetRotX = 0;
      if (reduced) {
        // Under prefers-reduced-motion: girl fades in already formed
        this._from.girlConverge = 1.0;
        this.girlConverge = 1.0;
      }
    }

    for (const listener of this._listeners) {
      listener(this.state, prevState, options);
    }
    return true;
  }

  /**
   * Navigates one step back (Esc): PHOTO -> EXPLODE, EXPLODE/SNOW -> TREE.
   */
  goBack(options = {}) {
    if (this.state === APP_STATES.FROST || this.isTransitioning) return false;
    if (this.state === APP_STATES.PHOTO) {
      return this.setState(APP_STATES.EXPLODE, options);
    }
    if (this.state !== APP_STATES.TREE) {
      return this.setState(APP_STATES.TREE, options);
    }
    return false;
  }

  setPanTarget(rotY, rotX) {
    if (this.state === APP_STATES.FROST || this.isTransitioning) return;
    this.targetRotY = rotY;
    this.targetRotX = Math.max(-0.55, Math.min(0.55, rotX));
  }

  update(dt, { autoSpinMultiplier = 1.0, reducedMotion = false } = {}) {
    if (this._transitionElapsed < this._transitionDuration) {
      this._transitionElapsed = Math.min(
        this._transitionDuration,
        this._transitionElapsed + dt
      );

      if (this._isStagedSnowTransition) {
        // 3.0-second 4-stage cinematic SNOW choreography (easeInOutCubic on every stage)
        const sec = this._transitionElapsed;

        // Stage 1 (0.0–0.6s): Polaroids shrink to 0 & fade; island + 2 rings lower gently & dissolve into mist
        const s1 = stageEase(sec, 0.0, 0.6);
        this.photoSnowOpacity = lerp(this._from.photoSnowOpacity, 0.0, s1);
        this.photoBlend = lerp(this._from.photoBlend, 0.0, s1);
        this.islandDissolve = lerp(this._from.islandDissolve, 1.0, s1);

        // Stage 2 (0.5–1.8s): Tree particles/baubles/ribbon reform full tree on right; girl cloud gathers on left
        const s2 = stageEase(sec, 0.5, 1.8);
        this.progress = lerp(this._from.progress, 0.0, s2);
        this.treeOffsetX = lerp(this._from.treeOffsetX, this._to.treeOffsetX, s2);
        this.treeOffsetZ = lerp(this._from.treeOffsetZ, this._to.treeOffsetZ, s2);
        this.treeScale = lerp(this._from.treeScale, this._to.treeScale, s2);
        this.girlOpacity = lerp(this._from.girlOpacity, 1.0, stageEase(sec, 0.5, 1.15));
        this.girlConverge = lerp(this._from.girlConverge, 1.0, s2);

        // Stage 3 (1.2–2.5s): Wide snow ground, distant hills & lit cottages fade in; camera glides to eye-level
        const s3 = stageEase(sec, 1.2, 2.5);
        this.landscapeBlend = lerp(this._from.landscapeBlend, 1.0, s3);
        this.snowCamBlend = lerp(this._from.snowCamBlend, 1.0, s3);
        this.snowBlend = s3;

        // Stage 4 (2.2–3.0s): Reveal editorial story quote & 2 bottom-left buttons (↺ & camera)
        const s4 = stageEase(sec, 2.2, 3.0);
        this.storyUiBlend = lerp(this._from.storyUiBlend, 1.0, s4);
      } else {
        // Standard smooth easeInOutCubic transition (TREE <-> EXPLODE, EXPLODE <-> PHOTO, SNOW -> TREE, or reduced-motion fade)
        const t = this._transitionElapsed / Math.max(1e-4, this._transitionDuration);
        const e = easeInOutCubic(t);

        this.progress = lerp(this._from.progress, this._to.progress, e);
        this.snowBlend = lerp(this._from.snowBlend, this._to.snowBlend, e);
        this.photoBlend = lerp(this._from.photoBlend, this._to.photoBlend, e);
        this.treeOffsetX = lerp(this._from.treeOffsetX, this._to.treeOffsetX, e);
        this.treeOffsetZ = lerp(this._from.treeOffsetZ, this._to.treeOffsetZ, e);
        this.treeScale = lerp(this._from.treeScale, this._to.treeScale, e);
        this.photoSnowOpacity = lerp(this._from.photoSnowOpacity, this._to.photoSnowOpacity, e);
        this.islandDissolve = lerp(this._from.islandDissolve, this._to.islandDissolve, e);
        this.girlOpacity = lerp(this._from.girlOpacity, this._to.girlOpacity, e);
        this.girlConverge = reducedMotion
          ? (this.state === APP_STATES.SNOW ? 1.0 : 0.0)
          : lerp(this._from.girlConverge, this._to.girlConverge, e);
        this.landscapeBlend = lerp(this._from.landscapeBlend, this._to.landscapeBlend, e);
        this.snowCamBlend = lerp(this._from.snowCamBlend, this._to.snowCamBlend, e);
        this.storyUiBlend = lerp(this._from.storyUiBlend, this._to.storyUiBlend, e);
      }
    } else {
      this.progress = this._to.progress;
      this.snowBlend = this._to.snowBlend;
      this.photoBlend = this._to.photoBlend;
      this.treeOffsetX = this._to.treeOffsetX;
      this.treeOffsetZ = this._to.treeOffsetZ;
      this.treeScale = this._to.treeScale;
      this.photoSnowOpacity = this._to.photoSnowOpacity;
      this.islandDissolve = this._to.islandDissolve;
      this.girlOpacity = this._to.girlOpacity;
      this.girlConverge = this._to.girlConverge;
      this.landscapeBlend = this._to.landscapeBlend;
      this.snowCamBlend = this._to.snowCamBlend;
      this.storyUiBlend = this._to.storyUiBlend;
      this._isStagedSnowTransition = false;
    }

    // Gentle idle spin in FROST, TREE & SNOW (60s/rev so tree rotates smoothly around its trunk axis)
    if (!this.isUserRotating && !this.isTransitioning) {
      if (
        this.state === APP_STATES.TREE ||
        this.state === APP_STATES.FROST ||
        this.state === APP_STATES.SNOW
      ) {
        const autoSpinSpeed = ((Math.PI * 2.0) / 60.0) * autoSpinMultiplier;
        this.targetRotY += dt * autoSpinSpeed;
        this.targetRotX = damp(
          this.targetRotX,
          0,
          this.state === APP_STATES.SNOW ? 4.0 : 2.5,
          dt
        );
      }
    } else if (this.state === APP_STATES.SNOW) {
      this.targetRotX = damp(this.targetRotX, 0, 4.0, dt);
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
