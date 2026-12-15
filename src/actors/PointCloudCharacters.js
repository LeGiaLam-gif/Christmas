import * as THREE from 'three';
import { COLORS, SILHOUETTE_CONFIG, SNOW_CONFIG } from '../config.js';

const GIRL_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aStartPos;
  attribute vec3 aTargetPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aRandom;
  attribute float aSwayWeight;

  uniform float uConverge;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uReducedMotion;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float localT = clamp((uConverge * 1.28) - aRandom * 0.28, 0.0, 1.0);
    float eased = localT * localT * (3.0 - 2.0 * localT);

    vec3 pos = mix(aStartPos, aTargetPos, eased);

    // Gentle swirl as cream-gold stardust gathers into her winter silhouette
    float swirl = (1.0 - eased) * 1.45 * (0.35 + aRandom);
    float c = cos(swirl);
    float s = sin(swirl);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    // Delicate winter breeze animating her trailing hair & flowing dress hem (zero sway under reduced-motion)
    float motionScale = 1.0 - uReducedMotion;
    float breezeWave = sin(uTime * 1.45 - pos.y * 1.55 + aRandom * 2.4);
    float secondary = cos(uTime * 0.95 + pos.y * 2.1 + aRandom * 3.1);
    float swayAmp = aSwayWeight * eased * motionScale;
    pos.x -= (0.045 + 0.085 * breezeWave) * swayAmp;
    pos.y += secondary * 0.022 * swayAmp;
    pos.z += secondary * 0.045 * swayAmp;

    // Subtle organic sparkle breathing
    float floatDrift = (0.008 + (1.0 - eased) * 0.12) * motionScale;
    pos.x += sin(uTime * 1.1 + aRandom * 9.0) * floatDrift;
    pos.y += cos(uTime * 0.95 + aRandom * 7.5) * floatDrift;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.84 + 0.20 * sin(uTime * 2.1 + aRandom * 24.0);
    vColor = aColor * twinkle;
    vAlpha = uOpacity * (0.25 + 0.75 * eased);

    gl_PointSize = clamp(aSize * uPixelRatio * (13.0 / max(-mvPosition.z, 2.0)), 1.2, 3.0);
  }
`;

const GIRL_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float glow = smoothstep(0.5, 0.12, dist);
    gl_FragColor = vec4(vColor, glow * vAlpha * 0.88);
  }
`;

function sampleLimb(out, x0, y0, z0, x1, y1, z1, r0, r1) {
  const t = Math.random();
  const r = (r0 + (r1 - r0) * t) * (0.76 + Math.random() * 0.26);
  const angle = Math.random() * Math.PI * 2;
  out.set(
    x0 + (x1 - x0) * t + Math.cos(angle) * r,
    y0 + (y1 - y0) * t,
    z0 + (z1 - z0) * t + Math.sin(angle) * r
  );
  return t;
}

function sampleEllipsoid(out, cx, cy, cz, rx, ry, rz) {
  const u = Math.random() * Math.PI * 2;
  const v = Math.acos(2 * Math.random() - 1);
  const shell = 0.78 + Math.random() * 0.24;
  const sinV = Math.sin(v);
  out.set(
    cx + rx * shell * sinV * Math.cos(u),
    cy + ry * shell * Math.cos(v),
    cz + rz * shell * sinV * Math.sin(u)
  );
}

/**
 * Luminous cream-gold particle girl standing on the left of the SNOW landscape,
 * facing right toward the Christmas tree with gently wind-swaying hair & flowing dress.
 * - Samples opaque pixels automatically from `/public/silhouette.png` (transparent PNG) when present.
 * - Uses a graceful procedural cream-gold fallback silhouette when `/public/silhouette.png` is missing.
 */
export class PointCloudCharacters {
  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.usingImageSilhouette = false;

    this._baseGroundY = SNOW_CONFIG.groundY + 0.08;
    this.group.position.set(-3.65, this._baseGroundY, 0.85);

