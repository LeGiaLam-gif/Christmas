import * as THREE from 'three';
import { COLORS, MOBILE_GESTURE_CONFIG, SNOW_CONFIG, TREE_CONFIG, treeView } from '../config.js';

const SPACE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const SPACE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCenterColor;
  uniform vec3 uMidColor;
  uniform vec3 uEdgeColor;
  uniform float uAspect;
  varying vec2 vUv;

  // Triangular-distribution Interleaved Gradient Noise (eliminates 8-bit gradient banding cleanly)
  float ignTriDither(vec2 fragCoord) {
    float n = fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
    float t = n * 2.0 - 1.0;
    return sign(t) * (1.0 - sqrt(max(0.0, 1.0 - abs(t))));
  }

  void main() {
    // 3-stop radial gradient centered right behind the tree: #1b4452 (center) -> #132d47 (mid) -> #0a1528 (4 corners)
    vec2 delta = vUv - vec2(0.5, 0.47);
    float scaleX = uAspect >= 1.0 ? min(1.26, uAspect * 0.76) : 1.0;
    float scaleY = uAspect < 1.0 ? min(1.24, (1.0 / max(uAspect, 0.35)) * 0.72) : 1.0;
    vec2 scaled = vec2(delta.x * scaleX, delta.y * scaleY);
    float cornerRef = length(vec2(0.5 * scaleX, 0.53 * scaleY));
    float r = clamp(length(scaled) / max(cornerRef, 0.001), 0.0, 1.0);

    vec3 color;
    if (r < 0.48) {
      color = mix(uCenterColor, uMidColor, smoothstep(0.0, 0.48, r));
    } else {
      color = mix(uMidColor, uEdgeColor, smoothstep(0.48, 1.0, r));
    }

    // Dither in linear space (~±0.75 LSB in sRGB after ACES) so dark teal-to-navy gradient has zero banding
    float dither = ignTriDither(gl_FragCoord.xy);
    color = max(vec3(0.0), color + vec3(dither * 0.0014));

    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Computes exact inverse-ACESFilmic linear RGB for a target hex color so that after
 * OutputPass applies ACESFilmicToneMapping + linearToSRGB, the fullscreen backdrop hits
 * the exact target sRGB colors (#1b4452, #132d47, #0a1528) without dark-toe crushing to black.
 */
function precompensateACESColor(hex) {
  const target = new THREE.Color(hex);
  const t = [target.r, target.g, target.b];
  const IN = [0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777];
  const OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
  const mul3 = (m, v) => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
  const evalAces = (lin) => {
    const v = mul3(IN, [lin[0] / 0.6, lin[1] / 0.6, lin[2] / 0.6]);
    const r = v.map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081));
    return mul3(OUT, r).map((c) => Math.max(0, Math.min(1, c)));
  };

  const inv = [t[0], t[1], t[2]];
  for (let i = 0; i < 36; i++) {
    const out = evalAces(inv);
    for (let k = 0; k < 3; k++) {
      inv[k] = Math.max(0, inv[k] + (t[k] - out[k]) * 0.72);
    }
  }
  return new THREE.Color().setRGB(inv[0], inv[1], inv[2], THREE.LinearSRGBColorSpace);
}

/**
 * Shared sculpted volumetric snow terrain offset:
 * - Soft mound piled gently around the trunk base (0, 0) so the tree feels planted in snow
 * - Natural rolling snowdrifts & shallow hollows around the clearing for real 3D relief
 * - Normalized so center crest (0, 0) remains cleanly at +0.34
 */
function rawSnowRelief(x, z) {
  const r2 = x * x + z * z;
  const trunkMound = 0.56 * Math.exp(-r2 / 3.8);
  const leftHill = 0.78 * Math.exp(-(((x + 4.3) * (x + 4.3)) / 5.2 + ((z - 0.6) * (z - 0.6)) / 4.2));
  const rightHill = 0.72 * Math.exp(-(((x - 4.6) * (x - 4.6)) / 5.6 + ((z + 0.8) * (z + 0.8)) / 4.5));
  const backLeftRidge = 0.64 * Math.exp(-(((x + 2.2) * (x + 2.2)) / 6.5 + ((z + 3.6) * (z + 3.6)) / 3.8));
  const backRightRidge = 0.58 * Math.exp(-(((x - 2.6) * (x - 2.6)) / 6.8 + ((z + 3.8) * (z + 3.8)) / 4.0));
  const frontRightSwell = 0.44 * Math.exp(-(((x - 2.8) * (x - 2.8)) / 4.2 + ((z - 2.1) * (z - 2.1)) / 3.2));
  const leftValley = -0.34 * Math.exp(-(((x + 2.3) * (x + 2.3)) / 2.8 + ((z - 1.5) * (z - 1.5)) / 2.6));
  const rightValley = -0.28 * Math.exp(-(((x - 2.4) * (x - 2.4)) / 3.0 + ((z + 1.2) * (z + 1.2)) / 2.6));
  const ripples =
    (0.11 * Math.sin(x * 0.72 + z * 0.42) + 0.075 * Math.cos(x * 0.45 - z * 0.85)) *
    Math.exp(-r2 / 44.0);

  return (
    trunkMound +
    leftHill +
    rightHill +
    backLeftRidge +
    backRightRidge +
    frontRightSwell +
    leftValley +
    rightValley +
    ripples
  );
}

