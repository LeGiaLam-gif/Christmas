import * as THREE from 'three';
import { APP_STATES } from '../config.js';

/**
 * Mouse & Keyboard controls (works 100% independently of webcam):
 * - Key `1` = TREE, `2` = EXPLODE, `3` = PHOTO, `4` = SNOW, `Esc` = back
 * - Drag mouse = rotate islandGroup (resumes 60s/rev auto-spin on release)
 * - Click directly on the tree in TREE (not a drag) = EXPLODE
 * - Click Polaroid in EXPLODE/PHOTO = PHOTO (click empty background in PHOTO = EXPLODE)
 */
export class InputFallback {
  constructor({ canvas, camera, stateMachine, polaroidGallery, treeHitTarget }) {
    this.canvas = canvas;
    this.camera = camera;
    this.stateMachine = stateMachine;
    this.polaroidGallery = polaroidGallery;
    this.treeHitTarget = treeHitTarget || null;

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();

    this.isDragging = false;
    this.dragMoved = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.lastX = 0;
    this.lastY = 0;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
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
      default:
        break;
    }
  }

  _handlePointerDown(e) {
    if (e.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.stateMachine.isUserRotating = true;
  }

  _handlePointerMove(e) {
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
      const nextRotX =
        this.stateMachine.state === APP_STATES.EXPLODE
          ? this.stateMachine.targetRotX + dy * 0.0045
          : 0;
      this.stateMachine.setPanTarget(nextRotY, nextRotX);
    }
  }

  _handlePointerUp(e) {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.stateMachine.isUserRotating = false;

    if (this.dragMoved) return;

    const rect = this.canvas.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    // In TREE state: clicking directly on the tree unwraps into EXPLODE
    if (this.stateMachine.state === APP_STATES.TREE && this.treeHitTarget) {
      const treeHits = this.raycaster.intersectObject(this.treeHitTarget, false);
      if (treeHits.length > 0) {
        this.stateMachine.setState(APP_STATES.EXPLODE);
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
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
  }
}
