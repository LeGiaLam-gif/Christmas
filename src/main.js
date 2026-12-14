import * as THREE from 'three';
import { APP_STATES, GESTURES, HAND_CONFIG, tree } from './config.js';
import { SceneManager, getSnowMoundHeight } from './core/SceneManager.js';
import { PostProcessing } from './core/PostProcessing.js';
import { StateMachine } from './core/StateMachine.js';
import { HandTracker } from './systems/HandTracker.js';
import { GestureClassifier } from './systems/GestureClassifier.js';
import { InputFallback } from './systems/InputFallback.js';
import { AudioController } from './systems/AudioController.js';
import { ChristmasTree } from './actors/ChristmasTree.js';
import { PolaroidGallery } from './actors/PolaroidGallery.js';
import { Snowman } from './actors/Snowman.js';
import { PointCloudCharacters } from './actors/PointCloudCharacters.js';
import { Starfield } from './layers/Starfield.js';
import { SnowIsland } from './layers/SnowIsland.js';
import { SnowSystem } from './layers/SnowSystem.js';
import { FloatingHouses } from './layers/FloatingHouses.js';
import { HandSkeletonCanvas } from './ui/HandSkeletonCanvas.js';
import { StoryOverlay } from './ui/StoryOverlay.js';

class ChristmasExperienceApp {
  constructor() {
    this.webglCanvas = document.getElementById('webgl-canvas');
    this.videoEl = document.getElementById('webcam');
    this.handWidgetEl = document.getElementById('hand-widget');
    this.handCanvasEl = document.getElementById('hand-canvas');
    this.handGestureLabelEl = document.getElementById('hand-gesture-label');

    this.btnWebcam = document.getElementById('btn-webcam');
    this.btnAudio = document.getElementById('btn-audio');
    this.btnSnowBack = document.getElementById('btn-snow-back');
    this.btnSnowWebcam = document.getElementById('btn-snow-webcam');
    this.treeClickHintEl = document.getElementById('tree-click-hint');

    this.clock = new THREE.Clock();
    this.elapsedTime = 0;

    this.zoomTriggeredByHand = false;
    this.lastHandSeenMs = 0;
    this.lastGestureResult = { detected: false, gesture: GESTURES.NONE, panTarget: null };

    this._initCore();
    this._initWorld();
    this._initSystems();
    this._initUIEvents();

    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _initCore() {
    this.sceneManager = new SceneManager(this.webglCanvas);
    this.postProcessing = new PostProcessing(
      this.sceneManager.renderer,
      this.sceneManager.scene,
      this.sceneManager.camera
    );
    this.stateMachine = new StateMachine();
    this.stateMachine.updateViewportMetrics(this.sceneManager.camera);

    this.sceneManager.onResize((w, h) => {
      this.postProcessing.resize(w, h);
      this.stateMachine.updateViewportMetrics(this.sceneManager.camera);
      this.christmasTree.onResize();
      this.snowIsland.onResize();
      this.starfield.onResize();
      this.snowSystem.onResize();
      this.pointCloudCharacters.onResize();
    });
  }

  _initWorld() {
    const scene = this.sceneManager.scene;

    // Deep cosmic twinkling starfield
    this.starfield = new Starfield();
    scene.add(this.starfield.group);

    // Primary rotating island cluster: untouched ChristmasTree + SnowIsland + gifts + ground sparkles
    // Only islandGroup rotates around the exact trunk centerline (x=0, z=0); sky/stars/snowfall stay stationary.
    this.islandGroup = new THREE.Group();
    this.christmasTree = new ChristmasTree();
    this.snowIsland = new SnowIsland();
    this.polaroidGallery = new PolaroidGallery();

    // Invisible click hit-cone around the untouched tree so clicking the tree (not dragging) unwraps to EXPLODE
    const hitHeight = tree.topY - tree.foliageBottomY + 0.95;
    const hitGeo = new THREE.CylinderGeometry(0.32, tree.baseRadius * 0.96, hitHeight, 16, 1, false);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    this.treeHitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.treeHitMesh.position.y = (tree.topY + tree.foliageBottomY) * 0.5 + 0.12;
    this.treeHitMesh.userData.hideInBloom = true;

    this.islandGroup.add(
      this.christmasTree.group,
      this.snowIsland.group,
      this.polaroidGallery.group,
      this.treeHitMesh
    );
    scene.add(this.islandGroup);

    // SNOW Story layers & actors (hidden during TREE/EXPLODE/PHOTO)
    this.snowSystem = new SnowSystem();
    this.snowman = new Snowman();
    this.floatingHouses = new FloatingHouses();
    this.pointCloudCharacters = new PointCloudCharacters();

    scene.add(
      this.snowSystem.group,
      this.snowman.group,
      this.floatingHouses.group,
      this.pointCloudCharacters.group
    );
  }

  _initSystems() {
    this.storyOverlay = new StoryOverlay();
    this.handSkeletonCanvas = new HandSkeletonCanvas(
      this.handCanvasEl,
      this.handGestureLabelEl
    );

    this.gestureClassifier = new GestureClassifier();
    this.handTracker = new HandTracker(this.videoEl, (status, label) => {
      this._updateWebcamButton(status, label);
      if (status === 'active') {
        this.lastHandSeenMs = performance.now();
      } else {
        this.gestureClassifier.reset();
        this.lastGestureResult = { detected: false, gesture: GESTURES.NONE, panTarget: null };
        this.handSkeletonCanvas.draw(null, GESTURES.NONE, false);
      }
    });

    this.audioController = new AudioController(this.btnAudio);

    this.inputFallback = new InputFallback({
      canvas: this.webglCanvas,
      camera: this.sceneManager.camera,
      stateMachine: this.stateMachine,
      polaroidGallery: this.polaroidGallery,
      treeHitTarget: this.treeHitMesh,
    });

    this.stateMachine.onStateChange((nextState, _prevState, options) => {
      this.storyOverlay.onStateChange(nextState);

      if (nextState === APP_STATES.PHOTO) {
        this.zoomTriggeredByHand = Boolean(options && options.fromHand);
        this.polaroidGallery.setActiveIndex(
          typeof options?.photoIndex === 'number' ? options.photoIndex : -1,
          this.sceneManager.camera
        );
      } else {
        this.zoomTriggeredByHand = false;
      }
    });

    this.handSkeletonCanvas.draw(null, GESTURES.NONE, false);
  }

  _initUIEvents() {
    if (this.btnWebcam) {
      this.btnWebcam.addEventListener('click', () => {
        this.handTracker.toggle();
      });
    }

    if (this.btnSnowWebcam) {
      this.btnSnowWebcam.addEventListener('click', () => {
        this.handTracker.toggle();
      });
    }

    if (this.btnSnowBack) {
      this.btnSnowBack.addEventListener('click', () => {
        this.stateMachine.setState(APP_STATES.TREE);
      });
    }

    if (this.treeClickHintEl) {
      this.treeClickHintEl.addEventListener('click', () => {
        if (this.stateMachine.state === APP_STATES.TREE) {
          this.stateMachine.setState(APP_STATES.EXPLODE);
        }
      });
    }
  }

  _updateWebcamButton(status, label) {
    const buttons = [this.btnWebcam, this.btnSnowWebcam].filter(Boolean);
    for (const btn of buttons) {
      btn.classList.remove('is-active', 'is-loading', 'is-error');
      if (status === 'active') btn.classList.add('is-active');
      else if (status === 'loading') btn.classList.add('is-loading');
      else if (status === 'error') btn.classList.add('is-error');
      btn.title = label || 'Toggle Camera';
    }

    // Camera skeleton widget is strictly shown ONLY when camera is active/loading
    if (this.handWidgetEl) {
      this.handWidgetEl.hidden = status !== 'active' && status !== 'loading';
    }
  }

  _processHandTracking(nowMs) {
    if (!this.handTracker.isRunning) return;

    const { isNewFrame, landmarks } = this.handTracker.detect(nowMs);

    if (isNewFrame) {
      this.lastGestureResult = this.gestureClassifier.update(landmarks);
      this.handSkeletonCanvas.draw(landmarks, this.lastGestureResult.gesture, true);

      if (this.lastGestureResult.detected) {
        this.lastHandSeenMs = nowMs;

        if (this.lastGestureResult.changed) {
          const g = this.lastGestureResult.gesture;

          if (g === GESTURES.PINCH) {
            if (this.stateMachine.state === APP_STATES.EXPLODE) {
              this.stateMachine.setState(APP_STATES.PHOTO, {
                photoIndex: -1,
                fromHand: true,
              });
            }
          } else if (g === GESTURES.OPEN_PALM) {
            this.stateMachine.setState(APP_STATES.EXPLODE);
          } else if (g === GESTURES.FIST) {
            this.stateMachine.setState(APP_STATES.TREE);
          } else if (g === GESTURES.PEACE) {
            this.stateMachine.setState(APP_STATES.SNOW);
          }
        }

        if (
          this.stateMachine.state === APP_STATES.PHOTO &&
          this.zoomTriggeredByHand &&
          this.lastGestureResult.gesture !== GESTURES.PINCH
        ) {
          this.stateMachine.setState(APP_STATES.EXPLODE);
        }
      } else if (
        this.stateMachine.state === APP_STATES.PHOTO &&
        this.zoomTriggeredByHand
      ) {
        this.stateMachine.setState(APP_STATES.EXPLODE);
      }
    }

    if (
      this.lastGestureResult.detected &&
      this.stateMachine.state === APP_STATES.EXPLODE &&
      this.lastGestureResult.panTarget &&
      !this.stateMachine.isUserRotating
    ) {
      this.stateMachine.setPanTarget(
        this.lastGestureResult.panTarget.rotY,
        this.lastGestureResult.panTarget.rotX
      );
    }

    if (
      !this.lastGestureResult.detected &&
      this.stateMachine.state !== APP_STATES.TREE &&
      nowMs - this.lastHandSeenMs >= HAND_CONFIG.lostHandTimeoutSeconds * 1000
    ) {
      this.stateMachine.setState(APP_STATES.TREE);
    }
  }

  _animate(nowMs) {
    requestAnimationFrame(this._animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedTime += dt;

    // 1. Hand Tracking & Gesture State Routing
    this._processHandTracking(nowMs);

    // 2. Single-State Machine (easeInOutCubic 1.25-1.6s transitions)
    this.stateMachine.update(dt);

    // 3. Radial Night Space & Cluster Transforms
    this.sceneManager.updateAtmosphere(
      this.stateMachine.snowBlend,
      this.stateMachine.treeOffsetX
    );
    this.islandGroup.position.x = this.stateMachine.treeOffsetX;
    this.islandGroup.scale.setScalar(this.stateMachine.treeScale);
    // Keep island + trunk base anchored cleanly onto the wide snow landscape height when scaled & shifted in SNOW
    const targetGroundY = getSnowMoundHeight(this.stateMachine.treeOffsetX, 0);
    const originGroundY = getSnowMoundHeight(0, 0);
    this.islandGroup.position.y =
      (targetGroundY - originGroundY * this.stateMachine.treeScale) * this.stateMachine.snowBlend;
    // Rotate ONLY islandGroup around trunk axis; allow vertical pitch only when exploded in EXPLODE
    this.islandGroup.rotation.y = this.stateMachine.rotY;
    this.islandGroup.rotation.x = this.stateMachine.rotX * this.stateMachine.progress;

    // 4. Update 3D Actors & Layers
    this.starfield.update(this.elapsedTime);
    this.christmasTree.update(
      this.elapsedTime,
      this.stateMachine.progress,
      this.stateMachine.rotY
    );
    this.snowIsland.update(
      this.elapsedTime,
      this.stateMachine.snowBlend,
      this.stateMachine.progress
    );
    this.polaroidGallery.update(
      dt,
      this.elapsedTime,
      this.stateMachine,
      this.sceneManager.camera
    );

    // Shared snow mound & 3-layer falling snow stay active across TREE, EXPLODE, PHOTO & SNOW
    this.snowSystem.update(
      dt,
      this.elapsedTime,
      this.stateMachine.snowBlend,
      this.stateMachine.progress,
      this.stateMachine.treeOffsetX
    );
    this.snowman.update(this.elapsedTime, this.stateMachine.snowBlend);
    this.floatingHouses.update(
      this.elapsedTime,
      this.stateMachine.snowTime,
      this.stateMachine.snowBlend
    );
    this.pointCloudCharacters.update(
      this.elapsedTime,
      this.stateMachine.snowTime,
      this.stateMachine.snowBlend
    );

    // 5. Snow Story 3s Blur-to-Sharp Text Overlay
    this.storyOverlay.update(this.stateMachine.state, this.stateMachine.snowTime);

    // 6. Selective Bloom (star & spiral ribbon only, strength 0.6, radius 0.5) + ACES Filmic
    this.postProcessing.render();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new ChristmasExperienceApp();
});
