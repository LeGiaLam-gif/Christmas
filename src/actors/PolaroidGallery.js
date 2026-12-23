import * as THREE from 'three';
import {
  APP_STATES,
  CARD_CONFIG,
  COLORS,
  PHOTO_ITEMS,
  TYPOGRAPHY_CONFIG,
  tree,
} from '../config.js';
import { getTieredConeRadius } from './ChristmasTree.js';

const FRAME_WIDTH = 1.1;
const FRAME_HEIGHT = 1.35;

const FRONT_IMG_STORAGE_PREFIX = 'christmas_card_front_img_v1_';

function createPlaceholderTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#0c2a30');
  grad.addColorStop(0.55, '#19545c');
  grad.addColorStop(1.0, '#4fd8c0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function drawCaptionCanvas(canvas, caption, date) {
  const ctx = canvas.getContext('2d');
  const projectFont = TYPOGRAPHY_CONFIG.fontFamily || 'Belinda, "Great Vibes", cursive';
  const captionPx = Number(TYPOGRAPHY_CONFIG.card?.galleryCaptionPx) || 34;
  const datePx = Number(TYPOGRAPHY_CONFIG.card?.galleryDatePx) || 24;

  // Midnight-navy stationery base with thin antique-gold top accent matching the upgraded 3D card format
  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  bg.addColorStop(0.0, '#0a1830');
  bg.addColorStop(0.5, '#102442');
  bg.addColorStop(1.0, '#071224');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = 'rgba(223, 189, 118, 0.68)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.fillStyle = '#edd088';
  ctx.font = `400 ${captionPx}px ${projectFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Word-wrap long poetic titles gracefully onto up to 2 centered lines
  const words = String(caption || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 456 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  if (lines.length === 1) {
    ctx.fillText(lines[0], canvas.width / 2, 42, 466);
  } else {
    ctx.fillText(lines[0], canvas.width / 2, 28, 466);
    const second = lines.length > 2 ? `${lines.slice(1).join(' ')}` : lines[1];
    ctx.fillText(second, canvas.width / 2, 58, 466);
  }

  ctx.fillStyle = '#dec382';
  ctx.font = `500 ${Math.max(16, Math.round(datePx * 0.78))}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(`✦  ${String(date || '')}  ✦`, canvas.width / 2, 91);
}

function createCaptionTexture(caption, date) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 110;
  drawCaptionCanvas(canvas, caption, date);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      drawCaptionCanvas(canvas, caption, date);
      tex.needsUpdate = true;
    });
  }
  return tex;
}

/**
 * 7 Polaroid frames strictly active in EXPLODE and PHOTO states (hidden in TREE and SNOW).
 * Kept off BLOOM_LAYER and rendered as solid occluders in Pass 1 so zoomed photos stay
 * razor-sharp with zero bloom bleed-through or glare.
 */
export class PolaroidGallery {
  constructor() {
    this.group = new THREE.Group();
    this.cards = [];
    this.interactiveMeshes = [];
    this._cardMaterials = [];
    this.activeIndex = -1;

    this._textureLoader = new THREE.TextureLoader();
    this._tempVec = new THREE.Vector3();
    this._tempForward = new THREE.Vector3();
    this._tempWorldTarget = new THREE.Vector3();
    this._tempLocalTarget = new THREE.Vector3();
    this._tempParentQuat = new THREE.Quaternion();
    this._tempTargetLocalQuat = new THREE.Quaternion();
    this._tempQuat = new THREE.Quaternion();
    this._tempEuler = new THREE.Euler();
    this._tempSwayQuat = new THREE.Quaternion();

    this._buildCards();
  }