const CENTER_RELIEF_BIAS = rawSnowRelief(0, 0) - 0.34;

export function getSnowTerrainOffset(x = 0, z = 0) {
  const r2 = x * x + z * z;
  return rawSnowRelief(x, z) - CENTER_RELIEF_BIAS * Math.exp(-r2 / 14.0);
}

export function getSnowMoundHeight(x = 0, z = 0) {
  return SNOW_CONFIG.groundY + getSnowTerrainOffset(x, z);
}

// Safe-zone NDC limits & pitch derived dynamically from config.js `treeView` (portrait-aware)
function getTreeViewLimits(aspect = 1.0) {
  const isPortrait = aspect < 0.88;
  const safeTop = isPortrait
    ? (treeView.safeTopPctPortrait ?? treeView.safeTopPct)
    : treeView.safeTopPct;
  const safeBottom = isPortrait
    ? (treeView.safeBottomPctPortrait ?? treeView.safeBottomPct)
    : treeView.safeBottomPct;
  const topNdc = 1.0 - 2.0 * safeTop;
  const bottomNdc = 1.0 - 2.0 * safeBottom;
  const centerNdc = (topNdc + bottomNdc) * 0.5;
  const maxAbsX = 1.0 - 2.0 * treeView.safeSidePct;
  const pitchSlope = Math.tan((treeView.cameraPitchDeg * Math.PI) / 180);
  return { topNdc, bottomNdc, centerNdc, maxAbsX, pitchSlope };
}

/**
 * Manages WebGLRenderer, radial night backdrop, FogExp2, lights, and dual camera poses:
 * - TREE pose: computed dynamically from islandGroup's actual 360-deg bounding envelope
 *   (+ star bloom halo) so the entire tree + halo + gifts + island stay strictly inside
 *   the 22%..82% vertical safe zone and 5%..95% horizontal safe zone at EVERY rotation angle.
 * - Legacy pose: exact original camera framing restored smoothly when leaving TREE
 *   (EXPLODE, PHOTO, SNOW stay 100% unchanged).
 */
