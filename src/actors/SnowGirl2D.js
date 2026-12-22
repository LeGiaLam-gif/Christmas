import * as THREE from 'three';
import { SNOW_CONFIG, SNOW_GIRL_2D_CONFIG } from '../config.js';

/**
 * Standalone 2D Actor for the girl character in Page 4 (SNOW).
 * Completely decoupled from the rest of the scene so you can customize her appearance,
 * swap her 2D PNG artwork (`/public/silhouette.png` or any path in `SNOW_GIRL_2D_CONFIG.imageUrl`),
 * or edit her animation/position/size independently without affecting any other module.
 */
export class SnowGirl2D {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'SnowGirl2DActor';
    this.group.visible = false;

    this.usingImageAsset = false;
    this._aspect = 0.66;
    this._baseHeight = SNOW_GIRL_2D_CONFIG.landscape?.height ?? 3.15;
    this._baseGroundY = SNOW_CONFIG.groundY;

    // 2D plane anchored at bottom-center (y = 0 at feet, y = 1 at head) so scaling & sway pivot from feet
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);

    this._proceduralTex = this._createProcedural2DTexture();
    this.material = new THREE.MeshBasicMaterial({
      map: this._proceduralTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = 3;
    this.group.add(this.mesh);

    this._applyDimensions();
    this._tryLoadCustom2DImage();
  }

  /**
   * Draws a soft, poetic 2D winter girl illustration facing right toward the Christmas tree
   * on an offscreen transparent 2D Canvas as a ready-to-use fallback when no PNG is present.
   */
  _createProcedural2DTexture() {
    const w = 512;
    const h = 768;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // 1. Subtle warm golden aura behind the figure facing right toward the tree
    const aura = ctx.createRadialGradient(w * 0.54, h * 0.44, 18, w * 0.50, h * 0.48, w * 0.48);
    aura.addColorStop(0.0, 'rgba(255, 232, 168, 0.30)');
    aura.addColorStop(0.5, 'rgba(244, 198, 114, 0.12)');
    aura.addColorStop(1.0, 'rgba(244, 198, 114, 0.0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);

    // 2. Soft snow shadow right beneath her boots so she feels grounded
    const footShadow = ctx.createRadialGradient(w * 0.50, h * 0.945, 8, w * 0.50, h * 0.945, 92);
    footShadow.addColorStop(0.0, 'rgba(10, 22, 48, 0.42)');
    footShadow.addColorStop(1.0, 'rgba(10, 22, 48, 0.0)');
    ctx.save();
    ctx.scale(1, 0.26);
    ctx.fillStyle = footShadow;
    ctx.beginPath();
    ctx.arc(w * 0.50, (h * 0.945) / 0.26, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Shared warm champagne-to-gold gradient (brighter on right edge catching tree light)
    const bodyGrad = ctx.createLinearGradient(w * 0.24, h * 0.14, w * 0.72, h * 0.92);
    bodyGrad.addColorStop(0.0, '#fff7dc');
    bodyGrad.addColorStop(0.45, '#f6d68e');
    bodyGrad.addColorStop(0.82, '#e2b262');
    bodyGrad.addColorStop(1.0, '#c89246');

    ctx.save();
    ctx.shadowColor = 'rgba(255, 224, 146, 0.55)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = bodyGrad;

    // 3. Boots / legs standing gracefully
    ctx.beginPath();
    ctx.roundRect(w * 0.455, h * 0.80, 20, h * 0.14, 9);
    ctx.roundRect(w * 0.515, h * 0.80, 20, h * 0.14, 9);
    ctx.fill();

    // 4. Flowing winter coat / dress silhouette billowing gently backward to the left
    ctx.beginPath();
    ctx.moveTo(w * 0.46, h * 0.30);
    ctx.quadraticCurveTo(w * 0.57, h * 0.31, w * 0.58, h * 0.41);
    ctx.quadraticCurveTo(w * 0.56, h * 0.50, w * 0.62, h * 0.67);
    ctx.quadraticCurveTo(w * 0.65, h * 0.79, w * 0.60, h * 0.86);
    ctx.quadraticCurveTo(w * 0.46, h * 0.89, w * 0.27, h * 0.84);
    ctx.quadraticCurveTo(w * 0.37, h * 0.67, w * 0.42, h * 0.50);
    ctx.quadraticCurveTo(w * 0.41, h * 0.38, w * 0.46, h * 0.30);
    ctx.closePath();
    ctx.fill();

    // 5. Gently extended right arm admiring the Christmas tree
    ctx.beginPath();
    ctx.moveTo(w * 0.54, h * 0.35);
    ctx.quadraticCurveTo(w * 0.65, h * 0.39, w * 0.73, h * 0.435);
    ctx.quadraticCurveTo(w * 0.745, h * 0.455, w * 0.715, h * 0.465);
    ctx.quadraticCurveTo(w * 0.62, h * 0.435, w * 0.53, h * 0.405);
    ctx.closePath();
    ctx.fill();

    // 6. Neck & softly upturned head looking toward the starlight
    ctx.beginPath();
    ctx.roundRect(w * 0.485, h * 0.25, 26, 48, 12);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(w * 0.525, h * 0.215, 42, 47, -0.08, 0, Math.PI * 2);
    ctx.fill();

    // 7. Wind-swept flowing hair streaming softly to the left
    const hairGrad = ctx.createLinearGradient(w * 0.56, h * 0.16, w * 0.14, h * 0.44);
    hairGrad.addColorStop(0.0, '#fff4cf');
    hairGrad.addColorStop(0.55, '#f2ca78');
    hairGrad.addColorStop(1.0, 'rgba(232, 182, 92, 0.25)');
    ctx.fillStyle = hairGrad;

    ctx.beginPath();
    ctx.moveTo(w * 0.52, h * 0.165);
    ctx.bezierCurveTo(w * 0.38, h * 0.17, w * 0.24, h * 0.29, w * 0.13, h * 0.41);
    ctx.bezierCurveTo(w * 0.24, h * 0.43, w * 0.37, h * 0.37, w * 0.45, h * 0.32);
    ctx.bezierCurveTo(w * 0.36, h * 0.39, w * 0.26, h * 0.47, w * 0.18, h * 0.52);
    ctx.bezierCurveTo(w * 0.33, h * 0.49, w * 0.44, h * 0.41, w * 0.50, h * 0.30);
    ctx.closePath();
    ctx.fill();

    // 8. Warm rim highlight along her front silhouette edge facing the glowing tree
    ctx.strokeStyle = 'rgba(255, 250, 224, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.545, h * 0.175);
    ctx.quadraticCurveTo(w * 0.585, h * 0.22, w * 0.56, h * 0.28);
    ctx.quadraticCurveTo(w * 0.585, h * 0.34, w * 0.72, h * 0.445);
    ctx.stroke();

    // 9. Delicate golden stardust motes floating near her hair & hem
    ctx.shadowBlur = 10;
    const motes = [
      [0.22, 0.31, 3.2, 0.85],
      [0.18, 0.46, 2.5, 0.72],
      [0.30, 0.54, 2.2, 0.65],
      [0.26, 0.74, 2.8, 0.78],
      [0.68, 0.36, 3.0, 0.82],
      [0.76, 0.48, 2.4, 0.70],
      [0.64, 0.62, 2.6, 0.74],
      [0.36, 0.22, 2.1, 0.68],
    ];
    for (const [mx, my, mr, ma] of motes) {
      ctx.fillStyle = `rgba(255, 246, 206, ${ma})`;
      ctx.beginPath();
      ctx.arc(w * mx, h * my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Loads a custom transparent 2D PNG from `SNOW_GIRL_2D_CONFIG.imageUrl` when available,
   * automatically preserving its natural aspect ratio and avoiding 404 console noise when absent.
   */
  _tryLoadCustom2DImage() {
    const url = SNOW_GIRL_2D_CONFIG.imageUrl;
    if (!url || typeof fetch === 'undefined') return;

    fetch('/__optional-assets', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((manifest) => {
        // Only skip when using the default /public/silhouette.png and manifest confirms it isn't present
        if (url === '/public/silhouette.png' && manifest && !manifest.silhouette) {
          return;
        }
        this.setImage(url);
      })
      .catch(() => {});
  }

  /**
   * Public API to swap the 2D actor's image at runtime (e.g. PNG/WebP with transparent background).
   */
  setImage(url) {
    if (!url) return;
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const img = tex.image;
        if (img && img.width > 0 && img.height > 0) {
          this._aspect = img.width / img.height;
        }
        this.material.map = tex;
        this.material.needsUpdate = true;
        this.usingImageAsset = true;
        this._applyDimensions();
      },
      undefined,
      () => {
        // Keep clean procedural 2D illustration if custom image fails to load
      }
    );
  }

  _applyDimensions() {
    const h = Math.max(0.2, this._baseHeight);
    const w = h * this._aspect;
    const signX = SNOW_GIRL_2D_CONFIG.flipX ? -1 : 1;
    this.mesh.scale.set(w * signX, h, 1);
  }

  /**
   * Positions the 2D girl cleanly on the left side of the SNOW scene across desktop & mobile.
   */
  updateLayout(camera) {
    const isPortrait = camera.aspect < 0.9;
    const preset = isPortrait
      ? SNOW_GIRL_2D_CONFIG.portrait || { x: -1.45, yOffset: 0.02, z: 1.05, height: 2.35 }
      : SNOW_GIRL_2D_CONFIG.landscape || { x: -3.55, yOffset: 0.02, z: 0.85, height: 3.15 };

    this._baseHeight = preset.height;
    this.group.position.set(preset.x, this._baseGroundY + (preset.yOffset || 0), preset.z);
    this._applyDimensions();
  }

  onResize(camera) {
    if (camera) {
      this.updateLayout(camera);
    }
  }

  /**
   * Updates visibility, fade-in opacity, and delicate 2D wind-sway animation in SNOW state.
   */
  update(elapsedTime, converge = 1.0, opacity = 0.0, reducedMotion = false) {
    if (!SNOW_GIRL_2D_CONFIG.enabled) {
      this.group.visible = false;
      return;
    }

    const maxOp = typeof SNOW_GIRL_2D_CONFIG.opacity === 'number' ? SNOW_GIRL_2D_CONFIG.opacity : 0.96;
    const finalOpacity = Math.max(0, Math.min(1, opacity)) * maxOp;
    this.group.visible = finalOpacity > 0.005;
    if (!this.group.visible) return;

    this.material.opacity = finalOpacity;

    // Gentle entrance rise + subtle breathing/sway (disabled when prefers-reduced-motion is active)
    const riseScale = 0.92 + 0.08 * Math.max(0, Math.min(1, converge));
    const swayAmp = reducedMotion ? 0 : (SNOW_GIRL_2D_CONFIG.swayAmplitude ?? 0.024);
    const swaySpeed = SNOW_GIRL_2D_CONFIG.swaySpeed ?? 1.35;

    this.group.scale.setScalar(riseScale);
    this.mesh.rotation.z = swayAmp > 0 ? Math.sin(elapsedTime * swaySpeed) * swayAmp : 0;
  }
}