  _tryLoadPhoto(url, photoMat) {
    if (!url) return;
    this._textureLoader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      },
      undefined,
      () => {}
    );
  }

  _buildCards() {
    const frameGeo = new THREE.PlaneGeometry(FRAME_WIDTH, FRAME_HEIGHT);
    const photoGeo = new THREE.PlaneGeometry(0.96, 0.96);
    const captionGeo = new THREE.PlaneGeometry(0.98, 0.21);
    const backGeo = new THREE.PlaneGeometry(FRAME_WIDTH, FRAME_HEIGHT);

    const frameMat = new THREE.MeshBasicMaterial({
      color: COLORS.polaroidFrame,
      side: THREE.FrontSide,
      transparent: true,
      opacity: 1.0,
    });

    const backMat = new THREE.MeshBasicMaterial({
      color: 0xa2aab6,
      side: THREE.BackSide,
      transparent: true,
      opacity: 1.0,
    });
    this._cardMaterials.push(frameMat, backMat);

    const count = PHOTO_ITEMS.length;
    const yMin = tree.foliageBottomY;
    const foliageHeight = tree.topY - yMin;

    PHOTO_ITEMS.forEach((item, index) => {
      const cardGroup = new THREE.Group();

      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      frameMesh.userData.polaroidIndex = index;

      const backMesh = new THREE.Mesh(backGeo, backMat);
      backMesh.position.z = -0.004;
      backMesh.userData.polaroidIndex = index;

      const placeholderTex = createPlaceholderTexture();
      const photoMat = new THREE.MeshBasicMaterial({
        map: placeholderTex,
        color: COLORS.polaroidPhotoTint,
        transparent: true,
        opacity: 1.0,
      });
      let savedFrontUrl = '';
      try {
        const cardId = item.number || String(index + 1).padStart(2, '0');
        savedFrontUrl = window.localStorage.getItem(`${FRONT_IMG_STORAGE_PREFIX}${cardId}`) || '';
      } catch {}
      this._tryLoadPhoto(savedFrontUrl || item.url, photoMat);

      const photoMesh = new THREE.Mesh(photoGeo, photoMat);
      photoMesh.position.set(0, 0.12, 0.006);
      photoMesh.userData.polaroidIndex = index;

      const captionTex = createCaptionTexture(item.caption, item.date);
      const captionMat = new THREE.MeshBasicMaterial({
        map: captionTex,
        color: 0xffffff,
        transparent: true,
        opacity: 1.0,
      });
      this._cardMaterials.push(photoMat, captionMat);
      const captionMesh = new THREE.Mesh(captionGeo, captionMat);
      captionMesh.position.set(0, -0.49, 0.004);
      captionMesh.userData.polaroidIndex = index;

      cardGroup.add(frameMesh, backMesh, photoMesh, captionMesh);
      this.interactiveMeshes.push(frameMesh, backMesh, photoMesh, captionMesh);

      // Origin inside tree core (hidden completely in TREE; unfolds cleanly into EXPLODE)
      const u = 0.18 + ((index % count) / count) * 0.56;
      const treeAngle = (index / count) * Math.PI * 2.0 + 0.35;
      const treeY = yMin + u * foliageHeight;
      const treeR = getTieredConeRadius(u, treeAngle) * 0.45;
      const treePos = new THREE.Vector3(Math.cos(treeAngle) * treeR, treeY, Math.sin(treeAngle) * treeR);
      const treeRot = new THREE.Euler(0, Math.atan2(treePos.x, treePos.z), 0, 'YXZ');

      // EXPLODE floating 3D galaxy ring (landscape wide orbit vs portrait tall helical cylinder)
      const galAngle = (index / count) * Math.PI * 2.0;
      const galRadius = 5.2 + (index % 3) * 1.25;
      const galY = ((index % 4) - 1.5) * 1.15 + 0.3;
      const scatterPos = new THREE.Vector3(
        Math.cos(galAngle) * galRadius,
        galY,
        Math.sin(galAngle) * galRadius
      );
      const scatterRot = new THREE.Euler(
        ((index % 3) - 1) * 0.1,
        Math.atan2(scatterPos.x, scatterPos.z),
        ((index % 2) * 2 - 1) * 0.07,
        'YXZ'
      );

      // Portrait phone layout: narrower horizontal radius so cards stay inside narrow screen width,
      // and staggered tall vertical helix utilizing the phone's tall vertical space without overlap
      const portraitOrder = [0, 4, 1, 5, 2, 6, 3][index % 7] ?? index;
      const galRadiusPortrait = 2.55 + (index % 3) * 0.52;
      const galYPortrait = -3.25 + (portraitOrder / Math.max(1, count - 1)) * 6.45;
      const scatterPosPortrait = new THREE.Vector3(
        Math.cos(galAngle) * galRadiusPortrait,
        galYPortrait,
        Math.sin(galAngle) * galRadiusPortrait
      );
      const scatterRotPortrait = new THREE.Euler(
        ((index % 3) - 1) * 0.08,
        Math.atan2(scatterPosPortrait.x, scatterPosPortrait.z),
        ((index % 2) * 2 - 1) * 0.06,
        'YXZ'
      );

      cardGroup.position.copy(treePos);
      cardGroup.rotation.copy(treeRot);
      cardGroup.scale.setScalar(0.001);
      cardGroup.visible = false; // Strictly hidden in TREE

      this.group.add(cardGroup);
      this.cards.push({
        group: cardGroup,
        index,
        photoMat,
        defaultUrl: item.url,
        treePos,
        treeQuat: new THREE.Quaternion().setFromEuler(treeRot),
        scatterPos,
        scatterQuat: new THREE.Quaternion().setFromEuler(scatterRot),
        scatterPosPortrait,
        scatterQuatPortrait: new THREE.Quaternion().setFromEuler(scatterRotPortrait),
        phase: index * 0.78,
        spinSpeed: (index % 2 === 0 ? 1 : -1) * (0.14 + (index % 3) * 0.04),
      });
    });
  }

  getInteractiveMeshes() {
    return this.interactiveMeshes;
  }

  /**
   * Projects the clicked Polaroid's live 3D world position to viewport pixel coordinates
   * so PolaroidCardOverlay smoothly flies out from that exact card over ~1.0 second.
   */
  getCardScreenPosition(index, camera) {
    const card = this.cards[index];
    if (!card || !camera || !card.group.visible) return null;
    this.group.updateWorldMatrix(true, false);
    card.group.getWorldPosition(this._tempVec);
    this._tempVec.project(camera);
    if (this._tempVec.z < -1 || this._tempVec.z > 1) return null;
    return {
      x: (this._tempVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this._tempVec.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  /**
   * Updates a floating 3D Polaroid's front photo texture when uploaded via the hidden card uploader.
   */
  setCardCustomFrontImage(index, dataUrl) {
    const card = this.cards[index];
    if (!card || !card.photoMat) return;
    this._tryLoadPhoto(dataUrl || card.defaultUrl, card.photoMat);
  }

  selectClosestToCenter(camera) {
    this.group.updateWorldMatrix(true, false);

    let bestIndex = 0;
    let bestDistSq = Infinity;
    let foundVisible = false;

    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      if (!card.group.visible) continue;
      foundVisible = true;
      card.group.getWorldPosition(this._tempVec);
      this._tempVec.project(camera);

      if (this._tempVec.z < 1.0 && this._tempVec.z > -1.0) {
        const distSq =
          this._tempVec.x * this._tempVec.x + this._tempVec.y * this._tempVec.y;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestIndex = i;
        }
      }
    }

    // Fallback when pressing Key 3 directly from TREE (before cards have unfolded): open signature "Golden Ribbons"
    if (!foundVisible) {
      bestIndex = Math.max(0, Math.min(this.cards.length - 1, CARD_CONFIG.defaultPhotoIndex ?? 6));
    }

    this.activeIndex = bestIndex;
    return bestIndex;
  }

  setActiveIndex(index, camera) {
    if (typeof index === 'number' && index >= 0 && index < this.cards.length) {
      this.activeIndex = index;
    } else {
      this.selectClosestToCenter(camera);
    }
  }

  clearActive() {
    this.activeIndex = -1;
  }

  update(dt, elapsedTime, stateMachine, camera, reducedMotion = false) {
    const progress = stateMachine.progress;
    const photoSnowFade = Math.max(0.0, Math.min(1.0, stateMachine.photoSnowOpacity ?? 1.0));
    const isPhoto = stateMachine.state === APP_STATES.PHOTO;

    if (isPhoto && this.activeIndex < 0) {
      this.setActiveIndex(stateMachine.selectedPhotoIndex, camera);
    } else if (!isPhoto && this.activeIndex >= 0 && stateMachine.photoBlend < 0.01) {
      this.clearActive();
    }

    // Smooth opacity fade: fades smoothly to 0 in 0.0-0.6s of EXPLODE -> SNOW (and fade-only under reduced-motion)
    const reducedFade = reducedMotion ? progress * photoSnowFade : photoSnowFade;
    const cardOpacity = Math.max(0.0, Math.min(1.0, reducedFade));
    const writeDepth = cardOpacity > 0.65;
    for (let m = 0; m < this._cardMaterials.length; m++) {
      this._cardMaterials[m].opacity = cardOpacity;
      this._cardMaterials[m].depthWrite = writeDepth;
    }

    this.group.updateWorldMatrix(true, false);
    this.group.getWorldQuaternion(this._tempParentQuat);

    const focusDist = 3.2;
    const vFovRad = (camera.fov * Math.PI) / 180;
    const visibleHeightAtFocus = 2 * focusDist * Math.tan(vFovRad * 0.5);
    const zoomedScale = (visibleHeightAtFocus * 0.70) / FRAME_HEIGHT;

    camera.getWorldDirection(this._tempForward);
    this._tempWorldTarget
      .copy(camera.position)
      .addScaledVector(this._tempForward, focusDist);

    this._tempLocalTarget.copy(this._tempWorldTarget);
    this.group.worldToLocal(this._tempLocalTarget);

    this._tempTargetLocalQuat
      .copy(this._tempParentQuat)
      .invert()
      .multiply(camera.quaternion);

    const flyOutSpeed = CARD_CONFIG.flyOutSpeed ?? 2.2;
    const smoothAlpha = reducedMotion ? 1.0 : 1 - Math.exp(-flyOutSpeed * dt);
    const isPortrait = Boolean(camera && camera.aspect < 0.88);
    const portraitCardBoost = isPortrait ? 1.38 : 1.0;

    for (let i = 0; i < this.cards.length; i++) {
      const card = this.cards[i];
      const isSelected = isPhoto && i === this.activeIndex && photoSnowFade > 0.05;
      const activeScatterPos = isPortrait ? card.scatterPosPortrait : card.scatterPos;
      const activeScatterQuat = isPortrait ? card.scatterQuatPortrait : card.scatterQuat;

      if (isSelected) {
        // Selected card is presented by the central interactive 3D PolaroidCardOverlay; hide the flat 3D plane cleanly
        card.group.position.copy(this._tempLocalTarget);
        card.group.quaternion.copy(this._tempTargetLocalQuat);
        card.group.scale.setScalar(0.001);
        card.group.visible = false;
      } else {
        if (reducedMotion) {
          card.group.position.copy(activeScatterPos);
          card.group.quaternion.copy(activeScatterQuat);
          const targetScale = (isPhoto ? 0.76 : 1.05) * portraitCardBoost;
          card.group.scale.setScalar(targetScale);
          card.group.visible = cardOpacity > 0.01 && progress > 0.01;
        } else {
          this._tempVec.lerpVectors(card.treePos, activeScatterPos, progress);
          const bob = Math.sin(elapsedTime * 1.05 + card.phase) * (0.14 * progress);
          this._tempVec.y += bob;

          card.group.position.lerp(this._tempVec, smoothAlpha);

          this._tempQuat.copy(card.treeQuat).slerp(activeScatterQuat, progress);
          if (progress > 0.05) {
            this._tempEuler.set(
              Math.sin(elapsedTime * 0.6 + card.phase) * 0.08 * progress,
              Math.sin(elapsedTime * card.spinSpeed + card.phase) * 0.35 * progress,
              Math.cos(elapsedTime * 0.5 + card.phase) * 0.05 * progress
            );
            this._tempSwayQuat.setFromEuler(this._tempEuler);
            this._tempQuat.multiply(this._tempSwayQuat);
          }
          card.group.quaternion.slerp(this._tempQuat, smoothAlpha);

          // Shrink cleanly to 0 scale & 0 opacity over 0.0-0.6s into SNOW (and hidden at 0 in TREE)
          const baseScale = 1.05 * portraitCardBoost * progress * photoSnowFade;
          const targetScale = isPhoto ? baseScale * 0.72 : baseScale;
          const s =
            photoSnowFade < 0.99
              ? targetScale
              : card.group.scale.x + (targetScale - card.group.scale.x) * smoothAlpha;
          card.group.scale.setScalar(Math.max(0.0005, s));
          card.group.visible = s > 0.02 && cardOpacity > 0.01;
        }
      }
    }
  }
}
