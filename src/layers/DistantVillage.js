import * as THREE from 'three';
import { COLORS, SNOW_CONFIG, VILLAGE_CONFIG } from '../config.js';

const HILL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const HILL_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCrestColor;
  uniform vec3 uValleyColor;
  uniform vec3 uFogColor;
  uniform float uOpacity;
  uniform float uBaseY;

  varying vec3 vWorldPos;
  varying vec3 vNormal;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 moonDir = normalize(vec3(-0.65, 0.55, 0.52));
    float ndl = smoothstep(0.15, 0.85, dot(N, moonDir));
    float crest = smoothstep(uBaseY - 0.4, uBaseY + 1.8, vWorldPos.y);

    vec3 col = mix(uValleyColor, uCrestColor, clamp(ndl * 0.55 + crest * 0.55, 0.0, 1.0));
    // Soft atmospheric fade at far left/right edges so hills dissolve seamlessly into the night sky
    float sideFade = 1.0 - smoothstep(14.5, 22.5, abs(vWorldPos.x));
    col = mix(uFogColor, col, sideFade * 0.85 + 0.15);

    float alpha = uOpacity * sideFade;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const SMOKE_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aLife;
  attribute float aSeed;

  uniform float uOpacity;
  uniform float uPixelRatio;

  varying float vAlpha;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Fade in gently leaving chimney, expand and dissolve high in winter air
    float fadeIn = smoothstep(0.0, 0.18, aLife);
    float fadeOut = 1.0 - smoothstep(0.45, 1.0, aLife);
    vAlpha = fadeIn * fadeOut * uOpacity * 0.26;

    float expand = 0.75 + aLife * 1.45;
    gl_PointSize = clamp(aSize * expand * uPixelRatio * (14.0 / max(-mvPosition.z, 2.0)), 2.0, 18.0);
  }
`;

const SMOKE_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;

  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = smoothstep(0.5, 0.05, dist);
    gl_FragColor = vec4(vec3(0.58, 0.66, 0.78), soft * soft * vAlpha);
  }
`;

/**
 * Rolling distant snow hills height helper for placing miniature pines and 7 cottages cleanly.
 */
function getHillHeight(x, layerIndex) {
  if (layerIndex === 0) {
    // Mid-distant village ridge (z = -11.8)
    return (
      SNOW_CONFIG.groundY +
      0.55 +
      0.72 * Math.sin(x * 0.21 + 0.7) +
      0.42 * Math.cos(x * 0.37 - 0.5) +
      0.22 * Math.sin(x * 0.62)
    );
  }
  // Far snowy mountain backdrop (z = -16.2)
  return (
    SNOW_CONFIG.groundY +
    1.55 +
    1.05 * Math.sin(x * 0.16 - 0.9) +
    0.58 * Math.cos(x * 0.31 + 0.6)
  );
}

/**
 * Distant winter horizon landscape for the SNOW scene:
 * - Two layered moonlit snowy hill ridges receding into the deep navy sky
 * - ~34 miniature snow-dusted distant pine trees (2 InstancedMeshes)
 * - 7 cozy distant cottages with snow roofs & warm golden glowing windows
 * - Gentle wispy smoke rising slowly from every cottage chimney
 * Strictly non-blooming so tree bloom stays completely untouched.
 */
export class DistantVillage {
  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;

    this._fadeMaterials = [];
    this._chimneyTops = [];

