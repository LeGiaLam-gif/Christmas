import * as THREE from 'three';
import { COLORS, FLOATING_HOUSES_CONFIG } from '../config.js';

/**
 * 3-4 charming red winter cottages with snowy roofs and warm glowing windows,
 * drifting gently in the deep-blue SNOW scene.
 */
export class FloatingHouses {
  constructor() {
    this.group = new THREE.Group();
    this.group.visible = false;
    this.houses = [];

    this._buildHouses();
  }

  _buildHouses() {
    const bodyGeo = new THREE.BoxGeometry(0.62, 0.48, 0.56);
    const roofGeo = new THREE.ConeGeometry(0.55, 0.4, 4);
    roofGeo.rotateY(Math.PI * 0.25);

    // Slightly larger snow-blanket roof cap perched snugly atop the red roof
    const snowCapGeo = new THREE.ConeGeometry(0.57, 0.32, 4);
    snowCapGeo.rotateY(Math.PI * 0.25);

    const chimneyGeo = new THREE.BoxGeometry(0.11, 0.22, 0.11);
    const windowGeo = new THREE.PlaneGeometry(0.14, 0.16);

    // 4 well-composed positions across the upper-left / mid-background sky (never hiding text or tree)
    const placements = [
      { x: -5.4, y: 2.1, z: -3.2, scale: 0.92 },
      { x: -2.4, y: 3.1, z: -4.4, scale: 0.78 },
      { x: 0.3, y: 2.35, z: -3.6, scale: 0.86 },
      { x: -4.1, y: -0.9, z: -4.0, scale: 0.75 },
    ];

    const count = Math.min(FLOATING_HOUSES_CONFIG.count, placements.length);

    for (let i = 0; i < count; i++) {
      const cfg = placements[i];
      const houseGroup = new THREE.Group();

      const bodyMat = new THREE.MeshStandardMaterial({
        color: COLORS.houseBodyRed,
        emissive: 0x450d0d,
        emissiveIntensity: 0.38,
        roughness: 0.65,
        transparent: true,
        opacity: 0,
      });

      const roofUnderMat = new THREE.MeshStandardMaterial({
        color: 0x8f2222,
        roughness: 0.7,
        transparent: true,
        opacity: 0,
      });

      const snowRoofMat = new THREE.MeshStandardMaterial({
        color: COLORS.houseRoofSnow,
        emissive: 0x8ca9db,
        emissiveIntensity: 0.22,
        roughness: 0.8,
        transparent: true,
        opacity: 0,
      });

      // Warm amber glowing windows (> 0.85 for subtle cozy bloom)
      const windowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(COLORS.houseWindowGlow).multiplyScalar(1.35),
        transparent: true,
        opacity: 0,
      });

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      const roofUnder = new THREE.Mesh(roofGeo, roofUnderMat);
      roofUnder.position.y = 0.42;

      const snowRoof = new THREE.Mesh(snowCapGeo, snowRoofMat);
      snowRoof.position.y = 0.48;

      const chimney = new THREE.Mesh(chimneyGeo, bodyMat);
      chimney.position.set(0.18, 0.54, -0.08);

      houseGroup.add(body, roofUnder, snowRoof, chimney);

      // Warm windows on front, back, and sides
      const windowOffsets = [
        { pos: [-0.14, 0.02, 0.285], rotY: 0 },
        { pos: [0.14, 0.02, 0.285], rotY: 0 },
        { pos: [-0.14, 0.02, -0.285], rotY: Math.PI },
        { pos: [0.14, 0.02, -0.285], rotY: Math.PI },
        { pos: [0.315, 0.02, 0], rotY: Math.PI * 0.5 },
        { pos: [-0.315, 0.02, 0], rotY: -Math.PI * 0.5 },
      ];

      for (const w of windowOffsets) {
        const winMesh = new THREE.Mesh(windowGeo, windowMat);
        winMesh.position.set(w.pos[0], w.pos[1], w.pos[2]);
        winMesh.rotation.y = w.rotY;
        houseGroup.add(winMesh);
      }

      houseGroup.scale.setScalar(cfg.scale);
      this.group.add(houseGroup);

      this.houses.push({
        group: houseGroup,
        materials: [bodyMat, roofUnderMat, snowRoofMat, windowMat],
        baseX: cfg.x,
        baseY: cfg.y,
        baseZ: cfg.z,
        phase: i * 1.65,
        bobFreq: 0.52 + i * 0.09,
        swayFreq: 0.38 + i * 0.07,
        rotSpeed: (i % 2 === 0 ? 1 : -1) * 0.14,
      });
    }
  }

  update(elapsedTime, _snowTime, snowBlend) {
    this.group.visible = snowBlend > 0.01;
    if (!this.group.visible) return;

    for (let i = 0; i < this.houses.length; i++) {
      const h = this.houses[i];
      h.group.position.set(
        h.baseX + Math.sin(elapsedTime * h.swayFreq + h.phase) * 0.38,
        h.baseY + Math.sin(elapsedTime * h.bobFreq + h.phase) * 0.34,
        h.baseZ + Math.cos(elapsedTime * h.swayFreq * 0.8 + h.phase) * 0.22
      );
      h.group.rotation.y = 0.25 + Math.sin(elapsedTime * h.rotSpeed + h.phase) * 0.35;
      h.group.rotation.z = Math.sin(elapsedTime * h.bobFreq + h.phase) * 0.05;

      for (const mat of h.materials) {
        mat.opacity = snowBlend;
      }
    }
  }
}
