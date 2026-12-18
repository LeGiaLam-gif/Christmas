import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// 9-tap bilinear separable Gaussian blur (H or V) creating creamy ~36px bokeh at ~0.38x resolution
const SEPARABLE_BLUR_FRAG = /* glsl */ `
  uniform sampler2D tInput;
  uniform vec2 uTexelStep;
  varying vec2 vUv;

  void main() {
    vec3 sum = texture2D(tInput, vUv).rgb * 0.204164;
    sum += texture2D(tInput, clamp(vUv + uTexelStep * 1.407333, 0.002, 0.998)).rgb * 0.152087;
    sum += texture2D(tInput, clamp(vUv - uTexelStep * 1.407333, 0.002, 0.998)).rgb * 0.152087;
    sum += texture2D(tInput, clamp(vUv + uTexelStep * 3.294215, 0.002, 0.998)).rgb * 0.122579;
    sum += texture2D(tInput, clamp(vUv - uTexelStep * 3.294215, 0.002, 0.998)).rgb * 0.122579;
    sum += texture2D(tInput, clamp(vUv + uTexelStep * 5.211640, 0.002, 0.998)).rgb * 0.078556;
    sum += texture2D(tInput, clamp(vUv - uTexelStep * 5.211640, 0.002, 0.998)).rgb * 0.078556;
    sum += texture2D(tInput, clamp(vUv + uTexelStep * 7.120000, 0.002, 0.998)).rgb * 0.044696;
    sum += texture2D(tInput, clamp(vUv - uTexelStep * 7.120000, 0.002, 0.998)).rgb * 0.044696;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

// Cách A Final Composite: mixes RAZOR-SHARP live 3D scene with REAL 2-pass blurred bokeh + frost texture via wiped mask
const FROST_COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tSharp;
  uniform sampler2D tBlurred;
  uniform sampler2D tMask;
  uniform sampler2D tPattern;

  uniform float uFrostOpacity;
  uniform float uGlobalFade;
  uniform float uScale;
  uniform float uMaskLoosen;
  uniform float uAspect;
  uniform vec2 uMeltCenter;
  uniform float uMeltRadius;
  uniform float uMeltEdge;

  varying vec2 vUv;

  void main() {
    // 1. Subtle camera-step-through-window UV expansion (scale 1.0 -> 1.12 during Beat 3)
    vec2 frostUv = (vUv - 0.5) / max(uScale, 0.001) + 0.5;
    float inBounds =
      step(0.0, frostUv.x) * step(frostUv.x, 1.0) *
      step(0.0, frostUv.y) * step(frostUv.y, 1.0);

    // 2. Sample wiped mask (1.0 = frosted, 0.0 = wiped crystal-clear)
    float maskVal = texture2D(tMask, clamp(frostUv, 0.001, 0.999)).r * inBounds;

    // 3. Expanding warm-circle melt from single tap / Enter / Space (zero per-frame canvas upload)
    if (uMeltRadius > 0.0001) {
      vec2 delta = (vUv - uMeltCenter) * vec2(uAspect, 1.0);
      float dist = length(delta);
      float meltFactor = smoothstep(uMeltRadius - uMeltEdge, uMeltRadius + uMeltEdge * 0.35, dist);
      maskVal *= meltFactor;
    }

    // Sample pre-baked static frost pattern early so wipe boundaries dissolve organically along frost grains
    vec4 pat = texture2D(tPattern, clamp(frostUv, 0.001, 0.999));

    // Gently loosen frost mask during Beat 3 shatter & modulate feathered boundary with ice-grain noise
    if (uMaskLoosen > 0.0001) {
      float cut = uMaskLoosen * 0.48;
      maskVal = clamp((maskVal - cut) / max(0.001, 1.0 - cut), 0.0, 1.0);
    }
    float grainEdge = (pat.r - 0.5) * 0.24 * smoothstep(0.02, 0.25, maskVal) * (1.0 - smoothstep(0.68, 0.98, maskVal));
    float organicMask = clamp(maskVal + grainEdge, 0.0, 1.0);
    float effectiveMask = smoothstep(0.02, 0.96, clamp(organicMask * uGlobalFade, 0.0, 1.0));

    // Fast path: fully wiped pixels read exact razor-sharp live 3D scene with zero color shift
    vec3 sharpCol = texture2D(tSharp, vUv).rgb;
    if (effectiveMask <= 0.001) {
      gl_FragColor = vec4(sharpCol, 1.0);
      return;
    }

    // Subtle frosted-glass refraction offset into the real 2-pass blurred bokeh buffer
    vec2 refractOff = (vec2(pat.r, pat.g) - 0.5) * 0.011 * effectiveMask;
    vec3 frostedBokeh = texture2D(tBlurred, clamp(vUv + refractOff, 0.003, 0.997)).rgb;

    // Palette: #0f1c2e deep winter glass tint + #cfe8ff crystalline frost; controlled directly by frost.opacity
    vec3 deepIce = vec3(0.059, 0.110, 0.180);    // #0f1c2e
    vec3 crystalIce = vec3(0.812, 0.910, 1.000); // #cfe8ff

    vec3 coolBokeh = mix(frostedBokeh * vec3(0.88, 0.96, 1.05), deepIce, 0.22 + pat.b * 0.22);
    vec3 frostTint = mix(
      coolBokeh,
      crystalIce,
      clamp(pat.g * 0.54 + pat.r * 0.24 + max(0.0, uFrostOpacity - 0.58) * 0.30, 0.0, 0.84)
    );

    float maxCover = clamp(uFrostOpacity, 0.0, 0.95);
    float coverWeight = clamp(maxCover * (0.72 + 0.34 * pat.b + 0.16 * pat.g), 0.0, maxCover);
    vec3 frostedGlass = mix(frostedBokeh, frostTint, coverWeight);

    // Subtle organic frost-crystal sheen along melting rim (zero artificial outline ring)
    float rimGlow = smoothstep(0.08, 0.42, effectiveMask) * (1.0 - smoothstep(0.45, 0.88, effectiveMask));
    frostedGlass += crystalIce * rimGlow * (0.02 + 0.05 * pat.r);

    // Core Cách A blend: wiped area -> 100% SHARP live 3D scene; frosted area -> REAL blurred bokeh + ice texture
    vec3 outRgb = mix(sharpCol, frostedGlass, effectiveMask);
    gl_FragColor = vec4(outRgb, 1.0);
  }
`;

