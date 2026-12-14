import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { COLORS, SILHOUETTE_CONFIG } from '../config.js';

const SILHOUETTE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aStartPos;
  attribute vec3 aTargetPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aRandom;

  uniform float uConverge;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float localT = clamp((uConverge * 1.3) - aRandom * 0.3, 0.0, 1.0);
    float eased = localT * localT * (3.0 - 2.0 * localT);

    vec3 pos = mix(aStartPos, aTargetPos, eased);

    float swirl = (1.0 - eased) * 1.8 * (0.4 + aRandom);
    float c = cos(swirl);
    float s = sin(swirl);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    float drift = 0.015 + (1.0 - eased) * 0.14;
    pos.x += sin(uTime * 1.2 + aRandom * 10.0) * drift;
    pos.y += cos(uTime * 1.0 + aRandom * 8.0) * drift;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.82 + 0.2 * sin(uTime * 2.4 + aRandom * 22.0);
    vColor = aColor * twinkle;
    vAlpha = uOpacity * (0.28 + 0.72 * eased);

    gl_PointSize = aSize * uPixelRatio * (195.0 / max(-mvPosition.z, 1.0));
  }
`;

const SILHOUETTE_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float glow = smoothstep(0.5, 0.04, dist);
    // Ethereal pink-purple glow without washing to flat white
    gl_FragColor = vec4(vColor * 1.08, glow * vAlpha * 0.72);
  }
`;

function sampleLimb(out, x0, y0, z0, x1, y1, z1, r0, r1) {
  const t = Math.random();
  const r = (r0 + (r1 - r0) * t) * (0.8 + Math.random() * 0.24);
  const angle = Math.random() * Math.PI * 2;
  out.set(
    x0 + (x1 - x0) * t + Math.cos(angle) * r,
    y0 + (y1 - y0) * t,
    z0 + (z1 - z0) * t + Math.sin(angle) * r
  );
}

function sampleEllipsoid(out, cx, cy, cz, rx, ry, rz) {
  const u = Math.random() * Math.PI * 2;
  const v = Math.acos(2 * Math.random() - 1);
  const shell = 0.82 + Math.random() * 0.2;
  const sinV = Math.sin(v);
  out.set(
    cx + rx * shell * sinV * Math.cos(u),
    cy + ry * shell * Math.cos(v),
    cz + rz * shell * sinV * Math.sin(u)
  );
}

/**
 * Dreamy pink-purple point-cloud human silhouette standing softly in the background
 * of the SNOW scene (with optional GLB MeshSurfaceSampler support).
 */
export class PointCloudCharacters {
  constructor() {
    this.group = new THREE.Group();
    const pos = SILHOUETTE_CONFIG.position;
    this.group.position.set(pos.x, pos.y, pos.z);
    this.group.visible = false;

    this._buildProceduralSilhouette();

    if (SILHOUETTE_CONFIG.glbUrl) {
      this.loadGLB(SILHOUETTE_CONFIG.glbUrl);
    }
  }

  _generateSilhouetteTargets(count) {
    const targets = new Float32Array(count * 3);
    const p = new THREE.Vector3();

    // Single graceful winter human silhouette gazing softly toward the falling snow
    for (let i = 0; i < count; i++) {
      const part = Math.random();

      if (part < 0.14) {
        // Head tilted gently upward watching snow
        sampleEllipsoid(p, 0.04, 1.95, 0.02, 0.27, 0.31, 0.28);
      } else if (part < 0.23) {
        // Soft flowing hair cascading behind shoulders
        sampleLimb(p, -0.06, 2.02, -0.06, -0.26, 1.25, -0.14, 0.27, 0.18);
      } else if (part < 0.29) {
        // Cozy winter scarf around neck & trailing softly in wind
        if (Math.random() < 0.7) {
          sampleEllipsoid(p, 0.02, 1.6, 0.02, 0.27, 0.12, 0.26);
        } else {
          sampleLimb(p, -0.12, 1.56, 0.08, -0.58, 1.18, 0.12, 0.09, 0.06);
        }
      } else if (part < 0.62) {
        // Long flowing winter overcoat silhouette
        sampleLimb(p, 0.0, 1.55, 0.0, -0.04, -0.45, 0.0, 0.34, 0.56);
      } else if (part < 0.76) {
        // One arm gently lifted slightly outward catching snowflakes
        sampleLimb(p, 0.26, 1.38, 0.08, 0.88, 1.05, 0.24, 0.11, 0.075);
      } else if (part < 0.86) {
        // Relaxed opposite arm
        sampleLimb(p, -0.28, 1.36, -0.04, -0.42, 0.48, 0.02, 0.11, 0.075);
      } else {
        // Legs standing on the snow
        const side = Math.random() < 0.5 ? 0.14 : -0.14;
        sampleLimb(p, side, -0.35, 0, side * 1.1, -1.65, 0.04, 0.13, 0.09);
      }

      const i3 = i * 3;
      targets[i3] = p.x;
      targets[i3 + 1] = p.y;
      targets[i3 + 2] = p.z;
    }

    return targets;
  }