    this._buildHills();
    this._buildDistantPines();
    this._buildCottages();
    this._buildChimneySmoke();
  }

  _buildHills() {
    const configs = [
      { z: -11.8, layer: 0, crest: 0x3b4d74, valley: 0x131e38 },
      { z: -16.2, layer: 1, crest: 0x2c3c60, valley: 0x0d152b },
    ];

    this.hillMaterials = [];

    for (const cfg of configs) {
      const segX = 72;
      const segZ = 8;
      const width = 46;
      const depth = 6.5;

      const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
      geo.rotateX(-Math.PI * 0.5);

      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        // Crest runs near the center of the strip, sloping smoothly down toward front & back
        const ridgeProfile = Math.exp(-(vz * vz) / 5.5);
        const baseSlope = vz > 0 ? -0.35 * (vz / (depth * 0.5)) : -0.15 * Math.abs(vz / (depth * 0.5));
        const hillY = getHillHeight(vx, cfg.layer);
        const y = SNOW_CONFIG.groundY - 0.15 + (hillY - SNOW_CONFIG.groundY + 0.15) * ridgeProfile + baseSlope;
        pos.setY(i, y);
      }
      geo.computeVertexNormals();

      const mat = new THREE.ShaderMaterial({
        vertexShader: HILL_VERTEX_SHADER,
        fragmentShader: HILL_FRAGMENT_SHADER,
        uniforms: {
          uCrestColor: { value: new THREE.Color(cfg.crest) },
          uValleyColor: { value: new THREE.Color(cfg.valley) },
          uFogColor: { value: new THREE.Color(COLORS.bgSnowEdge) },
          uOpacity: { value: 0 },
          uBaseY: { value: SNOW_CONFIG.groundY + 0.4 },
        },
        transparent: true,
        depthWrite: true,
        blending: THREE.NormalBlending,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.z = cfg.z;
      mesh.userData.hideInBloom = true;
      this.group.add(mesh);
      this.hillMaterials.push(mat);
    }
  }

  _buildDistantPines() {
    const count = VILLAGE_CONFIG.pineCount; // ~34 miniature snow-dusted pines
    const pineGeo = new THREE.ConeGeometry(0.26, 0.92, 6);
    pineGeo.translate(0, 0.46, 0);

    const snowTipGeo = new THREE.ConeGeometry(0.16, 0.42, 6);
    snowTipGeo.translate(0, 0.72, 0);

    const pineMat = new THREE.MeshStandardMaterial({
      color: 0x16293d,
      roughness: 0.92,
      metalness: 0.02,
      transparent: true,
      opacity: 0,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0x7990b4,
      roughness: 0.85,
      transparent: true,
      opacity: 0,
    });
    this._fadeMaterials.push(pineMat, tipMat);

    const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, count);
    const tipInst = new THREE.InstancedMesh(snowTipGeo, tipMat, count);
    pineInst.userData.hideInBloom = true;
    tipInst.userData.hideInBloom = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const layer = i % 3 === 0 ? 1 : 0;
      const zBase = layer === 0 ? -11.55 : -15.6;
      const t = (i + 0.5) / count;
      const x = -14.5 + t * 29.0 + Math.sin(i * 3.7) * 0.65;
      const z = zBase + Math.cos(i * 2.3) * 0.9;
      const y = getHillHeight(x, layer) - 0.14;
      const s = (layer === 0 ? 0.68 : 0.85) * (0.72 + (i % 5) * 0.13);

      dummy.position.set(x, y, z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(s, s * (0.95 + (i % 3) * 0.15), s);
      dummy.updateMatrix();

      pineInst.setMatrixAt(i, dummy.matrix);
      tipInst.setMatrixAt(i, dummy.matrix);
    }

    pineInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceMatrix.needsUpdate = true;
    this.group.add(pineInst, tipInst);
  }

  _buildCottages() {
    // 7 cozy distant winter cottages perched organically along the snow hills
    const placements = [
      { x: -9.8, z: -11.5, layer: 0, scale: 0.72, rotY: 0.28, bodyColor: 0x3b2634 },
      { x: -6.9, z: -11.9, layer: 0, scale: 0.84, rotY: 0.18, bodyColor: 0x4b2a2f },
      { x: -3.2, z: -12.2, layer: 0, scale: 0.76, rotY: -0.15, bodyColor: 0x2d3247 },
      { x: -0.6, z: -11.6, layer: 0, scale: 0.90, rotY: 0.12, bodyColor: 0x452d30 },
      { x: 2.3, z: -12.3, layer: 0, scale: 0.74, rotY: -0.22, bodyColor: 0x32364c },
      { x: -5.1, z: -15.4, layer: 1, scale: 0.68, rotY: 0.25, bodyColor: 0x362a3d },
      { x: 0.9, z: -15.6, layer: 1, scale: 0.70, rotY: -0.18, bodyColor: 0x3c2c38 },
    ].slice(0, VILLAGE_CONFIG.houseCount);

    const bodyGeo = new THREE.BoxGeometry(0.68, 0.46, 0.56);
    const roofGeo = new THREE.ConeGeometry(0.56, 0.36, 4);
    roofGeo.rotateY(Math.PI * 0.25);
    const chimneyGeo = new THREE.BoxGeometry(0.11, 0.24, 0.11);
    const windowGeo = new THREE.PlaneGeometry(0.12, 0.14);

    const snowRoofMat = new THREE.MeshStandardMaterial({
      color: 0xaec2de,
      roughness: 0.85,
      transparent: true,
      opacity: 0,
    });
    // Warm golden glowing windows (gentle cozy glow without over-blooming)
    const windowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(COLORS.houseWindowGlow),
      transparent: true,
      opacity: 0,
    });
    this._fadeMaterials.push(snowRoofMat, windowMat);

    for (const cfg of placements) {
      const cottage = new THREE.Group();

      const bodyMat = new THREE.MeshStandardMaterial({
        color: cfg.bodyColor,
        roughness: 0.82,
        transparent: true,
        opacity: 0,
      });
      this._fadeMaterials.push(bodyMat);

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.23;

      const roof = new THREE.Mesh(roofGeo, snowRoofMat);
      roof.position.y = 0.61;

      const chimney = new THREE.Mesh(chimneyGeo, bodyMat);
      chimney.position.set(0.18, 0.66, -0.06);

      const winL = new THREE.Mesh(windowGeo, windowMat);
      winL.position.set(-0.15, 0.24, 0.285);

      const winR = new THREE.Mesh(windowGeo, windowMat);
      winR.position.set(0.15, 0.24, 0.285);

      cottage.add(body, roof, chimney, winL, winR);
      cottage.traverse((child) => {
        if (child.isMesh) child.userData.hideInBloom = true;
      });

      const hillY = getHillHeight(cfg.x, cfg.layer) - 0.10;
      cottage.position.set(cfg.x, hillY, cfg.z);
      cottage.rotation.y = cfg.rotY;
      cottage.scale.setScalar(cfg.scale);
      this.group.add(cottage);

      // Record exact world chimney top for gentle rising smoke puffs
      const chimneyWorld = new THREE.Vector3(0.18, 0.80, -0.06);
      chimneyWorld.multiplyScalar(cfg.scale);
      chimneyWorld.applyAxisAngle(new THREE.Vector3(0, 1, 0), cfg.rotY);
      chimneyWorld.add(cottage.position);
      this._chimneyTops.push(chimneyWorld);
    }
  }

  _buildChimneySmoke() {
    const puffsPerChimney = 14;
    const total = this._chimneyTops.length * puffsPerChimney;
    this.smokeCount = total;

    const positions = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const lives = new Float32Array(total);
    const seeds = new Float32Array(total);

    this._smokeOriginIdx = new Uint8Array(total);
    this._smokeSpeeds = new Float32Array(total);

    for (let i = 0; i < total; i++) {
      const cIdx = Math.floor(i / puffsPerChimney);
      const localIdx = i % puffsPerChimney;
      const origin = this._chimneyTops[cIdx];

      this._smokeOriginIdx[i] = cIdx;
      this._smokeSpeeds[i] = 0.12 + (localIdx % 4) * 0.018;

      const life = localIdx / puffsPerChimney;
      lives[i] = life;
      sizes[i] = 2.6 + (localIdx % 3) * 0.9;
      seeds[i] = Math.random() * Math.PI * 2.0;

      const i3 = i * 3;
      positions[i3] = origin.x;
      positions[i3 + 1] = origin.y + life * 1.4;
      positions[i3 + 2] = origin.z;
    }

    this.smokeGeometry = new THREE.BufferGeometry();
    this.smokeGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.smokeGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.smokeGeometry.setAttribute('aLife', new THREE.BufferAttribute(lives, 1));
    this.smokeGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

    this.smokeMaterial = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERTEX_SHADER,
      fragmentShader: SMOKE_FRAGMENT_SHADER,
      uniforms: {
        uOpacity: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.smokePoints = new THREE.Points(this.smokeGeometry, this.smokeMaterial);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.userData.hideInBloom = true;
    this.group.add(this.smokePoints);
  }

  onResize() {
    this.smokeMaterial.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
  }

  update(dt, elapsedTime, snowBlend) {
    this.group.visible = snowBlend > 0.01;
    if (!this.group.visible) return;

    for (let i = 0; i < this.hillMaterials.length; i++) {
      this.hillMaterials[i].uniforms.uOpacity.value = snowBlend;
    }
    for (let i = 0; i < this._fadeMaterials.length; i++) {
      this._fadeMaterials[i].opacity = snowBlend;
    }
    this.smokeMaterial.uniforms.uOpacity.value = snowBlend;

    // Advance wispy chimney smoke upward & gently rightward in the winter breeze (zero allocations)
    const posAttr = this.smokeGeometry.getAttribute('position');
    const lifeAttr = this.smokeGeometry.getAttribute('aLife');
    const seedAttr = this.smokeGeometry.getAttribute('aSeed');
    const posArr = posAttr.array;
    const lifeArr = lifeAttr.array;
    const seedArr = seedAttr.array;

    for (let i = 0; i < this.smokeCount; i++) {
      let life = lifeArr[i] + this._smokeSpeeds[i] * dt;
      if (life >= 1.0) life -= 1.0;
      lifeArr[i] = life;

      const origin = this._chimneyTops[this._smokeOriginIdx[i]];
      const i3 = i * 3;
      const sway = Math.sin(elapsedTime * 0.9 + seedArr[i] + life * 4.0) * 0.16 * life;
      posArr[i3] = origin.x + life * 0.42 + sway;
      posArr[i3 + 1] = origin.y + life * 1.65;
      posArr[i3 + 2] = origin.z + Math.cos(elapsedTime * 0.7 + seedArr[i]) * 0.08 * life;
    }

    posAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;
  }
}
