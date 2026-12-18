import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BLOOM_CONFIG, BLOOM_LAYER } from '../config.js';

const BLOOM_COMPOSITE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BLOOM_COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D baseTexture;
  uniform sampler2D bloomTexture;
  varying vec2 vUv;

  void main() {
    vec4 baseColor = texture2D(baseTexture, vUv);
    vec4 bloomColor = texture2D(bloomTexture, vUv);
    gl_FragColor = vec4(baseColor.rgb + bloomColor.rgb, baseColor.a);
  }
`;

/**
 * True 2-Composer Selective Bloom Pipeline:
 * - Pass 1 (bloomComposer at half-res, DPR 1 for steady >= 45 FPS):
 *   Renders ONLY objects enabled on BLOOM_LAYER (topper star + single spiral ribbon).
 *   Non-bloom solid meshes (baubles, cubes, Polaroids, Snowman) temporarily render with
 *   a pitch-black occluder material so bloom never bleeds through them.
 *   Non-bloom points/backdrop/snow are temporarily hidden so they NEVER bloom.
 * - Pass 2 (finalComposer at full-res, DPR <= 2):
 *   Renders full scene, composites selective bloom additively, and runs OutputPass
 *   with ACESFilmicToneMapping (zero blown-out white glare).
 */
export class PostProcessing {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    this.bloomLayer = new THREE.Layers();
    this.bloomLayer.set(BLOOM_LAYER);

    this.darkMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
    this._savedMaterials = new Map();
    this._hiddenObjects = [];
    this._blackClear = new THREE.Color(0x000000);
    this._savedClearColor = new THREE.Color();

    const width = window.innerWidth;
    const height = window.innerHeight;
    const halfW = Math.max(2, Math.floor(width * 0.5));
    const halfH = Math.max(2, Math.floor(height * 0.5));

    // Pass 1: Selective bloom composer (half-resolution, DPR 1 — zero MSAA overhead for >=50 FPS)
    const bloomTarget = new THREE.WebGLRenderTarget(halfW, halfH, {
      type: THREE.HalfFloatType,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.bloomComposer = new EffectComposer(renderer, bloomTarget);
    this.bloomComposer.renderToScreen = false;
    this.bloomComposer.setPixelRatio(1);
    this.bloomComposer.setSize(halfW, halfH);

    this.bloomRenderPass = new RenderPass(scene, camera);
    this.bloomComposer.addPass(this.bloomRenderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(halfW, halfH),
      BLOOM_CONFIG.strength,
      BLOOM_CONFIG.radius,
      BLOOM_CONFIG.threshold
    );
    this.bloomComposer.addPass(this.bloomPass);

    // Pass 2: Full-scene composer + additive bloom blend + ACESFilmic OutputPass
    const finalTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.finalComposer = new EffectComposer(renderer, finalTarget);
    this.finalComposer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.finalComposer.setSize(width, height);

    this.finalRenderPass = new RenderPass(scene, camera);
    this.finalComposer.addPass(this.finalRenderPass);

    this.mixPass = new ShaderPass(
      new THREE.ShaderMaterial({
        uniforms: {
          baseTexture: { value: null },
          bloomTexture: { value: this.bloomComposer.renderTarget2.texture },
        },
        vertexShader: BLOOM_COMPOSITE_VERTEX,
        fragmentShader: BLOOM_COMPOSITE_FRAGMENT,
      }),
      'baseTexture'
    );
    this.mixPass.needsSwap = true;
    this.finalComposer.addPass(this.mixPass);

    this.outputPass = new OutputPass();
    this.finalComposer.addPass(this.outputPass);

    this.frostPass = null;
  }

  /**
   * Attaches the Cách A FrostPostPass at the end of finalComposer (strictly while FROST is active).
   */
  attachFrostPass(frostPass) {
    this.detachFrostPass();
    if (!frostPass) return;
    this.frostPass = frostPass;
    this.finalComposer.addPass(frostPass);
  }

  /**
   * Detaches and disposes the FrostPostPass once FROST ends so zero GPU overhead remains.
   */
  detachFrostPass() {
    if (!this.frostPass) return;
    const idx = this.finalComposer.passes.indexOf(this.frostPass);
    if (idx !== -1) {
      this.finalComposer.passes.splice(idx, 1);
    }
    this.frostPass.dispose();
    this.frostPass = null;
  }

  _prepareBloomPass() {
    this._savedMaterials.clear();
    this._hiddenObjects.length = 0;

    this.scene.traverse((obj) => {
      if (!obj.visible) return;

      if (obj.userData && obj.userData.hideInBloom) {
        obj.visible = false;
        this._hiddenObjects.push(obj);
        return;
      }

      const isRenderable = obj.isMesh || obj.isPoints || obj.isLine || obj.isSprite;
      if (!isRenderable) return;

      if (!this.bloomLayer.test(obj.layers)) {
        if (obj.isPoints || obj.isLine || obj.isSprite) {
          // Hide non-bloom particle/sprite layers (foliage, trunk, snow, stars, bg glow halo, silhouette)
          obj.visible = false;
          this._hiddenObjects.push(obj);
        } else {
          // Darken solid non-bloom meshes so they properly occlude bloom behind them
          this._savedMaterials.set(obj, obj.material);
          obj.material = this.darkMaterial;
        }
      }
    });
  }

  _restoreScene() {
    for (let i = 0; i < this._hiddenObjects.length; i++) {
      this._hiddenObjects[i].visible = true;
    }
    this._hiddenObjects.length = 0;

    for (const [obj, mat] of this._savedMaterials.entries()) {
      obj.material = mat;
    }
    this._savedMaterials.clear();
  }

  resize(width, height) {
    const halfW = Math.max(2, Math.floor(width * 0.5));
    const halfH = Math.max(2, Math.floor(height * 0.5));

    this.bloomComposer.setPixelRatio(1);
    this.bloomComposer.setSize(halfW, halfH);
    this.bloomPass.resolution.set(halfW, halfH);

    this.finalComposer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.finalComposer.setSize(width, height);
    if (this.frostPass) {
      this.frostPass.resizeCss(width, height);
    }
  }

  render() {
    const savedBackground = this.scene.background;
    const savedFog = this.scene.fog;
    this.renderer.getClearColor(this._savedClearColor);
    const savedClearAlpha = this.renderer.getClearAlpha();

    // Pass 1: Render strictly BLOOM_LAYER objects onto black background
    this.scene.background = null;
    this.scene.fog = null;
    this.renderer.setClearColor(this._blackClear, 1);
    this._prepareBloomPass();
    this.bloomComposer.render();
    this._restoreScene();

    // Pass 2: Restore full atmosphere & composite bloom cleanly with ACESFilmicToneMapping
    this.scene.background = savedBackground;
    this.scene.fog = savedFog;
    this.renderer.setClearColor(this._savedClearColor, savedClearAlpha);
    this.finalComposer.render();
  }

  dispose() {
    this.detachFrostPass();
    this.darkMaterial.dispose();
    this.bloomPass.dispose();
    this.bloomComposer.dispose();
    this.finalComposer.dispose();
  }
}
