/**
 * Global configuration for the Particle Christmas Tree experience:
 * - Inner amber-orange particle trunk + 8-tier scalloped teal particle foliage
 * - 170 red/gold baubles + 35 golden cubes + single tapered spiral ribbon + elongated diamond topper
 * - Sculpted low snow mound (mesh + 8,000 surface particles + warm base glow + glints)
 * - 3-layer gentle falling snow (500 far / 250 mid / 40 near) respecting prefers-reduced-motion
 * - Selective bloom strictly on topper star & spiral ribbon (strength 0.6, radius 0.5)
 * - 1.5s easeInOutCubic FSM transitions (TREE, EXPLODE, PHOTO, SNOW) + MediaPipe hand gestures
 */

export const BLOOM_LAYER = 1;

export const APP_STATES = Object.freeze({
  TREE: 'TREE',
  EXPLODE: 'EXPLODE',
  PHOTO: 'PHOTO',
  SNOW: 'SNOW',
});

export const GESTURES = Object.freeze({
  NONE: 'NONE',
  OPEN_PALM: 'OPEN_PALM',
  PINCH: 'PINCH',
  FIST: 'FIST',
  PEACE: 'PEACE',
});

export const PERSONALIZATION = {
  title: 'Merry Christmas',
  recipientName: 'MY DEAREST',
  year: '2025',
  storyMessage: 'Next time, come watch the snow with me.',
  senderSignature: '— Always Yours',
};

export const PHOTO_ITEMS = [
  { url: '/public/photos/1.jpg', caption: 'First Snowfall', theme: 'aurora', date: 'Dec 01' },
  { url: '/public/photos/2.jpg', caption: 'Warm Cocoa Night', theme: 'cocoa', date: 'Dec 05' },
  { url: '/public/photos/3.jpg', caption: 'Starlit Pines', theme: 'forest', date: 'Dec 09' },
  { url: '/public/photos/4.jpg', caption: 'Lanterns by the Lake', theme: 'lanterns', date: 'Dec 12' },
  { url: '/public/photos/5.jpg', caption: 'Midnight Walk', theme: 'moon', date: 'Dec 15' },
  { url: '/public/photos/6.jpg', caption: 'Cabin Glow', theme: 'cabin', date: 'Dec 17' },
  { url: '/public/photos/7.jpg', caption: 'Golden Ribbons', theme: 'bokeh', date: 'Dec 19' },
  { url: '/public/photos/8.jpg', caption: 'Under the Aurora', theme: 'aurora2', date: 'Dec 21' },
  { url: '/public/photos/9.jpg', caption: 'Winter Constellations', theme: 'stars', date: 'Dec 23' },
  { url: '/public/photos/10.jpg', caption: 'Christmas Eve Wish', theme: 'tree', date: 'Dec 25' },
];

export const COLORS = {
  // Radial background: #0c2a30 (center) -> #020708 (edge)
  bgNightCenter: 0x0c2a30,
  bgNightEdge: 0x020708,

  // Deep midnight winter blue for SNOW state
  bgSnowCenter: 0x10245c,
  bgSnowEdge: 0x06102e,

  fogNightDensity: 0.014,
  fogSnowDensity: 0.02,

  // Stage 1: Particle trunk (#c8873a, #e0a85a, #8a5526)
  trunkAmber: 0xc8873a,
  trunkLightGold: 0xe0a85a,
  trunkDeepBronze: 0x8a5526,

  // Stage 1: 8-tier scalloped foliage (#4fd8c0, #2fa896)
  foliageLight: 0x4fd8c0,
  foliageDeep: 0x2fa896,

  // Stage 2: Ornaments, single spiral ribbon & pale-gold diamond star
  baubleRed: 0xc4141f,
  baubleGold: 0xc9970f,
  giftGold: 0xc9970f,
  ribbonGold: 0xffd85a,
  starPaleGold: 0xfff0b8,
  starHaloGold: 0xffe28a,

  // Stage 3: Snow mound (#c9d8ea near base -> #122a36 outer edge) + warm base glow (#ffd9a0)
  snowNearBase: 0xc9d8ea,
  snowOuterEdge: 0x122a36,
  snowWarmGlow: 0xffd9a0,

  // Polaroids (non-bloom, crisp luminance)
  polaroidFrame: 0xd8d8d8,
  polaroidPhotoTint: 0xd6d6d6,

  // Snow story accents
  houseBodyRed: 0xc83737,
  houseRoofSnow: 0xe6effc,
  houseWindowGlow: 0xffcf66,
  silhouettePink: 0xe07ad4,
  silhouettePurple: 0xa46ef0,
};

