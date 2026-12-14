import * as THREE from 'three';
import { getSnowMoundHeight } from '../core/SceneManager.js';

/**
 * Custom handcrafted small 3D snowman wearing a cozy knit beanie hat & scarf,
 * planted cleanly on the shared sculpted snow mound in SNOW state.
 */
export class Snowman {
  constructor() {
    this.group = new THREE.Group();
    const x = -1.65;
    const z = 2.45;
    this.baseY = getSnowMoundHeight(x, z) - 0.03;
    this.group.position.set(x, this.baseY, z);
    this.group.rotation.y = 0.38;
    this.group.visible = false;

    this._buildBody();
    this._buildKnitBeanie();
    this._buildFootLight();

    this.group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        child.userData.hideInBloom = true;
      }
    });
  }

  _buildBody() {
    this.bodyGroup = new THREE.Group();

    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xeef5ff,
      emissive: 0x8ea9db,
      emissiveIntensity: 0.16,
      roughness: 0.72,
      metalness: 0.02,
    });

    // Lower plump snowball
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 20), snowMat);
    belly.scale.set(1.04, 0.94, 1.0);
    belly.position.y = 0.32;

    // Rounded head snowball
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 20), snowMat);
    head.position.y = 0.79;

    // Coal eyes & buttons
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0x161a24,
      roughness: 0.35,
    });
    const eyeGeo = new THREE.SphereGeometry(0.028, 12, 12);
    const leftEye = new THREE.Mesh(eyeGeo, coalMat);
    leftEye.position.set(-0.08, 0.83, 0.215);
    const rightEye = new THREE.Mesh(eyeGeo, coalMat);
    rightEye.position.set(0.08, 0.83, 0.215);

    const btnGeo = new THREE.SphereGeometry(0.026, 10, 10);
    for (let i = 0; i < 3; i++) {
      const btn = new THREE.Mesh(btnGeo, coalMat);
      btn.position.set(0, 0.45 - i * 0.11, 0.345 - i * 0.015);
      this.bodyGroup.add(btn);
    }

    // Tiny carrot nose
    const carrotMat = new THREE.MeshStandardMaterial({
      color: 0xf2762e,
      emissive: 0x5c2408,
      emissiveIntensity: 0.2,
      roughness: 0.55,
    });
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.15, 12), carrotMat);
    nose.rotation.x = Math.PI * 0.5;
    nose.position.set(0, 0.78, 0.29);

    // Cozy red knitted scarf around neck
    const scarfMat = new THREE.MeshStandardMaterial({
      color: 0xd93a3a,
      emissive: 0x420b0b,
      emissiveIntensity: 0.25,
      roughness: 0.85,
    });
    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.048, 12, 28), scarfMat);
    scarfRing.rotation.x = Math.PI * 0.5;
    scarfRing.position.y = 0.6;

    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.035), scarfMat);
    scarfTail.position.set(0.14, 0.47, 0.2);
    scarfTail.rotation.z = 0.2;
    scarfTail.rotation.x = -0.18;

    // Cute twig arms
    const twigMat = new THREE.MeshStandardMaterial({ color: 0x5c3e2a, roughness: 0.9 });
    const armGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.34, 8);
    const leftArm = new THREE.Mesh(armGeo, twigMat);
    leftArm.position.set(-0.38, 0.46, 0.04);
    leftArm.rotation.z = 1.15;

    const rightArm = new THREE.Mesh(armGeo, twigMat);
    rightArm.position.set(0.38, 0.46, 0.04);
    rightArm.rotation.z = -1.15;

    this.bodyGroup.add(
      belly,
      head,
      leftEye,
      rightEye,
      nose,
      scarfRing,
      scarfTail,
      leftArm,
      rightArm
    );
    this.group.add(this.bodyGroup);
  }

  _buildKnitBeanie() {
    this.beanieGroup = new THREE.Group();
    this.beanieGroup.position.set(0, 0.96, 0);
    this.beanieGroup.rotation.z = -0.1;
    this.beanieGroup.rotation.x = -0.06;

    const knitRedMat = new THREE.MeshStandardMaterial({
      color: 0xd93a3a,
      emissive: 0x400b0b,
      emissiveIntensity: 0.22,
      roughness: 0.88,
    });
    const knitStripeMat = new THREE.MeshStandardMaterial({
      color: 0xf4ece4,
      roughness: 0.9,
    });

    // Thick folded beanie cuff
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.055, 14, 30), knitStripeMat);
    cuff.rotation.x = Math.PI * 0.5;

    // Rounded knit crown dome
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.225, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
      knitRedMat
    );
    crown.scale.set(1.0, 1.12, 1.0);
    crown.position.y = 0.01;

    // Fluffy white knit pom-pom on top
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 14), knitStripeMat);
    pom.position.y = 0.285;

    this.beanieGroup.add(cuff, crown, pom);
    this.bodyGroup.add(this.beanieGroup);
  }

  _buildFootLight() {
    this.footLight = new THREE.PointLight(0xcfe4ff, 0, 4.0, 1.8);
    this.footLight.position.set(0, 0.14, 0.72);
    this.group.add(this.footLight);
  }

  update(elapsedTime, snowBlend) {
    this.group.visible = snowBlend > 0.01;
    if (!this.group.visible) {
      this.footLight.intensity = 0;
      return;
    }

    const s = Math.pow(snowBlend, 0.75);
    this.group.scale.setScalar(0.001 + s * 1.0);
    this.group.position.y = this.baseY - (1.0 - s) * 0.45;

    // Gentle cheerful snowman wobble
    this.bodyGroup.position.y = Math.sin(elapsedTime * 2.0) * 0.02;
    this.bodyGroup.rotation.z = Math.sin(elapsedTime * 1.35) * 0.055;
    this.beanieGroup.rotation.z = -0.1 + Math.sin(elapsedTime * 2.2) * 0.04;

    this.footLight.intensity = snowBlend * 0.26;
  }
}