/**
 * Cách A Post-Processing Pass for the FROST window opening:
 * - Performs a real 2-pass separable H/V optical blur at <= half resolution (DPR <= 1.5).
 * - Composites razor-sharp live TREE scene vs blurred bokeh + icy frost pattern via the wiped CanvasTexture mask.
 * - Completely removable & disposable once FROST finishes, leaving zero GPU overhead.
 */
export class FrostPostPass extends Pass {
  constructor(width, height, maskTexture, patternTexture, frostOpacity = 0.72, blurStrength = 1.45) {
    super();
    this.needsSwap = false;
    this._lowPerf = false;
    this._disposed = false;
    this._blurStrength = Math.max(0.5, Math.min(2.4, blurStrength));

    const { bw, bh, stepMult } = this._computeBlurSize(width, height);

    const rtOpts = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.blurTargetA = new THREE.WebGLRenderTarget(bw, bh, rtOpts);
    this.blurTargetB = new THREE.WebGLRenderTarget(bw, bh, rtOpts);

    this.blurMatH = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        uTexelStep: { value: new THREE.Vector2(stepMult / bw, 0.0) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: SEPARABLE_BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.blurMatV = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: this.blurTargetA.texture },
        uTexelStep: { value: new THREE.Vector2(0.0, stepMult / bh) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: SEPARABLE_BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tSharp: { value: null },
        tBlurred: { value: this.blurTargetB.texture },
        tMask: { value: maskTexture },
        tPattern: { value: patternTexture },
        uFrostOpacity: { value: Math.max(0.0, Math.min(0.95, frostOpacity)) },
        uGlobalFade: { value: 1.0 },
        uScale: { value: 1.0 },
        uMaskLoosen: { value: 0.0 },
        uAspect: { value: width / Math.max(height, 1) },
        uMeltCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uMeltRadius: { value: 0.0 },
        uMeltEdge: { value: 0.22 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FROST_COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this._fsQuad = new FullScreenQuad(this.compositeMat);
  }

  _computeBlurSize(width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const baseScale = this._lowPerf ? 0.25 : 0.40;
    const scale = Math.max(0.14, Math.min(0.45, baseScale / Math.sqrt(this._blurStrength)));
    const bw = Math.max(4, Math.floor(width * dpr * scale));
    const bh = Math.max(4, Math.floor(height * dpr * scale));
    const stepMult = Math.pow(this._blurStrength, 0.45);
    return { bw, bh, stepMult };
  }

  setLowPerfMode(lowPerf, cssWidth, cssHeight) {
    const next = Boolean(lowPerf);
    if (next === this._lowPerf || this._disposed) return;
    this._lowPerf = next;
    this.resizeCss(cssWidth, cssHeight);
  }

  setTextures(maskTexture, patternTexture) {
    if (this._disposed) return;
    if (maskTexture) this.compositeMat.uniforms.tMask.value = maskTexture;
    if (patternTexture) this.compositeMat.uniforms.tPattern.value = patternTexture;
  }

  // Override Pass.setSize as no-op so EffectComposer's DPR-scaled setSize never double-scales our capped DPR<=1.5 targets
  setSize() {}

  resizeCss(cssWidth, cssHeight) {
    if (this._disposed) return;
    const { bw, bh, stepMult } = this._computeBlurSize(cssWidth, cssHeight);
    this.blurTargetA.setSize(bw, bh);
    this.blurTargetB.setSize(bw, bh);
    this.blurMatH.uniforms.uTexelStep.value.set(stepMult / bw, 0.0);
    this.blurMatV.uniforms.uTexelStep.value.set(0.0, stepMult / bh);
    this.compositeMat.uniforms.uAspect.value = cssWidth / Math.max(cssHeight, 1);
  }

  render(renderer, writeBuffer, readBuffer) {
    if (this._disposed) return;

    // Blur Pass 1: Horizontal separable blur (sharp -> blurTargetA)
    this.blurMatH.uniforms.tInput.value = readBuffer.texture;
    this._fsQuad.material = this.blurMatH;
    renderer.setRenderTarget(this.blurTargetA);
    this._fsQuad.render(renderer);

    // Blur Pass 2: Vertical separable blur (blurTargetA -> blurTargetB)
    this.blurMatV.uniforms.tInput.value = this.blurTargetA.texture;
    this._fsQuad.material = this.blurMatV;
    renderer.setRenderTarget(this.blurTargetB);
    this._fsQuad.render(renderer);

    // Final Frost Composite: mixes exact sharp readBuffer vs blurred bokeh via wiped frost mask
    this.compositeMat.uniforms.tSharp.value = readBuffer.texture;
    this.compositeMat.uniforms.tBlurred.value = this.blurTargetB.texture;
    this._fsQuad.material = this.compositeMat;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this._fsQuad.render(renderer);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.blurTargetA.dispose();
    this.blurTargetB.dispose();
    this.blurMatH.dispose();
    this.blurMatV.dispose();
    this.compositeMat.dispose();
    this._fsQuad.dispose();
  }
}
