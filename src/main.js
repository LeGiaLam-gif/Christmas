import * as THREE from 'three';
import {
  APP_STATES,
  CARD_CONFIG,
  GESTURES,
  HAND_CONFIG,
  TREE_CONFIG,
  TYPOGRAPHY_CONFIG,
  frost,
  light,
  tree,
  treeView,
} from './config.js';
import { SceneManager } from './core/SceneManager.js';
import { PostProcessing } from './core/PostProcessing.js';
import { StateMachine } from './core/StateMachine.js';
import { HandTracker } from './systems/HandTracker.js';
import { GestureClassifier } from './systems/GestureClassifier.js';
import { InputFallback } from './systems/InputFallback.js';
import { BackgroundAudio } from './systems/BackgroundAudio.js';
import { ChristmasTree } from './actors/ChristmasTree.js';
import { PolaroidGallery } from './actors/PolaroidGallery.js';
import { SnowGirl2D } from './actors/SnowGirl2D.js';
import { SnowStoryParticles } from './actors/SnowStoryParticles.js';
import { Starfield } from './layers/Starfield.js';
import { SnowIsland } from './layers/SnowIsland.js';
import { SnowSystem, getWideSnowHeight } from './layers/SnowSystem.js';
import { DistantVillage } from './layers/DistantVillage.js';
import { HandSkeletonCanvas } from './ui/HandSkeletonCanvas.js';
import { StoryOverlay } from './ui/StoryOverlay.js';
import { FrostController } from './ui/FrostController.js';
import { PolaroidCardOverlay } from './ui/PolaroidCardOverlay.js';

const FROST_SESSION_KEY = 'christmas_frost_seen';

function applyTypographyConfig() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const rootStyle = document.documentElement.style;
  if (TYPOGRAPHY_CONFIG.fontFamily) {
    rootStyle.setProperty('--font-project', TYPOGRAPHY_CONFIG.fontFamily);
  }
  const c = TYPOGRAPHY_CONFIG.card || {};
  const map = {
    '--card-front-title-size': c.frontTitleSize,
    '--card-front-date-size': c.frontDateSize,
    '--card-back-kicker-size': c.backKickerSize,
    '--card-back-title-size': c.backTitleSize,
    '--card-back-wish-size': c.backWishSize,
    '--card-back-wish-line-height': c.backWishLineHeight,
    '--card-back-sig-size': c.backSignatureSize,
  };
  for (const [cssVar, val] of Object.entries(map)) {
    if (val !== undefined && val !== null && String(val).length > 0) {
      rootStyle.setProperty(cssVar, String(val));
    }
  }

  // Opened 3D card dimensions from CARD_CONFIG
  if (typeof CARD_CONFIG.scale === 'number' && CARD_CONFIG.scale > 0) {
    rootStyle.setProperty('--card-open-scale', String(CARD_CONFIG.scale));
  }
  if (typeof CARD_CONFIG.maxWidthPx === 'number' && CARD_CONFIG.maxWidthPx > 0) {
    rootStyle.setProperty('--card-max-px', `${CARD_CONFIG.maxWidthPx}px`);
  }
  if (typeof CARD_CONFIG.maxViewportWidthPct === 'number' && CARD_CONFIG.maxViewportWidthPct > 0) {
    rootStyle.setProperty('--card-max-vw', `${CARD_CONFIG.maxViewportWidthPct}vw`);
  }
  if (typeof CARD_CONFIG.maxViewportHeightPct === 'number' && CARD_CONFIG.maxViewportHeightPct > 0) {
    rootStyle.setProperty('--card-max-vh', `${CARD_CONFIG.maxViewportHeightPct}dvh`);
  }
  if (
    typeof CARD_CONFIG.mobileMaxViewportWidthPct === 'number' &&
    CARD_CONFIG.mobileMaxViewportWidthPct > 0
  ) {
    rootStyle.setProperty('--card-mobile-max-vw', `${CARD_CONFIG.mobileMaxViewportWidthPct}vw`);
  }
  if (
    typeof CARD_CONFIG.mobileMaxViewportHeightPct === 'number' &&
    CARD_CONFIG.mobileMaxViewportHeightPct > 0
  ) {
    rootStyle.setProperty('--card-mobile-max-vh', `${CARD_CONFIG.mobileMaxViewportHeightPct}dvh`);
  }
  if (CARD_CONFIG.aspectRatio) {
    const ratioStr = String(CARD_CONFIG.aspectRatio).trim();
    rootStyle.setProperty('--card-aspect-ratio', ratioStr);
    const parts = ratioStr.split('/').map((n) => Number(n.trim()));
    if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
      rootStyle.setProperty('--card-aspect-num', (parts[0] / parts[1]).toFixed(6));
    } else if (parts.length === 1 && parts[0] > 0) {
      rootStyle.setProperty('--card-aspect-num', parts[0].toFixed(6));
    }
  }
}

