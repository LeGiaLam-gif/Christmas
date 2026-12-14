import * as THREE from 'three';
import { APP_STATES, GESTURES, HAND_CONFIG, light, tree, treeView } from './config.js';
import { SceneManager, getSnowMoundHeight } from './core/SceneManager.js';
import { PostProcessing } from './core/PostProcessing.js';
import { StateMachine } from './core/StateMachine.js';
import { HandTracker } from './systems/HandTracker.js';
import { GestureClassifier } from './systems/GestureClassifier.js';
import { InputFallback } from './systems/InputFallback.js';
import { AudioController } from './systems/AudioController.js';
import { ChristmasTree } from './actors/ChristmasTree.js';
import { PolaroidGallery } from './actors/PolaroidGallery.js';
import { PointCloudCharacters } from './actors/PointCloudCharacters.js';
import { Starfield } from './layers/Starfield.js';
import { SnowIsland } from './layers/SnowIsland.js';
import { SnowSystem } from './layers/SnowSystem.js';
import { DistantVillage } from './layers/DistantVillage.js';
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

    // Live prefers-reduced-motion observer (disables 6s island bobbing and 3.8s light breathing)
    this.reducedMotion = false;
    if (typeof window !== 'undefined' && window.matchMedia) {
      this._motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = Boolean(this._motionQuery.matches);
      if (this._motionQuery.addEventListener) {
        this._motionQuery.addEventListener('change', (e) => {
          this.reducedMotion = Boolean(e.matches);
        });
      }
    }

    this.zoomTriggeredByHand = false;
    this.lastHandSeenMs = 0;
    this.lastGestureResult = { detected: false, gesture: GESTURES.NONE, panTarget: null };
    this.isTreeHovered = false;
    this.treeHoverBlend = 0;

    // Net signed yaw tracker from initial TREE reference point for smooth automatic angle switch after N full turns
    this.treeNetYawRad = 0;
    this._lastTreeRotY = 0;
    this._wasInTreeState = true;
    this._hasTriggeredAutoViewSwitch = false;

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
    this.stateMachine.updateViewportMetrics(this.sceneManager.getLegacyCamera());

    this.sceneManager.onResize((w, h) => {
      this.postProcessing.resize(w, h);
      this.stateMachine.updateViewportMetrics(this.sceneManager.getLegacyCamera());
      this.christmasTree.onResize();
      this.snowIsland.onResize();
      this.starfield.onResize();
      this.snowSystem.onResize();
      this.distantVillage.onResize();
      this.pointCloudCharacters.onResize(this.sceneManager.getLegacyCamera());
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
    // Rings & counter-rotating golden stardust stay stationary in world yaw (do NOT rotate with islandGroup!)
    scene.add(this.snowIsland.ringsGroup);

    // Measure actual islandGroup + star halo + outer stationary ring geometry for 360-deg TREE auto-framing
    this.sceneManager.setTreeFramingTargets(this.islandGroup, [
      this.christmasTree.group,
      this.snowIsland.group,
      this.snowIsland.ringsGroup,
    ]);

    // SNOW landscape layers & actors (wide snow plain, distant village hills/pines/cottages/smoke & cream-gold particle girl)
    this.snowSystem = new SnowSystem();
    this.distantVillage = new DistantVillage();
    this.pointCloudCharacters = new PointCloudCharacters();
    this.pointCloudCharacters.updateLayout(this.sceneManager.getLegacyCamera());

    scene.add(
      this.snowSystem.group,
      this.distantVillage.group,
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
      sceneManager: this.sceneManager,
      onToggleTree: () => {
        this.christmasTree.group.visible = !this.christmasTree.group.visible;
      },
      onUnwrapTree: () => this.unwrapTreeFromMain(),
      onTreeHoverChange: (hovered) => {
        this.isTreeHovered = hovered;
      },
    });

    this.stateMachine.onStateChange((nextState, _prevState, options) => {
      this.storyOverlay.onStateChange(nextState);

      if (nextState !== APP_STATES.TREE) {
        this.isTreeHovered = false;
        this.webglCanvas.style.cursor = '';
      }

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

  /**
   * Shared unwrap action triggered identically by clicking the 3D tree OR clicking the hint <button>.
   */
  unwrapTreeFromMain() {
    if (this.stateMachine.state === APP_STATES.TREE) {
      this.isTreeHovered = false;
      this.webglCanvas.style.cursor = '';
      this.stateMachine.setState(APP_STATES.EXPLODE);
    }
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
        this.unwrapTreeFromMain();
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

    // 2. Single-State Machine (easeInOutCubic 1.5s transitions + smooth hover spin slow-down to 30%)
    const hoverTarget = this.isTreeHovered && this.stateMachine.state === APP_STATES.TREE ? 1.0 : 0.0;
    this.treeHoverBlend += (hoverTarget - this.treeHoverBlend) * (1.0 - Math.exp(-7.0 * dt));
    const hoverSpinScale = 1.0 - 0.70 * this.treeHoverBlend;
    const autoSpinMultiplier = this.reducedMotion ? hoverSpinScale * 0.25 : hoverSpinScale;
    this.stateMachine.update(dt, { autoSpinMultiplier });

    // Track net signed 360-deg rotations relative to starting reference point in TREE.
    // Wait until the user releases mouse drag (!isUserRotating) before starting the smooth glide
    // so tiny vertical hand jitter while dragging NEVER cancels the transition mid-drag!
    const inTreeNow = this.stateMachine.state === APP_STATES.TREE;
    if (inTreeNow) {
      if (this._wasInTreeState) {
        const deltaYaw = this.stateMachine.rotY - this._lastTreeRotY;
        if (Math.abs(deltaYaw) < Math.PI) {
          this.treeNetYawRad += deltaYaw;
        }
      }
      this._lastTreeRotY = this.stateMachine.rotY;

      const targetTurns = treeView.autoSwitchAfterTurns ?? 0;
      if (
        !this._hasTriggeredAutoViewSwitch &&
        targetTurns > 0 &&
        !this.stateMachine.isUserRotating &&
        Math.abs(this.treeNetYawRad) >= targetTurns * Math.PI * 2.0
      ) {
        this._hasTriggeredAutoViewSwitch = true;
        this.sceneManager.triggerPostSpinViewSwitch();
      }
    }
    this._wasInTreeState = inTreeNow;

    // 2b. Auto-framed (and user-zoomed) camera strictly in TREE; restores exact legacy camera in EXPLODE/PHOTO/SNOW
    const treeCamWeight = Math.max(
      0.0,
      1.0 - Math.max(this.stateMachine.progress, this.stateMachine.snowBlend)
    );
    this.sceneManager.applyCameraForState(treeCamWeight, dt, this.reducedMotion);

    // 3. Radial Night Space & Cluster Transforms
    this.sceneManager.updateAtmosphere(
      this.stateMachine.snowBlend,
      this.stateMachine.treeOffsetX
    );
    this.islandGroup.position.x = this.stateMachine.treeOffsetX;
    this.islandGroup.scale.setScalar(this.stateMachine.treeScale);
    // Keep island rim nestled seamlessly into the wide snow ground when scaled & shifted right in SNOW;
    // in TREE, float the entire islandGroup gently up & down on a calm 6-second sine cycle (disabled in reduced motion)
    const originGroundY = getSnowMoundHeight(0, 0);
    const wideSnowY = -3.68;
    const snowAnchorY =
      (wideSnowY - originGroundY * this.stateMachine.treeScale) * this.stateMachine.snowBlend;
    const floatBobY = this.reducedMotion
      ? 0
      : Math.sin((this.elapsedTime * Math.PI * 2.0) / 6.0) * 0.095 * treeCamWeight;
    this.islandGroup.position.y = snowAnchorY + floatBobY;
    // Rotate ONLY islandGroup around trunk axis; ringsGroup tracks position/bob & scale WITHOUT rotating!
    this.islandGroup.rotation.y = this.stateMachine.rotY;
    this.islandGroup.rotation.x = this.stateMachine.rotX * this.stateMachine.progress;
    this.snowIsland.ringsGroup.position.copy(this.islandGroup.position);
    this.snowIsland.ringsGroup.scale.copy(this.islandGroup.scale);

    // 4. Update 3D Actors & Layers
    const breathPeriod = Math.max(0.2, light.breathPeriod || 3.8);
    const breathRaw =
      light.breathing && !this.reducedMotion
        ? 1.0 + Math.sin((this.elapsedTime * Math.PI * 2.0) / breathPeriod) * light.breathAmount
        : 1.0;
    const lightBreath = 1.0 + (breathRaw - 1.0) * treeCamWeight;

    const ribbonHoverBoost = 1.0 + 0.15 * this.treeHoverBlend;

    const camPitchRad = this.sceneManager.getTreePitchRad() * treeCamWeight;

    this.starfield.update(this.elapsedTime);
    this.christmasTree.update(
      this.elapsedTime,
      this.stateMachine.progress,
      this.stateMachine.rotY,
      lightBreath,
      ribbonHoverBoost,
      this.reducedMotion,
      camPitchRad
    );
    this.snowIsland.update(
      this.elapsedTime,
      this.stateMachine.snowBlend,
      this.stateMachine.progress,
      lightBreath,
      this.reducedMotion,
      this.sceneManager.camera
    );
    this.polaroidGallery.update(
      dt,
      this.elapsedTime,
      this.stateMachine,
      this.sceneManager.camera
    );

    // Independent falling snow (all states) + wide SNOW landscape + distant village + cream-gold girl
    this.snowSystem.update(
      dt,
      this.elapsedTime,
      this.stateMachine.snowBlend,
      this.stateMachine.progress,
      this.stateMachine.treeOffsetX
    );
    this.distantVillage.update(
      dt,
      this.elapsedTime,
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
