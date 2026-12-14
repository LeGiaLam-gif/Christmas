import * as THREE from 'three';
import { APP_STATES, treeView } from '../config.js';

/**
 * Mouse, Touch & Keyboard controls (works 100% independently of webcam):
 * - Key `1` = TREE, `2` = EXPLODE, `3` = PHOTO, `4` = SNOW, `Esc` = back
 * - UI 1 (TREE) smooth zoom:
 *   - Mouse wheel / trackpad scroll = zoom in/out smoothly
 *   - Two-finger pinch on touchscreens = zoom in/out smoothly
 *   - Keys `+`/`=` (zoom in), `-` (zoom out), `0` (reset to treeView.defaultZoom)
 * - Drag mouse / 1-finger drag = rotate islandGroup (resumes 60s/rev auto-spin on release)
 * - Click / tap directly on the tree in TREE (not a drag/pinch) = EXPLODE
 * - Click Polaroid in EXPLODE/PHOTO = PHOTO (click empty background in PHOTO = EXPLODE)
 */
export class InputFallback {
  constructor({
    canvas,
    camera,
    stateMachine,
    polaroidGallery,
    treeHitTarget,
    sceneManager,
    onToggleTree,
    onUnwrapTree,
    onTreeHoverChange,
  }) {
    this.canvas = canvas;
    this.camera = camera;
    this.stateMachine = stateMachine;
    this.polaroidGallery = polaroidGallery;
    this.treeHitTarget = treeHitTarget || null;
    this.sceneManager = sceneManager || null;
    this.onToggleTree = onToggleTree || null;
    this.onUnwrapTree = onUnwrapTree || null;
    this.onTreeHoverChange = onTreeHoverChange || null;

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();

    // Active pointer tracking supports both 1-finger drag and 2-finger pinch zoom
    this._activePointers = new Map();
    this._lastPinchDist = 0;

    this.isDragging = false;
    this.dragMoved = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.isTreeHovered = false;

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

  _setTreeHovered(hovered) {
    const next = Boolean(hovered);
    if (next === this.isTreeHovered) return;
    this.isTreeHovered = next;
    this.canvas.style.cursor = next ? 'pointer' : '';
    if (this.onTreeHoverChange) {
      this.onTreeHoverChange(next);
    }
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
    if (this.stateMachine.state !== APP_STATES.TREE || !this.sceneManager) return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * treeView.wheelSensitivity);
    this.sceneManager.multiplyTreeZoom(factor);
  }