export const BLOOM_CONFIG = {
  strength: 0.6,
  radius: 0.5,
  threshold: 0.0, // Selective bloom strictly on BLOOM_LAYER (topper star + spiral ribbon)
};

export const TRANSITION_CONFIG = {
  defaultDuration: 1.5,
  photoDuration: 1.5,
  snowDuration: 1.5,
};

export const TREE_CONFIG = {
  // Stage 1 counts & geometry
  trunkCount: 7400,          // Within 6,000–8,000
  foliageCount: 15000,       // 15,000 fine 1–2 px particles
  foliageTiers: 8,           // 8 scalloped evergreen tiers

  // Vertical layout: snow crest (-3.56) -> flared exposed trunk -> foliage (-1.98..+3.08) -> star tip (+3.66)
  trunkBottomY: -3.68,       // Flared roots sink smoothly into snow mound crest (-3.56)
  trunkTopY: 3.06,           // Runs continuously up to just beneath topper star
  foliageBottomY: -1.98,     // Lifted generously above snow (-3.56) so flared trunk base stays clearly visible
  foliageTopY: 3.08,         // Clean headroom beneath title & subtitle
  baseRadius: 3.00,          // Foliage base width = 6.00 (~36% viewport width on landscape)
  trunkBaseRadiusRatio: 0.07,// 7% of foliage base width (= 0.420)
  trunkTopRadiusRatio: 0.01, // 1% of foliage base width (= 0.060)

  // Stage 2 ornaments & single tapered ribbon
  redBaubleCount: 95,        // 95 + 75 = 170 baubles in lower 3/4
  goldBaubleCount: 75,
  goldCubeCount: 35,         // 35 small golden cubes mostly in lower half
  ribbonTurns: 4.5,          // ~4.5 smooth continuous turns
  ribbonTopRadius: 0.008,    // Delicate thin thread near apex
  ribbonBottomRadius: 0.025, // Progressively thicker toward base without overpowering pine tips

  scatterRadius: 9.8,
};

export const STARFIELD_CONFIG = {
  count: 100, // ~100 stationary background stars
};

export const HAND_CONFIG = {
  emaAlpha: 0.22,
  debounceFrames: 8,
  pinchEnterRatio: 0.30,
  pinchExitRatio: 0.45,
  lostHandTimeoutSeconds: 5.0,
  panRotYScale: Math.PI * 1.6,
  panRotXScale: 0.55,
  modelAssetPath:
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  wasmLocalPath: './node_modules/@mediapipe/tasks-vision/wasm',
  wasmCdnPath:
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm',
};

export const SNOW_TIMELINE = {
  treeScaleInSnow: 0.85,
  treeViewportShiftRatio: 0.24,
  messageDelaySeconds: 3.0,
  wordDelaySeconds: 0.24,
  signatureExtraDelay: 0.55,
};

export const SNOW_CONFIG = {
  // Stage 3: Snow mound mesh + 8,000 surface particles + slow surface sparkles
  groundY: -3.90,            // Mound crest at (0,0) = -3.90 + 0.34 = -3.56
  moundRadius: 11.4,
  groundParticleCount: 8000,
  groundSparkleCount: 56,

  // Stage 4: 3 depth layers of falling snow (500 far + 250 mid + 40 near = 790)
  farCount: 500,
  midCount: 250,
  nearCount: 40,
  volumeWidth: 26,
  topY: 7.4,
};

export const FLOATING_HOUSES_CONFIG = {
  count: 4,
};

export const SILHOUETTE_CONFIG = {
  particleCount: 5500,
  glbUrl: null,
  position: { x: -2.6, y: -1.35, z: -2.4 },
};