    this._buildProceduralFallback();
    this._tryLoadSilhouetteImage();
  }

  /**
   * Keeps the girl harmoniously positioned on the left side on both landscape and portrait
   * viewports so neither the top-left story text nor the right-shifted tree overlaps her.
   */
  updateLayout(camera) {
    const isPortrait = camera.aspect < 0.9;
    if (isPortrait) {
      this.group.position.set(-1.75, this._baseGroundY + 0.04, 0.55);
      this.group.scale.setScalar(0.76);
    } else {
      const dist = Math.abs(camera.position.z);
      const vFovRad = (camera.fov * Math.PI) / 180;
      const visibleWidth = 2 * dist * Math.tan(vFovRad * 0.5) * camera.aspect;
      // Stand cleanly around ~27% viewport width from left (below top-left text, left of tree at 72%)
      const x = -Math.min(4.2, Math.max(2.6, visibleWidth * 0.23));
      this.group.position.set(x, this._baseGroundY + 0.04, 0.75);
      this.group.scale.setScalar(0.95);
    }
  }

  _generateProceduralGirl(count) {
    const targets = new Float32Array(count * 3);
    const swayWeights = new Float32Array(count);
    const p = new THREE.Vector3();

    // Feet grounded at local y = 0.0, head around y = 3.25; three-quarter profile facing RIGHT (+X) toward tree
    for (let i = 0; i < count; i++) {
      const part = Math.random();
      let sway = 0.04;

      if (part < 0.12) {
        // Head turned right & tilted slightly upward gazing at the Christmas tree
        sampleEllipsoid(p, 0.08, 3.12, 0.02, 0.22, 0.26, 0.22);
        sway = 0.05;
      } else if (part < 0.28) {
        // Long flowing hair cascading down behind her shoulders to the left (sways gracefully in breeze)
        const t = sampleLimb(p, -0.02, 3.18, -0.04, -0.58, 2.02, -0.14, 0.22, 0.28);
        p.x -= t * t * 0.22;
        sway = 0.35 + t * 0.75;
      } else if (part < 0.34) {
        // Soft scarf around neck with trailing end drifting left
        if (Math.random() < 0.55) {
          sampleEllipsoid(p, 0.04, 2.82, 0.02, 0.22, 0.09, 0.20);
          sway = 0.08;
        } else {
          const t = sampleLimb(p, -0.10, 2.78, 0.04, -0.68, 2.38, -0.05, 0.075, 0.05);
          sway = 0.45 + t * 0.75;
        }
      } else if (part < 0.52) {
        // Slender upper bodice & fitted winter coat waist (angled subtly toward +X)
        const t = sampleLimb(p, 0.02, 2.74, 0.0, 0.04, 1.92, 0.0, 0.25, 0.19);
        sway = 0.04 + t * 0.06;
      } else if (part < 0.84) {
        // Flowing A-line winter dress/skirt sweeping down to the snow (hem ripples gently in wind)
        const t = sampleLimb(p, 0.02, 1.94, 0.0, -0.06, 0.36, 0.0, 0.20, 0.64);
        // Gentle leftward wind flare along lower dress edge
        p.x -= Math.pow(t, 1.8) * 0.18;
        sway = Math.pow(t, 1.55) * 0.92;
      } else if (part < 0.92) {
        // Right arm gently extended forward/upward admiring the tree & falling snow
        const t = sampleLimb(p, 0.18, 2.58, 0.08, 0.68, 2.30, 0.18, 0.075, 0.05);
        sway = 0.08 + t * 0.15;
      } else {
        // Boots / lower legs standing grounded cleanly on y = 0
        const front = Math.random() < 0.52;
        sampleLimb(
          p,
          front ? 0.10 : -0.10,
          0.46,
          front ? 0.05 : -0.04,
          front ? 0.14 : -0.12,
          0.0,
          front ? 0.06 : -0.05,
          0.095,
          0.075
        );
        sway = 0.0;
      }

      const i3 = i * 3;
      targets[i3] = p.x;
      targets[i3 + 1] = p.y;
      targets[i3 + 2] = p.z;
      swayWeights[i] = sway;
    }

    return { targets, swayWeights };
  }

  _buildPointCloud(targetPositions, swayWeights) {
    const count = swayWeights.length;
    const startPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const randoms = new Float32Array(count);

    // Warm cream-gold particle palette (#fff5db, #f4d284, #dba952)
    const cCream = new THREE.Color(COLORS.girlCream);
    const cGold = new THREE.Color(COLORS.girlGold);
    const cAmber = new THREE.Color(COLORS.girlWarmAmber);
    const tempColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;

      const r = 2.4 + Math.random() * 3.8;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      startPositions[i3] = r * Math.sin(phi) * Math.cos(theta);
      startPositions[i3 + 1] = 1.6 + r * Math.cos(phi) * 0.72;
      startPositions[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const pick = Math.random();
      if (pick < 0.48) {
        tempColor.copy(cCream).lerp(cGold, Math.random() * 0.4);
      } else if (pick < 0.84) {
        tempColor.copy(cGold).lerp(cCream, Math.random() * 0.35);
      } else {
        tempColor.copy(cAmber).lerp(cGold, Math.random() * 0.45);
      }

      colors[i3] = tempColor.r;
      colors[i3 + 1] = tempColor.g;
      colors[i3 + 2] = tempColor.b;

      sizes[i] = 1.45 + Math.random() * 1.15;
      randoms[i] = Math.random();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(targetPositions.slice(), 3));
    geometry.setAttribute('aStartPos', new THREE.BufferAttribute(startPositions, 3));
    geometry.setAttribute('aTargetPos', new THREE.BufferAttribute(targetPositions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));
    geometry.setAttribute('aSwayWeight', new THREE.BufferAttribute(swayWeights, 1));

    if (!this.material) {
      this.material = new THREE.ShaderMaterial({
        vertexShader: GIRL_VERTEX_SHADER,
        fragmentShader: GIRL_FRAGMENT_SHADER,
        uniforms: {
          uConverge: { value: 0 },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
          uReducedMotion: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
    }

    if (this.points) {
      this.points.geometry.dispose();
      this.points.geometry = geometry;
    } else {
      this.points = new THREE.Points(geometry, this.material);
      this.points.frustumCulled = false;
      this.points.renderOrder = 3;
      this.points.userData.hideInBloom = true;
      this.group.add(this.points);
    }
  }

  _buildProceduralFallback() {
    const { targets, swayWeights } = this._generateProceduralGirl(SILHOUETTE_CONFIG.particleCount);
    this._buildPointCloud(targets, swayWeights);
  }

  async _tryLoadSilhouetteImage() {
    const url = SILHOUETTE_CONFIG.imageUrl;
    if (!url) return;

    // Check optional-assets manifest first to avoid 404 console noise when file isn't provided yet
    let exists = false;
    try {
      const manifestRes = await fetch('/__optional-assets', { cache: 'no-store' });
      if (manifestRes.ok) {
        const data = await manifestRes.json();
        exists = Boolean(data && data.silhouette);
      } else {
        const headRes = await fetch(url, { method: 'HEAD' });
        exists = headRes.ok;
      }
    } catch {
      exists = false;
    }

    if (!exists) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const sampled = this._sampleImagePixels(img, SILHOUETTE_CONFIG.particleCount);
      if (sampled) {
        this.usingImageSilhouette = true;
        this._buildPointCloud(sampled.targets, sampled.swayWeights);
      }
    };
    img.src = url;
  }

  _sampleImagePixels(img, count) {
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);

    const data = ctx.getImageData(0, 0, w, h).data;
    const opaqueCoords = [];
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const alpha = data[(y * w + x) * 4 + 3];
        if (alpha > 36) {
          opaqueCoords.push(x, y);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const totalOpaque = opaqueCoords.length / 2;
    if (totalOpaque < 50) return null;

    const spanY = Math.max(1, maxY - minY);
    const centerX = (minX + maxX) * 0.5;
    const targetHeight = 3.4;
    const unitPerPx = targetHeight / spanY;

    const targets = new Float32Array(count * 3);
    const swayWeights = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const pick = Math.floor(Math.random() * totalOpaque) * 2;
      const px = opaqueCoords[pick] + (Math.random() - 0.5);
      const py = opaqueCoords[pick + 1] + (Math.random() - 0.5);

      const x = (px - centerX) * unitPerPx;
      // Map bottom of silhouette (maxY) directly onto y = 0 (grounded on snow)
      const y = (maxY - py) * unitPerPx;
      const z = (Math.random() - 0.5) * 0.24;

      const i3 = i * 3;
      targets[i3] = x;
      targets[i3 + 1] = y;
      targets[i3 + 2] = z;

      // Apply wind sway primarily to trailing left-side hair (upper left) and flowing lower dress hem
      const normY = y / targetHeight;
      const isTrailingHair = normY > 0.62 && x < -0.05;
      const isDressHem = normY > 0.08 && normY < 0.52;
      swayWeights[i] = isTrailingHair ? 0.85 : isDressHem ? (1.0 - normY * 1.4) * 0.78 : 0.06;
    }

    return { targets, swayWeights };
  }

  onResize(camera) {
    if (this.material) {
      this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
    }
    if (camera) {
      this.updateLayout(camera);
    }
  }

  update(elapsedTime, girlConverge, girlOpacity, reducedMotion = false) {
    this.group.visible = girlOpacity > 0.008;
    if (!this.group.visible) return;

    this.material.uniforms.uConverge.value = reducedMotion ? 1.0 : Math.min(1, Math.max(0, girlConverge));
    this.material.uniforms.uOpacity.value = girlOpacity;
    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;

    // Gentle living gaze turn slightly toward the Christmas tree on the right
    this.group.rotation.y = reducedMotion ? 0.14 : 0.14 + Math.sin(elapsedTime * 0.28) * 0.05;
  }
}
