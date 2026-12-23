import * as THREE from 'three';
import { APP_STATES, MOBILE_GESTURE_CONFIG, treeView } from '../config.js';

/**
 * Mouse, Touch & Keyboard controls (works 100% independently of webcam):
 * - Enforces strict transition lock (`stateMachine.isTransitioning`) on all keys, clicks, drags, wheel & taps.
 * - Key `1` = TREE (replay), `2` = EXPLODE, `3` = PHOTO, `4` = SNOW, `Esc` = back (keys work anytime when unlocked).
 * - Mouse / Touch full story flow:
 *   - TREE: click/tap tree (or button) -> EXPLODE; drag = rotate & pitch; wheel/pinch = zoom.
 *   - EXPLODE: click/tap Polaroid -> PHOTO (priority over island); after viewedCount >= 1,
 *     hovering island or rings shows pointer cursor and clicking/tapping them enters SNOW (exact Key 4 handler).
 *     Drags (> 6px movement) never trigger click actions.
 *   - PHOTO: click/tap ANYWHERE (or Esc) closes back to EXPLODE without activating island underneath.
 */
export class InputFallback {
  constructor({
    canvas,
    camera,
    stateMachine,
    polaroidGallery,
    treeHitTarget,
    islandHitTargets,
    sceneManager,
    onToggleTree,
    onUnwrapTree,
    onEnterSnow,
    onReplayTree,
    onTreeHoverChange,
    onDetectTouch,
    getReducedMotion,
  }) {
    this.canvas = canvas;
    this.camera = camera;
    this.stateMachine = stateMachine;
    this.polaroidGallery = polaroidGallery;
    this.treeHitTarget = treeHitTarget || null;
    this.islandHitTargets = Array.isArray(islandHitTargets) ? islandHitTargets : [];
    this.sceneManager = sceneManager || null;
    this.onToggleTree = onToggleTree || null;
    this.onUnwrapTree = onUnwrapTree || null;
    this.onEnterSnow = onEnterSnow || null;
    this.onReplayTree = onReplayTree || null;
    this.onTreeHoverChange = onTreeHoverChange || null;
    this.onDetectTouch = onDetectTouch || null;
    this.getReducedMotion = getReducedMotion || (() => false);

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();

    // Active pointer tracking supports both 1-finger drag/flick and 2-finger pinch zoom/expand
    this._activePointers = new Map();
    this._lastPinchDist = 0;
    this._hadMultiTouch = false;
    this._pinchTriggeredExplode = false;
    this._swipeSamples = [];

    this.isDragging = false;
    this.dragMoved = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.dragStartTimeMs = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.isTreeHovered = false;
    this._interactiveCursor = false;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  _setPointerCursor(active) {
    const next = Boolean(active);
    if (next === this._interactiveCursor) return;
    this._interactiveCursor = next;
    this.canvas.style.cursor = next ? 'pointer' : '';
  }

  _setTreeHovered(hovered) {
    const next = Boolean(hovered);
    if (next !== this.isTreeHovered) {
      this.isTreeHovered = next;
      if (this.onTreeHoverChange) {
        this.onTreeHoverChange(next);
      }
    }
    this._setPointerCursor(next);
  }

  _isTouchDevice() {
    return (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(pointer: coarse)').matches
    );
  }

  _handlePointerLeave() {
    this._setTreeHovered(false);
    this._setPointerCursor(false);
    if (this.sceneManager) {
      this.sceneManager.setTreeHoverPitchDeg(0);
    }
  }

  _getPinchDistance() {
    const pts = Array.from(this._activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  _handleWheel(e) {
    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;
    if (this.stateMachine.state !== APP_STATES.TREE || !this.sceneManager) return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * treeView.wheelSensitivity);
    this.sceneManager.multiplyTreeZoom(factor);
  }

  _handleKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      return;
    }

    // Strict FROST & transition lock: ignore ALL keyboard controls (1-4, Esc, zoom, H) until unlocked
    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;

    const reducedMotion = Boolean(this.getReducedMotion());

    switch (e.key) {
      case '1':
        if (this.onReplayTree) {
          this.onReplayTree();
        } else {
          this.stateMachine.setState(APP_STATES.TREE, { reducedMotion });
        }
        break;
      case '2':
        this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion });
        break;
      case '3':
        this.stateMachine.setState(APP_STATES.PHOTO, { photoIndex: -1, reducedMotion });
        break;
      case '4':
        if (this.onEnterSnow) {
          this.onEnterSnow();
        } else {
          this.stateMachine.setState(APP_STATES.SNOW, { reducedMotion });
        }
        break;
      case 'Escape':
        if (this.stateMachine.state === APP_STATES.SNOW && this.onReplayTree) {
          this.onReplayTree();
        } else {
          this.stateMachine.goBack({ reducedMotion });
        }
        break;
      case '+':
      case '=':
        if (this.stateMachine.state === APP_STATES.TREE && this.sceneManager) {
          this.sceneManager.multiplyTreeZoom(1.12);
        }
        break;
      case '-':
      case '_':
        if (this.stateMachine.state === APP_STATES.TREE && this.sceneManager) {
          this.sceneManager.multiplyTreeZoom(1 / 1.12);
        }
        break;
      case '0':
        if (this.stateMachine.state === APP_STATES.TREE && this.sceneManager) {
          this.sceneManager.resetTreeZoom();
        }
        break;
      case 'ArrowUp':
        if (this.stateMachine.state === APP_STATES.TREE && this.sceneManager) {
          this.sceneManager.addTreePitchDeg(5.0);
        }
        break;
      case 'ArrowDown':
        if (this.stateMachine.state === APP_STATES.TREE && this.sceneManager) {
          this.sceneManager.addTreePitchDeg(-5.0);
        }
        break;
      case 'h':
      case 'H':
        if (this.onToggleTree) {
          this.onToggleTree();
        }
        break;
      default:
        break;
    }
  }

  _handlePointerDown(e) {
    if (e.pointerType === 'touch' && this.onDetectTouch) {
      this.onDetectTouch(true);
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Strict FROST & transition lock: ignore pointer clicks/drags while FROST or a transition is running
    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;

    this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this._activePointers.size === 1) {
      const nowMs = performance.now();
      this.isDragging = true;
      this.dragMoved = false;
      this._hadMultiTouch = false;
      this._pinchTriggeredExplode = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.dragStartTimeMs = nowMs;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this._swipeSamples = [{ x: e.clientX, y: e.clientY, t: nowMs }];
      if (this.stateMachine.state !== APP_STATES.SNOW && this.stateMachine.state !== APP_STATES.PHOTO) {
        this.stateMachine.isUserRotating = true;
      }
    } else if (this._activePointers.size === 2) {
      // Entering 2-finger pinch zoom: suppress click/flick actions & pause drag spin
      this._hadMultiTouch = true;
      this._pinchTriggeredExplode = false;
      this.dragMoved = true;
      this.isDragging = false;
      this.stateMachine.isUserRotating = false;
      this._lastPinchDist = this._getPinchDistance();
    }
  }

  _handlePointerMove(e) {
    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) {
      this._setTreeHovered(false);
      this._setPointerCursor(false);
      return;
    }

    // Desktop hover feedback (skipped on touchscreens)
    if (!this._activePointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse' && !this._isTouchDevice() && e.target === this.canvas) {
        const rect = this.canvas.getBoundingClientRect();
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        if (this.stateMachine.state === APP_STATES.TREE) {
          if (this.sceneManager && treeView.hoverPitchDeg) {
            this.sceneManager.setTreeHoverPitchDeg(this.pointerNDC.y * treeView.hoverPitchDeg);
          }
          if (this.treeHitTarget) {
            this.raycaster.setFromCamera(this.pointerNDC, this.camera);
            const hits = this.raycaster.intersectObject(this.treeHitTarget, false);
            this._setTreeHovered(hits.length > 0);
          }
        } else if (this.stateMachine.state === APP_STATES.EXPLODE) {
          this._setTreeHovered(false);
          this.raycaster.setFromCamera(this.pointerNDC, this.camera);
          const photoHits = this.raycaster.intersectObjects(
            this.polaroidGallery.getInteractiveMeshes(),
            false
          );
          if (photoHits.length > 0) {
            this._setPointerCursor(true);
          } else if (this.stateMachine.canContinueToSnow && this.islandHitTargets.length > 0) {
            const islandHits = this.raycaster.intersectObjects(this.islandHitTargets, false);
            this._setPointerCursor(islandHits.length > 0);
          } else {
            this._setPointerCursor(false);
          }
        } else if (this.stateMachine.state === APP_STATES.PHOTO) {
          this._setTreeHovered(false);
          this._setPointerCursor(true);
        } else {
          this._setTreeHovered(false);
          this._setPointerCursor(false);
        }
      } else {
        this._setTreeHovered(false);
        this._setPointerCursor(false);
      }
      return;
    }

    this._setTreeHovered(false);
    this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch-to-zoom on touchscreens in UI 1 (TREE):
    // Expanding the tree past maxZoom * pinchOvershootRatio bursts it open into EXPLODE (UI 2)
    if (this._activePointers.size >= 2) {
      const dist = this._getPinchDistance();
      if (
        this.stateMachine.state === APP_STATES.TREE &&
        this.sceneManager &&
        this._lastPinchDist > 8 &&
        dist > 8 &&
        !this._pinchTriggeredExplode
      ) {
        const isTouchPinch = e.pointerType === 'touch' || this._isTouchDevice();
        const allowOvershoot = Boolean(
          isTouchPinch && MOBILE_GESTURE_CONFIG.pinchExpandToExplode !== false
        );
        const res = this.sceneManager.multiplyTreeZoom(dist / this._lastPinchDist, {
          allowElasticOvershoot: allowOvershoot,
        });
        if (allowOvershoot && res && res.reachedExplodeThreshold) {
          this._pinchTriggeredExplode = true;
          this._activePointers.clear();
          this.isDragging = false;
          this.stateMachine.isUserRotating = false;
          this._lastPinchDist = 0;
          this.sceneManager.releaseTreeZoomOvershoot();
          if (this.onUnwrapTree) {
            this.onUnwrapTree();
          } else {
            this.stateMachine.setState(APP_STATES.EXPLODE, {
              reducedMotion: Boolean(this.getReducedMotion()),
            });
          }
          return;
        }
      }
      this._lastPinchDist = dist;
      return;
    }

    if (!this.isDragging) return;

    const nowMs = performance.now();
    this._swipeSamples.push({ x: e.clientX, y: e.clientY, t: nowMs });
    while (this._swipeSamples.length > 2 && nowMs - this._swipeSamples[0].t > 130) {
      this._swipeSamples.shift();
    }

    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    // Movement exceeding 6px classifies gesture as drag (never triggers click action)
    if (Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) > 6) {
      this.dragMoved = true;
    }

    if (
      this.stateMachine.state === APP_STATES.TREE ||
      this.stateMachine.state === APP_STATES.EXPLODE
    ) {
      const nextRotY = this.stateMachine.targetRotY + dx * 0.0075;
      if (this.stateMachine.state === APP_STATES.TREE && this.sceneManager) {
        const pitchSens = treeView.dragPitchSensitivity ?? 0.24;
        this.sceneManager.addTreePitchDeg(dy * pitchSens);
        this.stateMachine.setPanTarget(nextRotY, 0);
      } else {
        const nextRotX = this.stateMachine.targetRotX + dy * 0.0045;
        this.stateMachine.setPanTarget(nextRotY, nextRotX);
      }
    }
  }

  _handlePointerUp(e) {
    if (!this._activePointers.has(e.pointerId)) return;
    this._activePointers.delete(e.pointerId);

    if (this._activePointers.size < 2 && this.sceneManager) {
      this.sceneManager.releaseTreeZoomOvershoot();
    }

    if (this._activePointers.size === 1) {
      const remaining = this._activePointers.values().next().value;
      this.lastX = remaining.x;
      this.lastY = remaining.y;
      this._lastPinchDist = 0;
      return;
    }

    if (this._activePointers.size > 0) return;

    const wasDragging = this.isDragging;
    const moved = this.dragMoved;
    this.isDragging = false;
    this.stateMachine.isUserRotating = false;
    this._lastPinchDist = 0;

    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;

    const reducedMotion = Boolean(this.getReducedMotion());

    // Mobile touch gesture in EXPLODE (UI 3) after viewing >= 1 card:
    // Slow drag keeps rotating the 3D ring of cards; a deliberate fast flick right enters SNOW (UI 4).
    const isTouchPointer = e.pointerType === 'touch' || this._isTouchDevice();
    if (
      wasDragging &&
      moved &&
      !this._hadMultiTouch &&
      isTouchPointer &&
      MOBILE_GESTURE_CONFIG.swipeRightToSnow !== false &&
      this.stateMachine.canContinueToSnow
    ) {
      const nowMs = performance.now();
      const totalDx = e.clientX - this.dragStartX;
      const totalDy = e.clientY - this.dragStartY;
      const totalDurationMs = Math.max(1, nowMs - this.dragStartTimeMs);
      const avgVx = totalDx / totalDurationMs;

      let recentVx = avgVx;
      if (this._swipeSamples && this._swipeSamples.length >= 1) {
        const anchor = this._swipeSamples[0];
        const dtRecent = Math.max(8, nowMs - anchor.t);
        recentVx = (e.clientX - anchor.x) / dtRecent;
      }

      const minDist = MOBILE_GESTURE_CONFIG.swipeRightMinDistancePx ?? 54;
      const minVel = MOBILE_GESTURE_CONFIG.swipeRightMinVelocityPxPerMs ?? 0.25;
      const maxDur = MOBILE_GESTURE_CONFIG.swipeRightMaxDurationMs ?? 580;
      const maxVertRatio = MOBILE_GESTURE_CONFIG.swipeRightMaxVerticalRatio ?? 0.65;

      const isRightward = totalDx >= minDist && recentVx > 0.16;
      const isHorizontal = Math.abs(totalDy) <= totalDx * maxVertRatio;
      const isFastFlick = totalDurationMs <= maxDur && Math.max(avgVx, recentVx) >= minVel;

      if (isRightward && isHorizontal && isFastFlick) {
        this._setPointerCursor(false);
        if (this.onEnterSnow) {
          this.onEnterSnow();
        } else {
          this.stateMachine.setState(APP_STATES.SNOW, { reducedMotion });
        }
        return;
      }
    }

    // Strict drag guard (> 6px drag is never treated as a click/tap)
    if (!wasDragging || moved) return;

    // PHOTO state: clicking/tapping ANYWHERE closes the zoomed photo back to EXPLODE
    // and strictly NEVER activates the island underneath!
    if (this.stateMachine.state === APP_STATES.PHOTO) {
      this._setPointerCursor(false);
      this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion });
      return;
    }

    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    // TREE state: clicking/tapping the tree runs the shared unwrap handler
    if (this.stateMachine.state === APP_STATES.TREE && this.treeHitTarget) {
      const treeHits = this.raycaster.intersectObject(this.treeHitTarget, false);
      if (treeHits.length > 0) {
        this._setTreeHovered(false);
        if (this.onUnwrapTree) {
          this.onUnwrapTree();
        } else {
          this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion });
        }
        return;
      }
    }

    // EXPLODE state:
    // Priority 1: Polaroid photo hit opens that photo
    // Priority 2 (only when viewedCount >= 1): Snow island or 2 luminous rings hit enters SNOW (same handler as Key 4)
    if (this.stateMachine.state === APP_STATES.EXPLODE) {
      const photoMeshes = this.polaroidGallery.getInteractiveMeshes();
      const photoHits = this.raycaster.intersectObjects(photoMeshes, false);

      if (photoHits.length > 0) {
        const hitIndex = photoHits[0].object.userData.polaroidIndex;
        this.stateMachine.setState(APP_STATES.PHOTO, { photoIndex: hitIndex, reducedMotion });
        return;
      }

      if (this.stateMachine.canContinueToSnow && this.islandHitTargets.length > 0) {
        const islandHits = this.raycaster.intersectObjects(this.islandHitTargets, false);
        if (islandHits.length > 0) {
          this._setPointerCursor(false);
          if (this.onEnterSnow) {
            this.onEnterSnow();
          } else {
            this.stateMachine.setState(APP_STATES.SNOW, { reducedMotion });
          }
        }
      }
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
  }
}