class ChristmasExperienceApp {
  constructor() {
    applyTypographyConfig();
    this.webglCanvas = document.getElementById('webgl-canvas');
    this.videoEl = document.getElementById('webcam');
    this.handWidgetEl = document.getElementById('hand-widget');
    this.handCanvasEl = document.getElementById('hand-canvas');
    this.handGestureLabelEl = document.getElementById('hand-gesture-label');

    this.btnAudio = document.getElementById('btn-audio');
    this.btnWebcam = document.getElementById('btn-webcam');
    this.btnSnowBack = document.getElementById('btn-snow-back');
    this.btnSnowAudio = document.getElementById('btn-snow-audio');
    this.btnSnowWebcam = document.getElementById('btn-snow-webcam');
    this.treeClickHintEl = document.getElementById('tree-click-hint');
    this.continueSnowBtnEl = document.getElementById('btn-continue-snow');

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
    this._startInFrost = this._shouldStartInFrost();
    this.frostController = null;
    this.treeNetYawRad = 0;
    this._lastTreeRotY = 0;
    this._wasInTreeState = !this._startInFrost;
    this._hasTriggeredAutoViewSwitch = false;

    this._initCore();
    this._initWorld();
    this._initSystems();
    this._initUIEvents();
    this._exposeDiagnostics();

    // Flush clock delta when returning from a background tab so timelines never jump
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.clock.getDelta();
      }
    });

    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _shouldStartInFrost() {
    if (!frost.enabled) return false;
    if (!frost.showOnce) return true;
    try {
      return window.sessionStorage.getItem(FROST_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  }

  _markFrostSeen() {
    if (!frost.showOnce) return;
    try {
      window.sessionStorage.setItem(FROST_SESSION_KEY, '1');
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  _startFrostOpening() {
    if (this.frostController) {
      this.frostController.dispose();
      this.frostController = null;
    }
    this.storyOverlay.setFrostHidden(true);
    this.storyOverlay.onStateChange(APP_STATES.FROST);
    this.frostController = new FrostController({
      postProcessing: this.postProcessing,
      getReducedMotion: () => this.reducedMotion,
      onFirstInteraction: () => {
        if (this.backgroundAudio) {
          this.backgroundAudio.startFromInteraction();
        }
      },
      onComplete: () => this._onFrostComplete(),
    });
  }

  _onFrostComplete() {
    this._markFrostSeen();
    this.frostController = null;
    // Beat 4: reveal title, subtitle, unwrap hint & controls (fade-in + slide up 10px) and unlock TREE/1-4/gestures
    this.storyOverlay.setFrostHidden(false);
    this.stateMachine.setState(APP_STATES.TREE, { fromFrost: true });
  }

  _exposeDiagnostics() {
    if (typeof window === 'undefined') return;
    window.__christmasDebug = {
      getSnapshot: () => ({
        state: this.stateMachine.state,
        viewedCount: this.stateMachine.viewedCount,
        isTransitioning: this.stateMachine.isTransitioning,
        canContinueToSnow: this.stateMachine.canContinueToSnow,
        progress: this.stateMachine.progress,
        snowBlend: this.stateMachine.snowBlend,
        islandDissolve: this.stateMachine.islandDissolve,
        girlOpacity: this.stateMachine.girlOpacity,
        landscapeBlend: this.stateMachine.landscapeBlend,
        storyUiBlend: this.stateMachine.storyUiBlend,
        foliageCount: this.christmasTree.foliagePoints.geometry.getAttribute('position').count,
        trunkCount: this.christmasTree.trunkPoints.geometry.getAttribute('position').count,
        treeVisible: this.christmasTree.group.visible,
        islandVisible: this.snowIsland.group.visible,
        ringsVisible: this.snowIsland.ringsGroup.visible,
        girlVisible: this.snowGirl2D.group.visible,
        villageVisible: this.distantVillage.group.visible,
        activePhotoIndex: this.polaroidGallery.activeIndex,
        rotY: Number(this.stateMachine.rotY.toFixed(4)),
        treePos: {
          x: Number(this.islandGroup.position.x.toFixed(3)),
          y: Number(this.islandGroup.position.y.toFixed(3)),
          z: Number(this.islandGroup.position.z.toFixed(3)),
        },
        postPassCount: this.postProcessing.finalComposer.passes.length,
        memory: {
          geometries: this.sceneManager.renderer.info.memory.geometries,
          textures: this.sceneManager.renderer.info.memory.textures,
        },
        frost: this.frostController
          ? this.frostController.getDebugInfo()
          : {
              active: false,
              phase: 'DONE',
              method: frost.method,
              lowPerf: false,
              clearedRatio: 1,
              wipeDustCount: 0,
              burstShardCount: 0,
            },
        storyParticles: this.snowStoryParticles ? this.snowStoryParticles.getDebugInfo() : null,
        girlParticles: this.snowGirl2D ? this.snowGirl2D.getDebugInfo() : null,
        cardOverlay: this.polaroidCardOverlay ? this.polaroidCardOverlay.getDebugInfo() : null,
        audio: this.backgroundAudio ? this.backgroundAudio.getDebugInfo() : null,
      }),
      restartFrostForTest: () => {
        if (this.frostController) {
          this.frostController.dispose();
          this.frostController = null;
        }
        this.stateMachine.state = APP_STATES.FROST;
        this.stateMachine.previousState = APP_STATES.FROST;
        this._wasInTreeState = false;
        this._startFrostOpening();
      },
      getCardScreenPoints: () => {
        const cam = this.sceneManager.camera;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const v = new THREE.Vector3();
        this.polaroidGallery.group.updateWorldMatrix(true, true);
        return this.polaroidGallery.cards
          .filter((c) => c.group.visible)
          .map((c) => {
            c.group.getWorldPosition(v).project(cam);
            return {
              index: c.index,
              x: Math.round((v.x * 0.5 + 0.5) * w),
              y: Math.round((-v.y * 0.5 + 0.5) * h),
              z: v.z,
            };
          })
          .filter((p) => p.z > -1 && p.z < 1 && p.x > 40 && p.x < w - 40 && p.y > 90 && p.y < h - 120)
          .sort((a, b) => a.z - b.z);
      },
    };
  }

  _initCore() {
    this.sceneManager = new SceneManager(this.webglCanvas);
    this.postProcessing = new PostProcessing(
      this.sceneManager.renderer,
      this.sceneManager.scene,
      this.sceneManager.camera
    );
    this.stateMachine = new StateMachine(
      this._startInFrost ? APP_STATES.FROST : APP_STATES.TREE
    );
    this.stateMachine.updateViewportMetrics(this.sceneManager.getSnowLayoutCamera());

    this.sceneManager.onResize((w, h) => {
      this.postProcessing.resize(w, h);
      this.stateMachine.updateViewportMetrics(this.sceneManager.getSnowLayoutCamera());
      this.christmasTree.onResize();
      this.snowIsland.onResize();
      this.starfield.onResize();
      this.snowSystem.onResize();
      this.distantVillage.onResize();
      this.snowGirl2D.onResize(this.sceneManager.getSnowLayoutCamera());
      this.snowStoryParticles.onResize();
      if (this.frostController) {
        this.frostController.resize(w, h);
      }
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

    // SNOW landscape layers, standalone 2D girl actor & pure-particle Page 4 calligraphy
    this.snowSystem = new SnowSystem();
    this.distantVillage = new DistantVillage();
    this.snowGirl2D = new SnowGirl2D();
    this.snowGirl2D.updateLayout(this.sceneManager.getSnowLayoutCamera());
    this.snowStoryParticles = new SnowStoryParticles();

    scene.add(
      this.snowSystem.group,
      this.distantVillage.group,
      this.snowGirl2D.group,
      this.snowStoryParticles.group
    );
  }

  _initSystems() {
    this.backgroundAudio = new BackgroundAudio({
      toggleButtons: [this.btnAudio, this.btnSnowAudio],
      initialState: this.stateMachine.state,
    });
    this.storyOverlay = new StoryOverlay();
    this.polaroidCardOverlay = new PolaroidCardOverlay({
      onRequestClose: () => {
        if (this.stateMachine.state === APP_STATES.PHOTO && !this.stateMachine.isTransitioning) {
          this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion: this.reducedMotion });
        }
      },
      onFrontImageChange: (idx, dataUrl) => {
        this.polaroidGallery.setCardCustomFrontImage(idx, dataUrl);
      },
      getReducedMotion: () => this.reducedMotion,
    });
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

    this.inputFallback = new InputFallback({
      canvas: this.webglCanvas,
      camera: this.sceneManager.camera,
      stateMachine: this.stateMachine,
      polaroidGallery: this.polaroidGallery,
      treeHitTarget: this.treeHitMesh,
      islandHitTargets: this.snowIsland.getInteractiveMeshes(),
      sceneManager: this.sceneManager,
      onToggleTree: () => {
        this.christmasTree.group.visible = !this.christmasTree.group.visible;
      },
      onUnwrapTree: () => this.unwrapTreeFromMain(),
      onEnterSnow: () => this.enterSnowScene(),
      onReplayTree: () => this.replayFromBeginning(),
      onTreeHoverChange: (hovered) => {
        this.isTreeHovered = hovered;
      },
      onDetectTouch: (isTouch) => {
        this.storyOverlay.setTouchMode(isTouch);
      },
      getReducedMotion: () => this.reducedMotion,
    });

    this.stateMachine.onStateChange((nextState, prevState, options) => {
      this.storyOverlay.onStateChange(nextState);
      if (this.backgroundAudio) {
        this.backgroundAudio.setSceneState(nextState);
      }

      if (nextState !== APP_STATES.TREE) {
        this.isTreeHovered = false;
        this.webglCanvas.style.cursor = '';
      }

      if (nextState === APP_STATES.TREE && prevState === APP_STATES.SNOW) {
        // Full replay reset: camera, 5-turn tracker, hover state & active photo index
        this.sceneManager.resetForReplay();
        this.treeNetYawRad = 0;
        this._hasTriggeredAutoViewSwitch = false;
        this.polaroidGallery.clearActive();
      }

      if (nextState === APP_STATES.PHOTO) {
        this.zoomTriggeredByHand = Boolean(options && options.fromHand);
        this.polaroidGallery.setActiveIndex(
          typeof options?.photoIndex === 'number' ? options.photoIndex : -1,
          this.sceneManager.camera
        );
        const screenOrigin = this.polaroidGallery.getCardScreenPosition(
          this.polaroidGallery.activeIndex,
          this.sceneManager.camera
        );
        this.polaroidCardOverlay.open(this.polaroidGallery.activeIndex, screenOrigin);
      } else {
        if (prevState === APP_STATES.PHOTO) {
          this.polaroidCardOverlay.close();
        }
        this.zoomTriggeredByHand = false;
      }
    });

    this.handSkeletonCanvas.draw(null, GESTURES.NONE, false);

    if (this._startInFrost) {
      this._startFrostOpening();
    }
  }

  /**
   * Shared unwrap action triggered identically by clicking/tapping the 3D tree OR the opening hint <button>.
   */
  unwrapTreeFromMain() {
    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;
    if (this.stateMachine.state === APP_STATES.TREE) {
      this.isTreeHovered = false;
      this.webglCanvas.style.cursor = '';
      this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion: this.reducedMotion });
    }
  }

  /**
   * Single shared SNOW trigger called identically by Key 4, "Continue to the final scene ✦" button,
   * clicking/tapping the snow island or 2 luminous rings in EXPLODE, and the PEACE hand gesture.
   */
  enterSnowScene() {
    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;
    this.isTreeHovered = false;
    this.webglCanvas.style.cursor = '';
    this.stateMachine.setState(APP_STATES.SNOW, { reducedMotion: this.reducedMotion });
  }

  /**
   * Shared replay action ("↺" Xem lại từ đầu, Key 1, or FIST/Esc from SNOW):
   * Returns cleanly to TREE with viewedCount = 0, restored island/rings/photos/camera/auto-spin,
   * and cleared girl/village/story text. Never replays FROST.
   */
  replayFromBeginning() {
    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;
    this.isTreeHovered = false;
    this.webglCanvas.style.cursor = '';
    if (this.stateMachine.state === APP_STATES.TREE) {
      this.sceneManager.resetForReplay();
      this.treeNetYawRad = 0;
      this._hasTriggeredAutoViewSwitch = false;
      return;
    }
    this.stateMachine.setState(APP_STATES.TREE, { reducedMotion: this.reducedMotion });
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
        this.replayFromBeginning();
      });
    }

    if (this.treeClickHintEl) {
      this.treeClickHintEl.addEventListener('click', () => {
        this.unwrapTreeFromMain();
      });
    }

    if (this.continueSnowBtnEl) {
      this.continueSnowBtnEl.addEventListener('click', () => {
        if (!this.stateMachine.canContinueToSnow) return;
        this.enterSnowScene();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'm' || e.key === 'M') {
        if (this.backgroundAudio) {
          this.backgroundAudio.toggle();
        }
      }
    });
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

      // Strict FROST & transition lock: keep drawing hand skeleton, but block ALL gesture state changes
      if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;

      if (this.lastGestureResult.detected) {
        this.lastHandSeenMs = nowMs;

        if (this.lastGestureResult.changed) {
          const g = this.lastGestureResult.gesture;

          if (g === GESTURES.PINCH) {
            if (this.stateMachine.state === APP_STATES.EXPLODE) {
              this.stateMachine.setState(APP_STATES.PHOTO, {
                photoIndex: -1,
                fromHand: true,
                reducedMotion: this.reducedMotion,
              });
            }
          } else if (g === GESTURES.OPEN_PALM) {
            this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion: this.reducedMotion });
          } else if (g === GESTURES.FIST) {
            this.replayFromBeginning();
          } else if (g === GESTURES.PEACE) {
            this.enterSnowScene();
          }
        }

        if (
          this.stateMachine.state === APP_STATES.PHOTO &&
          this.zoomTriggeredByHand &&
          this.lastGestureResult.gesture !== GESTURES.PINCH
        ) {
          this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion: this.reducedMotion });
        }
      } else if (
        this.stateMachine.state === APP_STATES.PHOTO &&
        this.zoomTriggeredByHand
      ) {
        this.stateMachine.setState(APP_STATES.EXPLODE, { reducedMotion: this.reducedMotion });
      }
    }

    if (this.stateMachine.isFrostLocked || this.stateMachine.isTransitioning) return;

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
      this.replayFromBeginning();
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
    this.stateMachine.update(dt, { autoSpinMultiplier, reducedMotion: this.reducedMotion });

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
        !this.stateMachine.isTransitioning &&
        !this.stateMachine.isUserRotating &&
        Math.abs(this.treeNetYawRad) >= targetTurns * Math.PI * 2.0
      ) {
        this._hasTriggeredAutoViewSwitch = true;
        this.sceneManager.triggerPostSpinViewSwitch();
      }
    }
    this._wasInTreeState = inTreeNow;

    // 2b. Smooth camera across TREE auto-framing, EXPLODE/PHOTO legacy pose, and eye-level SNOW pose (1.2-2.5s)
    const treeCamWeight = Math.max(
      0.0,
      1.0 - Math.max(this.stateMachine.progress, this.stateMachine.islandDissolve, this.stateMachine.snowCamBlend)
    );
    this.sceneManager.applyCameraForState(
      treeCamWeight,
      dt,
      this.reducedMotion,
      this.stateMachine.snowCamBlend
    );

    // 3. Radial Night Space & Cluster Transforms
    this.sceneManager.updateAtmosphere(
      this.stateMachine.landscapeBlend,
      this.stateMachine.treeOffsetX
    );
    this.islandGroup.position.x = this.stateMachine.treeOffsetX;
    this.islandGroup.position.z = this.stateMachine.treeOffsetZ || 0;
    this.islandGroup.scale.setScalar(this.stateMachine.treeScale);

    // Ground the reformed full Christmas tree solidly into the wide snow plain in SNOW (zero floating gap);
    // in TREE, gently float islandGroup on a calm 6s sine cycle (disabled under reduced-motion or SNOW)
    const wideGroundY = getWideSnowHeight(
      this.stateMachine.treeOffsetX,
      this.stateMachine.treeOffsetZ || 0
    );
    const trunkWorldBottomOffset = TREE_CONFIG.trunkBottomY * this.stateMachine.treeScale;
    const snowGroundAnchorY =
      (wideGroundY - trunkWorldBottomOffset - 0.10) * this.stateMachine.landscapeBlend;
    const floatBobY = this.reducedMotion
      ? 0
      : Math.sin((this.elapsedTime * Math.PI * 2.0) / 6.0) *
        0.095 *
        treeCamWeight *
        (1.0 - this.stateMachine.islandDissolve);
    this.islandGroup.position.y = snowGroundAnchorY + floatBobY;

    // Rotate ONLY islandGroup around trunk axis; ringsGroup tracks position/sink & scale WITHOUT rotating!
    this.islandGroup.rotation.y = this.stateMachine.rotY;
    this.islandGroup.rotation.x = this.stateMachine.rotX * this.stateMachine.progress;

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
      this.stateMachine.landscapeBlend,
      this.stateMachine.progress,
      lightBreath,
      this.reducedMotion,
      this.sceneManager.camera,
      this.stateMachine.islandDissolve
    );
    this.snowIsland.ringsGroup.position.set(
      this.islandGroup.position.x,
      this.islandGroup.position.y + (this.snowIsland.ringsSinkY || 0),
      this.islandGroup.position.z
    );
    this.snowIsland.ringsGroup.scale.copy(this.islandGroup.scale);

    this.polaroidGallery.update(
      dt,
      this.elapsedTime,
      this.stateMachine,
      this.sceneManager.camera,
      this.reducedMotion
    );

    // Independent falling snow (all states) + wide SNOW landscape + distant village + cream-gold girl
    this.snowSystem.update(
      dt,
      this.elapsedTime,
      this.stateMachine.landscapeBlend,
      this.stateMachine.progress,
      this.stateMachine.treeOffsetX
    );
    this.distantVillage.update(
      dt,
      this.elapsedTime,
      this.stateMachine.landscapeBlend
    );
    this.snowGirl2D.update(
      this.elapsedTime,
      this.stateMachine,
      this.reducedMotion
    );
    this.snowStoryParticles.update(
      this.elapsedTime,
      this.stateMachine,
      this.reducedMotion
    );

    // 5. Story-Flow HUD Overlay (TREE hint, EXPLODE continue button, SNOW quote + ↺ controls)
    this.storyOverlay.update(this.stateMachine);

    // 5b. Opening FROST Controller (updates wipe/melt/shatter/auto-clear/clean-pause timeline)
    if (this.frostController) {
      this.frostController.update(dt);
    }

    // 5c. Interactive 3D Polaroid Greeting Card Overlay (live winter bokeh art, 3D tilt, shooting stars & golden dust)
    if (this.polaroidCardOverlay) {
      this.polaroidCardOverlay.update(dt);
    }

    // 5d. Background Ambient Music smooth volume fade & per-scene ducking
    if (this.backgroundAudio) {
      this.backgroundAudio.update();
    }

    // 6. Selective Bloom (star & spiral ribbon only, strength 0.6, radius 0.5) + ACES Filmic (+ optional FrostPostPass)
    // Keep the live 3D space running clearly behind the central 3D Polaroid card at all times
    this.postProcessing.render();
  }
}

function bootApp() {
  new ChristmasExperienceApp();
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootApp, { once: true });
} else {
  bootApp();
}