export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.resizeCallbacks = [];

    this._nightCenter = precompensateACESColor(COLORS.bgNightCenter);
    this._nightMid = precompensateACESColor(COLORS.bgNightMid);
    this._nightEdge = precompensateACESColor(COLORS.bgNightEdge);
    this._snowCenter = precompensateACESColor(COLORS.bgSnowCenter);
    this._snowMid = precompensateACESColor(COLORS.bgSnowMid);
    this._snowEdge = precompensateACESColor(COLORS.bgSnowEdge);

    this._curCenter = this._nightCenter.clone();
    this._curMid = this._nightMid.clone();
    this._curEdge = this._nightEdge.clone();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = this._curEdge;
    this.scene.fog = new THREE.FogExp2(COLORS.bgNightEdge, COLORS.fogNightDensity);

    this.camera = new THREE.PerspectiveCamera(treeView.fov, this.width / Math.max(this.height, 1), 0.1, 220);
    this._probeCamera = new THREE.PerspectiveCamera(treeView.fov, this.width / Math.max(this.height, 1), 0.1, 220);
    this._legacyCamera = new THREE.PerspectiveCamera(44, this.width / Math.max(this.height, 1), 0.1, 220);
    this._snowCamera = new THREE.PerspectiveCamera(44, this.width / Math.max(this.height, 1), 0.1, 220);

    // Three poses: legacy (EXPLODE/PHOTO), eye-level (SNOW), and auto-framed (TREE) + interactive TREE zoom
    this._legacyPose = { pos: new THREE.Vector3(0, 1.89, 13.0), lookAt: new THREE.Vector3(0, 0.24, 0) };
    this._snowPose = { pos: new THREE.Vector3(0, -0.05, 13.4), lookAt: new THREE.Vector3(0, -0.32, 0) };
    this._treePose = { pos: new THREE.Vector3(0, 1.89, 13.0), lookAt: new THREE.Vector3(0, 0.24, 0) };
    this._zoomedTreePos = new THREE.Vector3();
    this._tempOffset = new THREE.Vector3();
    this._baseCamPos = new THREE.Vector3();
    this._baseLookAt = new THREE.Vector3();
    this._curCamPos = new THREE.Vector3();
    this._curLookAt = new THREE.Vector3();
    this._lastTreeWeight = 1.0;
    this._lastSnowCamWeight = 0.0;

    // Interactive zoom & vertical orbit pitch state strictly for UI 1 (TREE)
    // Starts at the lower heroic angle (initialPitchDeg / initialZoom) and glides smoothly to
    // (cameraPitchDeg / defaultZoom) after treeView.autoSwitchAfterTurns full rotations.
    this._wasPortrait = this.width / Math.max(this.height, 1) < 0.88;
    const startZoom = this._getConfiguredTreeZoom(true);
    const startPitch =
      typeof treeView.initialPitchDeg === 'number'
        ? treeView.initialPitchDeg
        : treeView.cameraPitchDeg;
    this._targetTreeZoom = this._clampTreeZoom(startZoom);
    this._currentTreeZoom = this._targetTreeZoom;
    this._rawPinchZoom = this._targetTreeZoom;
    this._targetTreePitchDeg = this._clampTreePitchDeg(startPitch);
    this._currentTreePitchDeg = this._targetTreePitchDeg;
    this._targetHoverPitchDeg = 0;
    this._currentHoverPitchDeg = 0;
    this._hasAutoSwitchedView = false;
    this._autoSwitchTween = null;

    // 360-deg rotation-invariant envelope rings extracted from islandGroup geometries
    this._treeEnvelopeRings = [];
    this._envelopeMidY = 0;

    this._computeLegacyFraming();
    this._treePose.pos.copy(this._legacyPose.pos);
    this._treePose.lookAt.copy(this._legacyPose.lookAt);
    this.applyCameraForState(1.0);

    this._setupSpaceBackdrop();
    this._setupLights();

    this._boundResize = this._onResize.bind(this);
    this._boundOrientation = () => {
      requestAnimationFrame(() => this._onResize());
    };
    window.addEventListener('resize', this._boundResize);
    window.addEventListener('orientationchange', this._boundOrientation);
  }

  /**
   * Computes the exact original camera framing used for EXPLODE, PHOTO, and SNOW
   * so those three scenes remain 100% unchanged.
   */
  _computeLegacyFraming() {
    const aspect = this.width / Math.max(this.height, 1);
    const vFovRad = (this.camera.fov * Math.PI) / 180;
    const tanHalfFov = Math.tan(vFovRad * 0.5);

    const starTopY = TREE_CONFIG.foliageTopY + 0.58;
    const snowBaseY = getSnowMoundHeight(0, 0);
    const totalTreeHeight = starTopY - snowBaseY;
    const foliageDiameter = TREE_CONFIG.baseRadius * 2.0;

    const dVert = (totalTreeHeight / 0.70) / (2.0 * tanHalfFov);
    const dHoriz = (foliageDiameter / 0.76) / (2.0 * tanHalfFov * Math.max(aspect, 0.35));

    const dist = Math.max(dVert, dHoriz);
    const distScale = dist / dVert;

    const portraitLift = aspect < 0.85 ? -0.25 : 0.0;
    const lookY = 0.24 + portraitLift;
    const camY = lookY + 1.65 * Math.min(distScale, 1.32);

    this._legacyPose.pos.set(0, camY, dist);
    this._legacyPose.lookAt.set(0, lookY, 0);

    // Eye-level SNOW camera: glides smoothly to near-horizon eye level in Stage 3 (1.2-2.5s)
    // On portrait phones, brings the camera closer and lowers lookY slightly so the upper sky holds
    // the particle poem while the girl & spinning tree fill the lower half with rich visual presence.
    const isPortrait = aspect < 0.88;
    const snowLookY = isPortrait ? -0.82 : -0.26;
    const snowCamY = snowLookY + 0.36;
    const snowDist = isPortrait ? Math.max(dVert * 1.28, dist * 0.72) : dist * 1.03;
    this._snowPose.pos.set(0, snowCamY, snowDist);
    this._snowPose.lookAt.set(0, snowLookY, 0);

    this._legacyCamera.aspect = aspect;
    this._legacyCamera.position.copy(this._legacyPose.pos);
    this._legacyCamera.lookAt(this._legacyPose.lookAt);
    this._legacyCamera.updateProjectionMatrix();
    this._legacyCamera.updateMatrixWorld(true);

    this._snowCamera.aspect = aspect;
    this._snowCamera.position.copy(this._snowPose.pos);
    this._snowCamera.lookAt(this._snowPose.lookAt);
    this._snowCamera.updateProjectionMatrix();
    this._snowCamera.updateMatrixWorld(true);
  }

  /**
   * Returns a camera configured at the exact legacy pose for EXPLODE layout metrics.
   */
  getLegacyCamera() {
    return this._legacyCamera;
  }

  /**
   * Returns the SNOW layout camera: on desktop (>= 0.88 aspect) preserves exact legacy metrics
   * bit-for-bit; on portrait phones (< 0.88 aspect) matches the closer portrait SNOW camera pose.
   */
  getSnowLayoutCamera() {
    const aspect = this.width / Math.max(this.height, 1);
    return aspect < 0.88 ? this._snowCamera : this._legacyCamera;
  }

  /**
   * Measures the actual 3D bounding envelope of islandGroup's visible children
   * (tree + star bloom halo + gifts + visible snow island) as a rotation-invariant
   * set of cylindrical rings (y, maxRadius) around the Y rotation axis.
   * Zero hardcoded tree/island dimensions.
   */
  setTreeFramingTargets(rootGroup, includedObjects) {
    rootGroup.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
    const toLocal = new THREE.Matrix4();
    const instMat = new THREE.Matrix4();
    const tempV = new THREE.Vector3();
    const box = new THREE.Box3();
    const corners = Array.from({ length: 8 }, () => new THREE.Vector3());

    // Collect raw (y, radialDist) samples from all visible meshes, instanced meshes, and point clouds
    const samples = [];
    let globalMinY = Infinity;
    let globalMaxY = -Infinity;
    let topHaloSpanY = 0;
    let topHaloRadius = 0;

    const pushSample = (y, r) => {
      if (!Number.isFinite(y) || !Number.isFinite(r)) return;
      samples.push(y, r);
      if (y < globalMinY) globalMinY = y;
      if (y > globalMaxY) globalMaxY = y;
    };

    const pushBoxCorners = (b, mat) => {
      const { min, max } = b;
      corners[0].set(min.x, min.y, min.z);
      corners[1].set(min.x, min.y, max.z);
      corners[2].set(min.x, max.y, min.z);
      corners[3].set(min.x, max.y, max.z);
      corners[4].set(max.x, min.y, min.z);
      corners[5].set(max.x, min.y, max.z);
      corners[6].set(max.x, max.y, min.z);
      corners[7].set(max.x, max.y, max.z);
      for (let i = 0; i < 8; i++) {
        corners[i].applyMatrix4(mat);
        pushSample(corners[i].y, Math.hypot(corners[i].x, corners[i].z));
      }
    };

    for (const target of includedObjects) {
      if (!target) continue;
      target.updateMatrixWorld(true);
      target.traverse((obj) => {
        if (!obj.visible) return;
        if (obj.userData && obj.userData.ignoreInFraming) return;
        const isRenderable = obj.isMesh || obj.isPoints;
        if (!isRenderable || !obj.geometry) return;

        toLocal.multiplyMatrices(invRoot, obj.matrixWorld);

        if (obj.isInstancedMesh) {
          obj.geometry.computeBoundingSphere();
          const sr = obj.geometry.boundingSphere ? obj.geometry.boundingSphere.radius : 0.1;
          for (let i = 0; i < obj.count; i++) {
            obj.getMatrixAt(i, instMat);
            instMat.premultiply(toLocal);
            tempV.setFromMatrixPosition(instMat);
            const r = Math.hypot(tempV.x, tempV.z) + sr;
            pushSample(tempV.y - sr, r);
            pushSample(tempV.y + sr, r);
          }
          return;
        }

        const posAttr = obj.geometry.getAttribute('position');
        if (!posAttr) return;

        // Detect topmost star/halo geometry (small radius near apex) to derive bloom halo margin automatically
        obj.geometry.computeBoundingBox();
        if (obj.geometry.boundingBox) {
          box.copy(obj.geometry.boundingBox);
          const localTop = tempV.set(0, box.max.y, 0).applyMatrix4(toLocal).y;
          const localBot = tempV.set(0, box.min.y, 0).applyMatrix4(toLocal).y;
          const spanY = Math.abs(localTop - localBot);
          if (localTop > globalMaxY - 0.5 && spanY < 1.5 && spanY > topHaloSpanY) {
            topHaloSpanY = spanY;
            topHaloRadius = Math.max(
              Math.abs(box.max.x),
              Math.abs(box.min.x),
              Math.abs(box.max.z),
              Math.abs(box.min.z)
            );
          }
        }

        // For transparent feathered snow-island perimeter, sample vertices up to the visible rim (~88% of mesh radius)
        // so transparent alpha=0 outer pixels don't unnecessarily shrink the tree on screen
        const isSnowIslandMesh = obj.isMesh && obj.material && obj.material.uniforms && obj.material.uniforms.uIslandRadius;
        const maxVisibleIslandR = isSnowIslandMesh ? obj.material.uniforms.uIslandRadius.value * 0.90 : Infinity;

        const stride = Math.max(1, Math.floor(posAttr.count / 450));
        for (let i = 0; i < posAttr.count; i += stride) {
          tempV.fromBufferAttribute(posAttr, i).applyMatrix4(toLocal);
          const r = Math.hypot(tempV.x, tempV.z);
          if (r > maxVisibleIslandR) continue;
          pushSample(tempV.y, r);
        }

        // Always include exact transformed box corners for compact solid meshes (gifts, topper star/halo),
        // skipping wide circular geometries (island dome, music-box rings) so square box corners don't inflate radius by sqrt(2)
        if (obj.isMesh && !isSnowIslandMesh && obj.geometry.boundingBox) {
          const bSizeX = obj.geometry.boundingBox.max.x - obj.geometry.boundingBox.min.x;
          const bSizeZ = obj.geometry.boundingBox.max.z - obj.geometry.boundingBox.min.z;
          if (Math.max(bSizeX, bSizeZ) < 1.8) {
            pushBoxCorners(obj.geometry.boundingBox, toLocal);
          }
        }
      });
    }

    if (!Number.isFinite(globalMinY) || !Number.isFinite(globalMaxY)) return;

    // Add bloom glow halo envelope above topper star + ±0.10 vertical allowance for the 6s gentle island float
    const floatBobPad = 0.10;
    const starGlowPad = Math.max(0.28, topHaloSpanY * 0.48) + floatBobPad;
    const starTopWithGlow = globalMaxY + starGlowPad;
    const starGlowR = Math.max(0.45, topHaloRadius + starGlowPad * 0.65);

    // Bucket samples into 18 rotation-invariant horizontal rings covering [globalMinY, starTopWithGlow]
    const bucketCount = 18;
    const span = Math.max(0.1, globalMaxY - globalMinY);
    const maxRPerBucket = new Float32Array(bucketCount);
    const minYPerBucket = new Float32Array(bucketCount).fill(Infinity);
    const maxYPerBucket = new Float32Array(bucketCount).fill(-Infinity);

    for (let i = 0; i < samples.length; i += 2) {
      const y = samples[i];
      const r = samples[i + 1];
      const b = Math.min(bucketCount - 1, Math.max(0, Math.floor(((y - globalMinY) / span) * bucketCount)));
      if (r > maxRPerBucket[b]) maxRPerBucket[b] = r;
      if (y < minYPerBucket[b]) minYPerBucket[b] = y;
      if (y > maxYPerBucket[b]) maxYPerBucket[b] = y;
    }

    const rings = [];
    for (let b = 0; b < bucketCount; b++) {
      if (maxRPerBucket[b] <= 0 && !Number.isFinite(minYPerBucket[b])) continue;
      rings.push({ y: minYPerBucket[b], r: maxRPerBucket[b] });
      rings.push({ y: maxYPerBucket[b], r: maxRPerBucket[b] });
    }
    // Bottom float-bob allowance ring (keeps deepest #8BB8D6 bottom dust strictly above the 82% lower safe line)
    rings.push({ y: globalMinY - floatBobPad, r: Math.max(0.5, maxRPerBucket[0]) });
    // Top bloom halo ring (ensures star glow stays cleanly below the 22% upper safe line)
    rings.push({ y: starTopWithGlow, r: starGlowR });
    rings.push({ y: globalMaxY, r: starGlowR });

    this._treeEnvelopeRings = rings;
    this._envelopeMidY = (globalMinY - floatBobPad + starTopWithGlow) * 0.5;

    this._computeTreeAutoFraming();
    this.applyCameraForState(this._lastTreeWeight);
  }

  _getConfiguredTreeZoom(isInitial = false) {
    const isPortrait = this.width / Math.max(this.height, 1) < 0.88;
    if (isPortrait) {
      if (isInitial) {
        return typeof treeView.mobileInitialZoom === 'number'
          ? treeView.mobileInitialZoom
          : treeView.defaultZoom;
      }
      return typeof treeView.mobileDefaultZoom === 'number'
        ? treeView.mobileDefaultZoom
        : treeView.defaultZoom;
    }
    if (isInitial) {
      return typeof treeView.initialZoom === 'number' ? treeView.initialZoom : treeView.defaultZoom;
    }
    return treeView.defaultZoom;
  }

  _clampTreeZoom(zoom) {
    return Math.max(treeView.minZoom, Math.min(treeView.maxZoom, zoom));
  }

  _clampTreePitchDeg(deg) {
    const minP = typeof treeView.minPitchDeg === 'number' ? treeView.minPitchDeg : -28;
    const maxP = typeof treeView.maxPitchDeg === 'number' ? treeView.maxPitchDeg : 58;
    return Math.max(minP, Math.min(maxP, deg));
  }

  /**
   * Scales target zoom smoothly for UI 1 (TREE) from wheel scroll, pinch-to-zoom, or +/- keys.
   * When `allowElasticOvershoot` is true (mobile 2-finger pinch expand), allows subtle elastic
   * stretching past `maxZoom` and reports when the user expands beyond `pinchOvershootRatio`
   * to burst/unwrap the tree into EXPLODE (UI 2).
   */
  multiplyTreeZoom(factor, { allowElasticOvershoot = false } = {}) {
    if (!Number.isFinite(factor) || factor <= 0) {
      return { reachedExplodeThreshold: false, rawZoom: this._targetTreeZoom };
    }
    if (Math.abs(factor - 1.0) > 1e-4) {
      this._autoSwitchTween = null;
    }

    if (!allowElasticOvershoot) {
      this._targetTreeZoom = this._clampTreeZoom(this._targetTreeZoom * factor);
      this._rawPinchZoom = this._targetTreeZoom;
      return { reachedExplodeThreshold: false, rawZoom: this._rawPinchZoom };
    }

    const baseRaw = Number.isFinite(this._rawPinchZoom) ? this._rawPinchZoom : this._targetTreeZoom;
    const maxZ = treeView.maxZoom;
    const minZ = treeView.minZoom;
    const overshootRatio = Math.max(1.04, Number(MOBILE_GESTURE_CONFIG.pinchOvershootRatio) || 1.18);
    const explodeZoom = maxZ * overshootRatio;
    const nextRaw = Math.max(minZ, Math.min(explodeZoom * 1.05, baseRaw * factor));
    this._rawPinchZoom = nextRaw;

    if (nextRaw <= maxZ) {
      this._targetTreeZoom = this._clampTreeZoom(nextRaw);
      return { reachedExplodeThreshold: false, rawZoom: nextRaw };
    }

    // Gentle elastic visual stretch while expanding between maxZoom and explodeZoom
    const elasticMaxRatio = Math.max(
      1.02,
      Number(MOBILE_GESTURE_CONFIG.pinchVisualElasticMaxRatio) || 1.13
    );
    const progressPastMax = Math.min(1.0, (nextRaw - maxZ) / Math.max(1e-4, explodeZoom - maxZ));
    this._targetTreeZoom = maxZ * (1.0 + (elasticMaxRatio - 1.0) * progressPastMax);

    return {
      reachedExplodeThreshold: nextRaw >= explodeZoom,
      rawZoom: nextRaw,
    };
  }

  /**
   * Releases any un-triggered mobile pinch elastic stretch smoothly back to `maxZoom`.
   */
  releaseTreeZoomOvershoot() {
    this._targetTreeZoom = this._clampTreeZoom(this._targetTreeZoom);
    this._rawPinchZoom = this._targetTreeZoom;
  }

  /**
   * Adjusts vertical viewing elevation angle (degrees) when dragging vertically or pressing Up/Down in TREE.
   * Requires deliberate vertical movement (> 0.8 deg) to interrupt an active auto-switch camera glide
   * so tiny accidental hand jitter never cancels the smooth transition.
   */
  addTreePitchDeg(deltaDeg) {
    if (!Number.isFinite(deltaDeg)) return;
    if (this._autoSwitchTween) {
      if (Math.abs(deltaDeg) < 0.8) return;
      this._autoSwitchTween = null;
    }
    this._targetTreePitchDeg = this._clampTreePitchDeg(this._targetTreePitchDeg + deltaDeg);
  }

  /**
   * Smoothly glides the TREE camera from its current (pitch, zoom) back to the standard elevated
   * framing (cameraPitchDeg, defaultZoom) via easeInOutCubic after completing autoSwitchAfterTurns rotations.
   */
  triggerPostSpinViewSwitch() {
    this._hasAutoSwitchedView = true;
    const duration = Math.max(0.25, treeView.autoSwitchDuration ?? 2.8);
    const targetDefaultZoom = this._clampTreeZoom(this._getConfiguredTreeZoom(false));
    this._autoSwitchTween = {
      fromPitch: this._currentTreePitchDeg,
      toPitch: this._clampTreePitchDeg(treeView.cameraPitchDeg),
      fromZoom: this._currentTreeZoom,
      toZoom: targetDefaultZoom,
      elapsed: 0,
      duration,
    };
  }

  /**
   * Sets subtle vertical mouse-hover parallax elevation offset (degrees) in TREE.
   */
  setTreeHoverPitchDeg(offsetDeg) {
    if (!Number.isFinite(offsetDeg)) return;
    const limit = Math.abs(treeView.hoverPitchDeg || 0);
    this._targetHoverPitchDeg = Math.max(-limit, Math.min(limit, offsetDeg));
  }

  /**
   * Resets TREE camera fully back to opening state on replay (↺): restores initial zoom/pitch & clears tweens.
   */
  resetForReplay() {
    this._hasAutoSwitchedView = false;
    this._autoSwitchTween = null;
    const initZoom = this._getConfiguredTreeZoom(true);
    const initPitch =
      typeof treeView.initialPitchDeg === 'number'
        ? treeView.initialPitchDeg
        : treeView.cameraPitchDeg;
    this._targetTreeZoom = this._clampTreeZoom(initZoom);
    this._currentTreeZoom = this._targetTreeZoom;
    this._rawPinchZoom = this._targetTreeZoom;
    this._targetTreePitchDeg = this._clampTreePitchDeg(initPitch);
    this._currentTreePitchDeg = this._targetTreePitchDeg;
    this._targetHoverPitchDeg = 0;
    this._currentHoverPitchDeg = 0;
  }

  /**
   * Resets UI 1 (TREE) zoom & vertical pitch smoothly back to the active phase's default values.
   */
  resetTreeZoom() {
    this._autoSwitchTween = null;
    const useStandard = this._hasAutoSwitchedView;
    const targetZoom = this._getConfiguredTreeZoom(!useStandard);
    const targetPitch = useStandard
      ? treeView.cameraPitchDeg
      : typeof treeView.initialPitchDeg === 'number'
        ? treeView.initialPitchDeg
        : treeView.cameraPitchDeg;
    this._targetTreeZoom = this._clampTreeZoom(targetZoom);
    this._rawPinchZoom = this._targetTreeZoom;
    this._targetTreePitchDeg = this._clampTreePitchDeg(targetPitch);
    this._targetHoverPitchDeg = 0;
  }

  getTreeZoom() {
    return this._currentTreeZoom;
  }

  /**
   * Returns the current live TREE camera elevation angle in radians (used to align topper star cleanly).
   */
  getTreePitchRad() {
    const deg = this._clampTreePitchDeg(this._currentTreePitchDeg + this._currentHoverPitchDeg);
    return (deg * Math.PI) / 180;
  }

  /**
   * Projects all rotation-invariant cylindrical rings onto NDC space for a candidate (dist, lookY)
   * using 8 azimuth samples around each circle so the result holds strictly across all 360 degrees.
   */
  _projectEnvelopeBounds(dist, lookY, aspect, pitchSlope) {
    const cam = this._probeCamera;
    cam.fov = treeView.fov;
    cam.aspect = aspect;
    cam.position.set(0, lookY + dist * pitchSlope, dist);
    cam.lookAt(0, lookY, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);

    let minNdcY = Infinity;
    let maxNdcY = -Infinity;
    let maxAbsNdcX = 0;
    let clippedNear = false;

    const p = new THREE.Vector3();
    const rings = this._treeEnvelopeRings;
    const dirs = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [0.70710678, 0.70710678],
      [-0.70710678, 0.70710678],
      [0.70710678, -0.70710678],
      [-0.70710678, -0.70710678],
    ];

    for (let i = 0; i < rings.length; i++) {
      const { y, r } = rings[i];
      for (let k = 0; k < dirs.length; k++) {
        p.set(dirs[k][0] * r, y, dirs[k][1] * r).project(cam);
        if (p.z >= 1.0 || p.z <= -1.0) {
          clippedNear = true;
        }
        if (p.y < minNdcY) minNdcY = p.y;
        if (p.y > maxNdcY) maxNdcY = p.y;
        const ax = Math.abs(p.x);
        if (ax > maxAbsNdcX) maxAbsNdcX = ax;
      }
    }

    return { minNdcY, maxNdcY, maxAbsNdcX, clippedNear };
  }

  /**
   * Solves optimal camera distance & lookAt Y for TREE using dynamic bounds from config.js `treeView`.
   */
  _computeTreeAutoFraming() {
    if (this._treeEnvelopeRings.length === 0) {
      this._treePose.pos.copy(this._legacyPose.pos);
      this._treePose.lookAt.copy(this._legacyPose.lookAt);
      return;
    }

    const aspect = this.width / Math.max(this.height, 1);
    const { topNdc, bottomNdc, centerNdc, maxAbsX, pitchSlope } = getTreeViewLimits(aspect);

    const solveCenteredLookY = (dist) => {
      let lo = this._envelopeMidY - 4.0;
      let hi = this._envelopeMidY + 4.0;
      let bestLookY = this._envelopeMidY;
      let bestBounds = null;

      for (let iter = 0; iter < 12; iter++) {
        const mid = (lo + hi) * 0.5;
        const bounds = this._projectEnvelopeBounds(dist, mid, aspect, pitchSlope);
        const centerNdcY = (bounds.minNdcY + bounds.maxNdcY) * 0.5;
        bestLookY = mid;
        bestBounds = bounds;
        if (centerNdcY > centerNdc) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      return { lookY: bestLookY, bounds: bestBounds };
    };

    let dLo = 6.0;
    let dHi = 64.0;
    let chosenDist = dHi;
    let chosenLookY = this._envelopeMidY;

    for (let iter = 0; iter < 18; iter++) {
      const mid = (dLo + dHi) * 0.5;
      const { lookY, bounds } = solveCenteredLookY(mid);
      const fits =
        !bounds.clippedNear &&
        bounds.maxNdcY <= topNdc &&
        bounds.minNdcY >= bottomNdc &&
        bounds.maxAbsNdcX <= maxAbsX;

      if (fits) {
        chosenDist = mid;
        chosenLookY = lookY;
        dHi = mid;
      } else {
        dLo = mid;
      }
    }

    this._treePose.pos.set(0, chosenLookY + chosenDist * pitchSlope, chosenDist);
    this._treePose.lookAt.set(0, chosenLookY, 0);
  }

  /**
   * Blends smoothly across TREE auto-framed/orbited pose (treeWeight), EXPLODE/PHOTO legacy pose,
   * and eye-level SNOW pose (snowCamWeight eased over 1.2-2.5s of EXPLODE -> SNOW).
   */
  applyCameraForState(treeWeight, dt = 0, reducedMotion = false, snowCamWeight = 0) {
    const w = Math.max(0, Math.min(1, treeWeight));
    const sw = Math.max(0, Math.min(1, snowCamWeight));
    this._lastTreeWeight = w;
    this._lastSnowCamWeight = sw;

    // Frame-rate independent smooth damping for interactive TREE zoom & vertical elevation orbit
    const hoverTarget = reducedMotion ? 0 : this._targetHoverPitchDeg;
    if (dt > 0) {
      const pitchSpeed = treeView.pitchSmoothness || 6.5;
      const smoothPitch = 1.0 - Math.exp(-pitchSpeed * dt);

      if (this._autoSwitchTween && w > 0.01) {
        // Silky easeInOutCubic cinematic glide after completing 5 rotations
        const tw = this._autoSwitchTween;
        tw.elapsed = Math.min(tw.duration, tw.elapsed + dt);
        const t = tw.elapsed / tw.duration;
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

        this._currentTreePitchDeg = tw.fromPitch + (tw.toPitch - tw.fromPitch) * e;
        this._targetTreePitchDeg = this._currentTreePitchDeg;
        this._currentTreeZoom = tw.fromZoom + (tw.toZoom - tw.fromZoom) * e;
        this._targetTreeZoom = this._currentTreeZoom;

        if (tw.elapsed >= tw.duration) {
          this._targetTreePitchDeg = tw.toPitch;
          this._currentTreePitchDeg = tw.toPitch;
          this._targetTreeZoom = tw.toZoom;
          this._currentTreeZoom = tw.toZoom;
          this._autoSwitchTween = null;
        }
      } else {
        const smoothZoom = 1.0 - Math.exp(-treeView.zoomSmoothness * dt);
        this._currentTreeZoom += (this._targetTreeZoom - this._currentTreeZoom) * smoothZoom;
        this._currentTreePitchDeg +=
          (this._targetTreePitchDeg - this._currentTreePitchDeg) * smoothPitch;
      }

      this._currentHoverPitchDeg += (hoverTarget - this._currentHoverPitchDeg) * smoothPitch;
    } else {
      this._currentTreeZoom = this._targetTreeZoom;
      this._currentTreePitchDeg = this._targetTreePitchDeg;
      this._currentHoverPitchDeg = hoverTarget;
    }

    // Orbit smoothly along a spherical vertical arc around _treePose.lookAt (zero gimbal lock!)
    // At default pitch (cameraPitchDeg) & zoom (1.0), reproduces _treePose.pos identically.
    const baseDist = this._tempOffset.subVectors(this._treePose.pos, this._treePose.lookAt).length();
    const orbitDist = baseDist / Math.max(0.25, this._currentTreeZoom);
    const effectivePitchDeg = this._clampTreePitchDeg(
      this._currentTreePitchDeg + this._currentHoverPitchDeg
    );
    const pitchRad = (effectivePitchDeg * Math.PI) / 180;

    this._zoomedTreePos.set(
      this._treePose.lookAt.x,
      this._treePose.lookAt.y + orbitDist * Math.sin(pitchRad),
      this._treePose.lookAt.z + orbitDist * Math.cos(pitchRad)
    );

    this._baseCamPos.lerpVectors(this._legacyPose.pos, this._snowPose.pos, sw);
    this._baseLookAt.lerpVectors(this._legacyPose.lookAt, this._snowPose.lookAt, sw);

    this._curCamPos.lerpVectors(this._baseCamPos, this._zoomedTreePos, w);
    this._curLookAt.lerpVectors(this._baseLookAt, this._treePose.lookAt, w);

    // Blend FOV smoothly from legacy 44 deg to configured treeView.fov in TREE
    this.camera.fov = 44 + (treeView.fov - 44) * w;
    this.camera.aspect = this.width / Math.max(this.height, 1);
    this.camera.position.copy(this._curCamPos);
    this.camera.lookAt(this._curLookAt);
    this.camera.updateProjectionMatrix();
  }

  _setupSpaceBackdrop() {
    this.spaceMaterial = new THREE.ShaderMaterial({
      vertexShader: SPACE_VERTEX_SHADER,
      fragmentShader: SPACE_FRAGMENT_SHADER,
      uniforms: {
        uCenterColor: { value: this._curCenter },
        uMidColor: { value: this._curMid },
        uEdgeColor: { value: this._curEdge },
        uAspect: { value: this.width / Math.max(this.height, 1) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.spaceMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.spaceMaterial);
    this.spaceMesh.frustumCulled = false;
    this.spaceMesh.renderOrder = -1000;
    this.spaceMesh.userData.hideInBloom = true;
    this.scene.add(this.spaceMesh);
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0x88c8d8, 0x1a303a, 0.72);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 1.55);
    this.keyLight.position.set(-5.5, 9.5, 9.0);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x52d4c2, 0.78);
    this.rimLight.position.set(7.0, 5.0, -7.5);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.DirectionalLight(0xc4dcff, 0.55);
    this.fillLight.position.set(4.5, -2.5, 7.5);
    this.scene.add(this.fillLight);

    this.coreWarmLight = new THREE.PointLight(0xffcf88, 1.35, 9.5, 1.8);
    this.coreWarmLight.position.set(0, -1.2, 0.6);
    this.scene.add(this.coreWarmLight);
  }

  updateAtmosphere(snowBlend, treeOffsetX = 0) {
    this._curCenter.copy(this._nightCenter).lerp(this._snowCenter, snowBlend);
    this._curMid.copy(this._nightMid).lerp(this._snowMid, snowBlend);
    this._curEdge.copy(this._nightEdge).lerp(this._snowEdge, snowBlend);

    this.scene.background = this._curEdge;
    this.scene.fog.color.copy(this._curEdge);
    this.scene.fog.density =
      COLORS.fogNightDensity +
      (COLORS.fogSnowDensity - COLORS.fogNightDensity) * snowBlend;

    this.coreWarmLight.position.x = treeOffsetX;
  }

  onResize(callback) {
    this.resizeCallbacks.push(callback);
  }

  _onResize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const nowPortrait = this.width / Math.max(this.height, 1) < 0.88;
    if (nowPortrait !== this._wasPortrait) {
      this._wasPortrait = nowPortrait;
      const nextDefault = this._clampTreeZoom(
        this._getConfiguredTreeZoom(!this._hasAutoSwitchedView)
      );
      this._targetTreeZoom = nextDefault;
      this._rawPinchZoom = nextDefault;
    }

    this._computeLegacyFraming();
    this._computeTreeAutoFraming();
    this.applyCameraForState(this._lastTreeWeight, 0, false, this._lastSnowCamWeight);

    this.spaceMaterial.uniforms.uAspect.value = this.width / Math.max(this.height, 1);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.width, this.height, false);

    for (const cb of this.resizeCallbacks) {
      cb(this.width, this.height);
    }
  }

  dispose() {
    window.removeEventListener('resize', this._boundResize);
    window.removeEventListener('orientationchange', this._boundOrientation);
    this.spaceMaterial.dispose();
    this.spaceMesh.geometry.dispose();
    if (this.bgGlowTexture) this.bgGlowTexture.dispose();
    if (this.bgGlowMaterial) this.bgGlowMaterial.dispose();
    this.renderer.dispose();
  }
}
