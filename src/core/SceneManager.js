import * as THREE from 'three';
import { COLORS, SNOW_CONFIG, TREE_CONFIG } from '../config.js';

const SPACE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const SPACE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCenterColor;
  uniform vec3 uEdgeColor;
  uniform float uAspect;
  varying vec2 vUv;

  void main() {
    // Smooth radial night gradient: #0c2a30 (center) -> #020708 (edge)
    vec2 centered = vUv - vec2(0.5, 0.46);
    centered.x *= max(0.72, min(1.38, uAspect * 0.64));
    float radial = smoothstep(0.0, 0.85, length(centered) * 1.42);
    vec3 color = mix(uCenterColor, uEdgeColor, radial);
    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Shared snow mound surface undulation offset (center crest = +0.34 above groundY).
 * Used identically by SnowSystem (mound mesh, surface particles, glints), ChristmasTree, and Snowman.
 */
export function getSnowTerrainOffset(x = 0, z = 0) {
  const r2 = x * x + z * z;
  const mound = 0.34 * Math.exp(-r2 / 14.5);
  const wave =
    (0.08 * Math.sin(x * 0.48) * Math.cos(z * 0.44) +
      0.045 * Math.sin((x + z) * 0.65)) *
    Math.exp(-r2 / 52.0);
  return mound + wave;
}

export function getSnowMoundHeight(x = 0, z = 0) {
  return SNOW_CONFIG.groundY + getSnowTerrainOffset(x, z);
}

/**
 * Manages WebGLRenderer (ACESFilmicToneMapping, zero glare, DPR <= 2),
 * radial dark teal night backdrop (#0c2a30 -> #020708), FogExp2,
 * responsive PerspectiveCamera (70% height / ~36% width on landscape, clean fit on portrait,
 * elevated slightly above mid-tree looking gently downward to reveal the snow mound),
 * balanced ornament lights, and Resize.
 */
export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.resizeCallbacks = [];

    this._nightCenter = new THREE.Color(COLORS.bgNightCenter);
    this._nightEdge = new THREE.Color(COLORS.bgNightEdge);
    this._snowCenter = new THREE.Color(COLORS.bgSnowCenter);
    this._snowEdge = new THREE.Color(COLORS.bgSnowEdge);

    this._curCenter = this._nightCenter.clone();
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

    this.camera = new THREE.PerspectiveCamera(44, this.width / Math.max(this.height, 1), 0.1, 180);
    this._updateResponsiveFraming();

    this._setupSpaceBackdrop();
    this._setupLights();

    this._boundResize = this._onResize.bind(this);
    window.addEventListener('resize', this._boundResize);
  }

  /**
   * Keeps the tree centered with star-to-base spanning ~70% of viewport height
   * and base width ~36% on landscape, while pulling back gracefully on narrow portrait
   * screens so foliage never clips and bottom buttons never cover the trunk base.
   */
  _updateResponsiveFraming() {
    const aspect = this.width / Math.max(this.height, 1);
    const vFovRad = (this.camera.fov * Math.PI) / 180;
    const tanHalfFov = Math.tan(vFovRad * 0.5);

    const starTopY = TREE_CONFIG.foliageTopY + 0.58;
    const snowBaseY = getSnowMoundHeight(0, 0);
    const totalTreeHeight = starTopY - snowBaseY; // ~7.22 units
    const foliageDiameter = TREE_CONFIG.baseRadius * 2.0; // 6.00 units

    // Vertical distance so totalTreeHeight spans ~70% of viewport height
    const dVert = (totalTreeHeight / 0.70) / (2.0 * tanHalfFov);

    // Horizontal safety distance on portrait / narrow viewports (max 76% width)
    const dHoriz = (foliageDiameter / 0.76) / (2.0 * tanHalfFov * Math.max(aspect, 0.35));

    const dist = Math.max(dVert, dHoriz);
    const distScale = dist / dVert;

    // Slight downward pitch (~7.5 deg) from slightly above mid-tree so the sculpted snow mound & exposed trunk read cleanly
    // Subtle vertical framing gives clean breathing space beneath the subtitle while keeping star-to-base ~70% height
    const portraitLift = aspect < 0.85 ? -0.25 : 0.0;
    const lookY = 0.24 + portraitLift;
    const camY = lookY + 1.65 * Math.min(distScale, 1.32);

    this.camera.aspect = aspect;
    this.camera.position.set(0, camY, dist);
    this.camera.lookAt(0, lookY, 0);
    this.camera.updateProjectionMatrix();
  }

  _setupSpaceBackdrop() {
    this.spaceMaterial = new THREE.ShaderMaterial({
      vertexShader: SPACE_VERTEX_SHADER,
      fragmentShader: SPACE_FRAGMENT_SHADER,
      uniforms: {
        uCenterColor: { value: this._curCenter },
        uEdgeColor: { value: this._curEdge },
        uAspect: { value: this.width / Math.max(this.height, 1) },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.spaceMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.spaceMaterial);
    this.spaceMesh.frustumCulled = false;
    this.spaceMesh.renderOrder = -1000;
    // Never render backdrop into the selective bloom pass
    this.spaceMesh.userData.hideInBloom = true;
    this.scene.add(this.spaceMesh);
  }

  _setupLights() {
    // Balanced non-glaring lighting so metallic baubles (metalness 0.6, roughness 0.3) and cubes gleam clearly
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

    // Subtle warm glow light inside trunk core so nearby metallic baubles catch warm reflections
    this.coreWarmLight = new THREE.PointLight(0xffcf88, 1.35, 9.5, 1.8);
    this.coreWarmLight.position.set(0, -1.2, 0.6);
    this.scene.add(this.coreWarmLight);
  }

  updateAtmosphere(snowBlend, treeOffsetX = 0) {
    this._curEdge.copy(this._nightEdge).lerp(this._snowEdge, snowBlend);
    this._curCenter.copy(this._nightCenter).lerp(this._snowCenter, snowBlend);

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

    this._updateResponsiveFraming();
    this.spaceMaterial.uniforms.uAspect.value = this.width / Math.max(this.height, 1);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(this.width, this.height, false);

    for (const cb of this.resizeCallbacks) {
      cb(this.width, this.height);
    }
  }

  dispose() {
    window.removeEventListener('resize', this._boundResize);
    this.spaceMaterial.dispose();
    this.spaceMesh.geometry.dispose();
    this.renderer.dispose();
  }
}