  _buildPointCloudFromTargets(targetPositions) {
    const count = SILHOUETTE_CONFIG.particleCount;
    const startPositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const randoms = new Float32Array(count);

    const cPink = new THREE.Color(COLORS.silhouettePink);     // #e67bd8
    const cPurple = new THREE.Color(COLORS.silhouettePurple); // #a86ef5
    const cSoftRose = new THREE.Color(0xf7c6f0);
    const tempColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;

      const r = 3.0 + Math.random() * 4.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      startPositions[i3] = r * Math.sin(phi) * Math.cos(theta);
      startPositions[i3 + 1] = r * Math.cos(phi) * 0.78 + 0.4;
      startPositions[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      // Rich pink-purple palette
      const mix = Math.random();
      if (mix < 0.52) {
        tempColor.copy(cPink).lerp(cPurple, Math.random() * 0.45);
      } else if (mix < 0.88) {
        tempColor.copy(cPurple).lerp(cPink, Math.random() * 0.5);
      } else {
        tempColor.copy(cSoftRose);
      }

      colors[i3] = tempColor.r;
      colors[i3 + 1] = tempColor.g;
      colors[i3 + 2] = tempColor.b;

      sizes[i] = 0.05 + Math.random() * 0.075;
      randoms[i] = Math.random();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(targetPositions.slice(), 3));
    geometry.setAttribute('aStartPos', new THREE.BufferAttribute(startPositions, 3));
    geometry.setAttribute('aTargetPos', new THREE.BufferAttribute(targetPositions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));

    if (!this.material) {
      this.material = new THREE.ShaderMaterial({
        vertexShader: SILHOUETTE_VERTEX_SHADER,
        fragmentShader: SILHOUETTE_FRAGMENT_SHADER,
        uniforms: {
          uConverge: { value: 0 },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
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
      this.group.add(this.points);
    }
  }

  _buildProceduralSilhouette() {
    const targets = this._generateSilhouetteTargets(SILHOUETTE_CONFIG.particleCount);
    this._buildPointCloudFromTargets(targets);
  }

  loadGLB(url) {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const meshes = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((child) => {
          if (child.isMesh && child.geometry) meshes.push(child);
        });
        if (meshes.length === 0) return;

        const count = SILHOUETTE_CONFIG.particleCount;
        const targets = new Float32Array(count * 3);
        const samplers = meshes.map((m) => ({
          mesh: m,
          sampler: new MeshSurfaceSampler(m).build(),
        }));

        const samplePos = new THREE.Vector3();
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const normScale = 3.4 / Math.max(size.x, size.y, size.z, 0.001);

        for (let i = 0; i < count; i++) {
          const entry = samplers[i % samplers.length];
          entry.sampler.sample(samplePos);
          samplePos.applyMatrix4(entry.mesh.matrixWorld);
          samplePos.sub(center).multiplyScalar(normScale);

          const i3 = i * 3;
          targets[i3] = samplePos.x;
          targets[i3 + 1] = samplePos.y;
          targets[i3 + 2] = samplePos.z;
        }

        this._buildPointCloudFromTargets(targets);
      },
      undefined,
      () => {}
    );
  }

  onResize() {
    if (this.material) {
      this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
    }
  }

  update(elapsedTime, snowTime, snowBlend) {
    this.group.visible = snowBlend > 0.01;
    if (!this.group.visible) return;

    // Converges gracefully over the first ~2.8s in SNOW so it stands softly in background
    const converge = Math.min(1, Math.max(0, snowTime / 2.8));

    this.material.uniforms.uConverge.value = converge;
    this.material.uniforms.uOpacity.value = snowBlend;
    this.material.uniforms.uTime.value = elapsedTime;

    this.group.rotation.y = 0.2 + Math.sin(elapsedTime * 0.25) * 0.16;
  }
}
