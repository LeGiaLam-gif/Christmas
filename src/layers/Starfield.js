import * as THREE from 'three';
import { STARFIELD_CONFIG } from '../config.js';

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    vColor = aColor;
    vAlpha = aAlpha;

    gl_PointSize = clamp(aSize * uPixelRatio, 1.0, 3.2);
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float soft = smoothstep(0.5, 0.05, dist);
    gl_FragColor = vec4(vColor, soft * soft * vAlpha);
  }
`;

/**
 * ~100 crisp, stationary deep-night background stars (non-blooming, zero drift).
 */
export class Starfield {
  constructor(count = STARFIELD_CONFIG.count) {
    this.group = new THREE.Group();

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);

    const palette = [
      new THREE.Color(0xdaf4f0),
      new THREE.Color(0xe6f0ff),
      new THREE.Color(0xfff2dc),
      new THREE.Color(0xaed6e8),
    ];

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      // Place stars cleanly across the visible night sky dome behind the tree & above the snow
      const z = -22.0 - Math.random() * 24.0;
      const spreadX = Math.abs(z) * 1.15;
      const spreadY = Math.abs(z) * 0.62;

      positions[i3] = (Math.random() - 0.5) * 2.0 * spreadX;
      positions[i3 + 1] = -2.0 + Math.random() * (spreadY + 2.5);
      positions[i3 + 2] = z;

      const c = palette[i % palette.length];
      colors[i3] = c.r;
      colors[i3 + 1] = c.g;
      colors[i3 + 2] = c.b;

      sizes[i] = 1.2 + Math.random() * 1.4;
      alphas[i] = 0.35 + Math.random() * 0.5;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    this.material = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.userData.hideInBloom = true;
    this.group.add(this.points);
  }

  onResize() {
    this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
  }

  update() {
    // Stationary stars: intentionally zero rotation/drift
  }
}