  _handleKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      return;
    }

    switch (e.key) {
      case '1':
        this.stateMachine.setState(APP_STATES.TREE);
        break;
      case '2':
        this.stateMachine.setState(APP_STATES.EXPLODE);
        break;
      case '3':
        this.stateMachine.setState(APP_STATES.PHOTO, { photoIndex: -1 });
        break;
      case '4':
        this.stateMachine.setState(APP_STATES.SNOW);
        break;
      case 'Escape':
        this.stateMachine.goBack();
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
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this._activePointers.size === 1) {
      this.isDragging = true;
      this.dragMoved = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.stateMachine.isUserRotating = true;
    } else if (this._activePointers.size === 2) {
      // Entering 2-finger pinch zoom: suppress click-to-EXPLODE & pause drag spin
      this.dragMoved = true;
      this.isDragging = false;
      this.stateMachine.isUserRotating = false;
      this._lastPinchDist = this._getPinchDistance();
    }
  }

  _handlePointerMove(e) {
    // Desktop mouse hover over the tree & gentle vertical look parallax in TREE state (strictly skipped on touchscreens)
    if (!this._activePointers.has(e.pointerId)) {
      if (
        e.pointerType === 'mouse' &&
        !this._isTouchDevice() &&
        this.stateMachine.state === APP_STATES.TREE &&
        e.target === this.canvas
      ) {
        const rect = this.canvas.getBoundingClientRect();
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        if (this.sceneManager && treeView.hoverPitchDeg) {
          // Moving mouse UP raises camera slightly to peek down at snow; moving DOWN peeks up toward underside
          this.sceneManager.setTreeHoverPitchDeg(this.pointerNDC.y * treeView.hoverPitchDeg);
        }

        if (this.treeHitTarget) {
          this.raycaster.setFromCamera(this.pointerNDC, this.camera);
          const hits = this.raycaster.intersectObject(this.treeHitTarget, false);
          this._setTreeHovered(hits.length > 0);
        }
      } else {
        this._setTreeHovered(false);
      }
      return;
    }
    this._setTreeHovered(false);
    this._activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch-to-zoom on touchscreens in UI 1 (TREE)
    if (this._activePointers.size >= 2) {
      const dist = this._getPinchDistance();
      if (
        this.stateMachine.state === APP_STATES.TREE &&
        this.sceneManager &&
        this._lastPinchDist > 8 &&
        dist > 8
      ) {
        this.sceneManager.multiplyTreeZoom(dist / this._lastPinchDist);
      }
      this._lastPinchDist = dist;
      return;
    }

    if (!this.isDragging) return;

    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    if (Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) > 6) {
      this.dragMoved = true;
    }

    if (this.stateMachine.state !== APP_STATES.PHOTO) {
      const nextRotY = this.stateMachine.targetRotY + dx * 0.0075;
      if (this.stateMachine.state === APP_STATES.TREE && this.sceneManager) {
        // Dragging vertically orbits the camera smoothly up (top-down) and down (underneath view)
        const pitchSens = treeView.dragPitchSensitivity ?? 0.24;
        this.sceneManager.addTreePitchDeg(dy * pitchSens);
        this.stateMachine.setPanTarget(nextRotY, 0);
      } else {
        const nextRotX =
          this.stateMachine.state === APP_STATES.EXPLODE
            ? this.stateMachine.targetRotX + dy * 0.0045
            : 0;
        this.stateMachine.setPanTarget(nextRotY, nextRotX);
      }
    }
  }

  _handlePointerUp(e) {
    if (!this._activePointers.has(e.pointerId)) return;
    this._activePointers.delete(e.pointerId);

    // If lifting one finger out of a 2-finger pinch, reset remaining finger baseline cleanly
    if (this._activePointers.size === 1) {
      const remaining = this._activePointers.values().next().value;
      this.lastX = remaining.x;
      this.lastY = remaining.y;
      this._lastPinchDist = 0;
      return;
    }

    if (this._activePointers.size > 0) return;

    const wasDragging = this.isDragging;
    this.isDragging = false;
    this.stateMachine.isUserRotating = false;
    this._lastPinchDist = 0;

    if (!wasDragging || this.dragMoved) return;

    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    // In TREE state: clicking directly on the tree runs the exact shared unwrap handler
    if (this.stateMachine.state === APP_STATES.TREE && this.treeHitTarget) {
      const treeHits = this.raycaster.intersectObject(this.treeHitTarget, false);
      if (treeHits.length > 0) {
        this._setTreeHovered(false);
        if (this.onUnwrapTree) {
          this.onUnwrapTree();
        } else {
          this.stateMachine.setState(APP_STATES.EXPLODE);
        }
        return;
      }
    }

    // In EXPLODE / PHOTO: clicking a Polaroid focuses it; clicking empty space exits PHOTO
    if (
      this.stateMachine.state === APP_STATES.EXPLODE ||
      this.stateMachine.state === APP_STATES.PHOTO
    ) {
      const meshes = this.polaroidGallery.getInteractiveMeshes();
      const hits = this.raycaster.intersectObjects(meshes, false);

      if (hits.length > 0) {
        const hitIndex = hits[0].object.userData.polaroidIndex;
        if (
          this.stateMachine.state === APP_STATES.PHOTO &&
          this.polaroidGallery.activeIndex === hitIndex
        ) {
          this.stateMachine.setState(APP_STATES.EXPLODE);
        } else {
          this.stateMachine.setState(APP_STATES.PHOTO, { photoIndex: hitIndex });
        }
      } else if (this.stateMachine.state === APP_STATES.PHOTO) {
        this.stateMachine.setState(APP_STATES.EXPLODE);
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
