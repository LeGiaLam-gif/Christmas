/**
 * Cấu hình toàn cục cho trải nghiệm Cây Thông Giáng Sinh 3D tương tác bằng cử chỉ tay.
 */

export const BLOOM_LAYER = 1;

export const APP_STATES = Object.freeze({
  FROST: 'FROST',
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
  // Tiêu đề chính trên màn TREE (Playfair Display)
  title: 'Merry Christmas',
  // Dòng phụ dưới tiêu đề màn TREE
  subtitle: 'A LITTLE WINTER GIFT FOR YOU',
  // Dòng gợi ý phía dưới cây trên màn TREE
  clickHint: 'Click the tree to unwrap the magic',
  // Nút chuyển sang cảnh cuối hiện ở đáy màn hình EXPLODE sau khi đã xem >= 1 ảnh
  continueFinalHint: 'Continue to the final scene',
  // Dòng gợi ý đóng ảnh khi đang phóng to ảnh (PHOTO) trên máy tính và cảm ứng
  photoCloseHint: 'Click anywhere to close',
  photoCloseHintTouch: 'Tap anywhere to close',
  // Nhãn & tooltip cho nút xem lại từ đầu ("↺") ở góc dưới trái cảnh SNOW
  replayLabel: 'Xem lại từ đầu',
  // Lời nhắn 2 dòng góc trên trái ở cảnh SNOW (hiện dần ở giai đoạn 2.2-3.0s)
  storyLines: ["Next time, let's watch", 'the snow fall together.'],
  // Dòng phụ nhỏ dưới vạch mảnh ở cảnh SNOW
  storySubline: 'MERRY CHRISTMAS',
};

export const AUDIO_CONFIG = {
  // Đường dẫn nhạc nền tùy chọn (nếu chưa có file, nút âm thanh tự ẩn; không tự phát khi mở trang)
  bgmUrl: '/public/audio/bgm.mp3',
  // Nhạc hộp nhạc tùy chọn phát tăng dần âm lượng khi chạm/lau sương ở màn FROST
  musicBoxUrl: '/public/audio/music-box.mp3',
  volume: 0.45,
};

/**
 * Cấu hình màn mở đầu FROST ("cửa kính đọng sương") phủ lên cảnh TREE đang chạy thật.
 * Mọi văn bản và thông số lau/tự tan đều chỉnh tập trung tại đây.
 */
export const frost = {
  // Bật/tắt màn mở đầu đọng sương trước cảnh TREE
  enabled: true,
  // Chỉ chiếu 1 lần trong cùng phiên duyệt web (sessionStorage); tab mới sẽ chiếu lại
  showOnce: true,
  // Số giây không thao tác trước khi lớp sương tự tan (0 = KHÔNG BAO GIỜ tự biến mất; >0 = tự tan sau N giây)
  autoClearDelay: 0,
  // Cho phép chạm/click 1 điểm hoặc Enter/Space tan nhanh (false = bắt buộc phải kéo/gạt lau sương)
  tapToClear: false,
  // Cho phép bỏ qua bằng nút "Skip" và phím Esc (false = ẩn nút Skip & khóa Esc, bắt buộc gạt lau đủ ngưỡng)
  allowSkip: false,
  // Bán kính cọ lau sương tính theo tỉ lệ cạnh ngắn màn hình (0.09 = 9%; tăng lên 0.12–0.15 để lau nhanh hơn)
  brushRadius: 0.09,
  // Tỉ lệ diện tích đã lau tối thiểu để mở vào màn hình chính (0.75 = phải gạt bỏ trên 75% lớp sương)
  clearThreshold: 0.75,
  // Độ dày / mờ đục của lớp họa tiết sương băng (0.45 = mỏng; 0.72 = dày mờ rõ; tối đa 0.95)
  opacity: 0.72,
  // Độ nhòe quang học (blur) của cảnh 3D phía sau mặt kính sương (1.0 = vừa; 1.45 = nhòe sâu hơn; 0.5–2.2)
  blurStrength: 1.45,
  // Phương pháp dựng sương: "A" (ShaderPass hậu kỳ blur 2 lượt thật) hoặc "B" (canvas 2D xếp chồng)
  method: 'A',
  // Dòng chữ chính màu trắng băng giữa màn hình khi mở trang (mờ dần hết ở ~25% đã lau)
  headline: "It's a quiet winter night outside...",
  // Dòng gợi ý bên dưới
  prompt: 'Swipe to clear the frost',
  // Nhãn nút bỏ qua nhỏ ở góc dưới phải (chỉ hiện khi allowSkip: true)
  skipLabel: 'Skip',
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

/**
 * Cấu hình tấm thiệp Polaroid 3D trung tâm ở trạng thái PHOTO (lật 180°, nhạc hộp Silent Night, nhập lời chúc).
 */
export const CARD_CONFIG = {
  // Chỉ số thẻ mặc định khi mở bằng phím 3 (6 = "Golden Ribbons" • DEC 19)
  defaultPhotoIndex: 6,
  // Bật bức tranh rừng thông mùa đông trên nền tuyết trắng + bầu trời tím than + bokeh vàng 3D chuyển động
  useLiveWinterArt: true,
  // Tự động phát bản nhạc hộp Silent Night (Web Audio API) khi mở thiệp
  autoPlayMusicBox: true,
  // Lời chúc Giáng Sinh trữ tình mặc định trên mặt sau tấm thiệp
  defaultWish:
    'Giữa đêm đông lặng lẽ ánh sao và tuyết rơi khe khẽ,\nchúc bạn một mùa Giáng Sinh thật ấm áp, an yên\nvà luôn giữ trọn những khoảnh khắc lấp lánh bên người thương.',
  // Chữ ký mặc định ở cuối mặt sau tấm thiệp
  defaultSignature: '— Gửi đến bạn một mùa đông thật dịu dàng',
};

export const COLORS = {
  // Nền xanh sâu màn chính TREE (gradient 3 điểm tâm sau cây -> giữa -> 4 góc, không dùng đen)
  bgNightCenter: 0x1b4452,
  bgNightMid: 0x132d47,
  bgNightEdge: 0x0a1528,

  // Nền xanh đêm mùa đông sâu cho cảnh SNOW
  bgSnowCenter: 0x18325c,
  bgSnowMid: 0x102246,
  bgSnowEdge: 0x09142b,

  fogNightDensity: 0.009,
  fogSnowDensity: 0.018,

  // Thân cây dạng hạt (#c8873a, #e0a85a, #8a5526)
  trunkAmber: 0xc8873a,
  trunkLightGold: 0xe0a85a,
  trunkDeepBronze: 0x8a5526,

  // Tán lá 8 tầng (#4fd8c0, #2fa896)
  foliageLight: 0x4fd8c0,
  foliageDeep: 0x2fa896,

  // Quả châu, khối vàng, dải xoắn & sao đỉnh
  baubleRed: 0xc4141f,
  baubleGold: 0xc9970f,
  giftGold: 0xc9970f,
  ribbonGold: 0xffd85a,
  starPaleGold: 0xfff0b8,
  starHaloGold: 0xffe28a,

  // Nền tuyết có khối: mặt sáng #dce6f5, phần khuất xanh tím #3a4a6b, quầng vàng ấm quanh gốc
  snowLit: 0xdce6f5,
  snowShadow: 0x3a4a6b,
  snowWarmGlow: 0xffd9a0,
  giftBurgundy: 0x7a1626,
  giftBurgundyDeep: 0x651220,
  giftCream: 0xe6dac4,
  giftRibbonGold: 0xd9a938,

  // Khung ảnh Polaroid (không bloom)
  polaroidFrame: 0xd8d8d8,
  polaroidPhotoTint: 0xd6d6d6,

  // Thành phần cảnh SNOW: làng xa & cô gái hạt vàng kem
  houseBodyRed: 0x3a2c38,
  houseRoofSnow: 0xdce6f5,
  houseWindowGlow: 0xffd56e,
  girlCream: 0xfff5db,
  girlGold: 0xf4d284,
  girlWarmAmber: 0xdba952,
};

export const BLOOM_CONFIG = {
  strength: 0.6,
  radius: 0.5,
  threshold: 0.0,
};

/**
 * Cấu hình nhịp thở ánh sáng đồng bộ cho ngôi sao đỉnh cây và PointLight #FFBE76 sát gốc cây.
 * Tự động tắt khi trình duyệt bật `prefers-reduced-motion: reduce`.
 */
export const light = {
  // Bật/tắt hiệu ứng nhịp thở ánh sáng (true = dao động êm hình sin; false = giữ nguyên độ sáng)
  breathing: true,
  // Chu kỳ một nhịp thở ánh sáng (giây; mặc định 3.8 giây)
  breathPeriod: 3.8,
  // Biên độ dao động cường độ sáng quanh mức gốc (0.15 = dao động ±15%)
  breathAmount: 0.15,
};

export const TRANSITION_CONFIG = {
  defaultDuration: 1.5,
  photoDuration: 1.25,
  // Chuỗi chuyển cảnh điện ảnh sang SNOW trong 3.0 giây (easeInOutCubic theo 4 giai đoạn)
  snowDuration: 3.0,
};

/**
 * Cấu hình tỉ lệ cây / không gian mặc định và hiệu ứng phóng to / thu nhỏ ở màn chính TREE (UI 1).
 * Mẹo chỉnh nhanh:
 *   - Muốn CÂY TO HƠN mặc định: tăng `defaultZoom` (VD: 1.0 -> 1.15) hoặc nới vùng `safeTopPct` / `safeBottomPct`.
 *   - Muốn KHÔNG GIAN RỘNG HƠN mặc định: giảm `defaultZoom` (VD: 1.0 -> 0.85) hoặc thu hẹp vùng `safeTopPct` / `safeBottomPct`.
 */
export const treeView = {
  // Tỉ lệ phóng mặc định trên màn TREE (1.0 = vừa khít cả sao, vòng ngoài 2.15R & đáy đá; >1.0 = phóng to hơn)
  defaultZoom: 1.35,
  // Mức thu nhỏ tối đa khi cuộn chuột xuống hoặc chụm 2 ngón (thấy nhiều bầu trời sao & không gian hơn)
  minZoom: 0.65,
  // Mức phóng to tối đa khi cuộn chuột lên hoặc tách 2 ngón (quan sát gần tán lá, quả châu & hộp quà)
  maxZoom: 1.85,
  // Độ nhạy khi lăn con lăn chuột / trackpad để phóng to, thu nhỏ
  wheelSensitivity: 0.0011,
  // Độ mượt khi camera nội suy mức zoom (6–10 là êm dịu, không bị giật)
  zoomSmoothness: 7.5,
  // Giới hạn trên của vùng 3D trên màn TREE (0.26 = hạ cụm cây+đảo ~4% so với 0.22; sao luôn cách dòng phụ >=24px)
  safeTopPct: 0.26,
  // Giới hạn dưới của vùng 3D trên màn TREE (0.86 = hạ ~4% nhưng vẫn cách an toàn phía trên dòng gợi ý)
  safeBottomPct: 0.86,
  // Lề ngang an toàn mỗi bên trái/phải (0.05 = chừa tối thiểu 5% mỗi mép)
  safeSidePct: 0.05,
  // Góc nhìn chúc xuống mục tiêu sau khi xoay đủ số vòng (trạng thái chuẩn hiện tại: 15°, zoom 1.0x)
  cameraPitchDeg: 15.0,
  // Góc nhìn mặc định lúc mới mở trang (góc thấp ~2.5° ngang mép tuyết, 2 vòng sáng cắt qua khối đá gai góc)
  initialPitchDeg: 2.5,
  // Mức phóng mặc định lúc mới mở trang (nhích gần nhẹ để nổi bật khối đá & cây trước khi chuyển về defaultZoom)
  initialZoom: 1.5,
  // Số vòng xoay trọn 360° trong màn TREE trước khi tự động đổi góc nhìn mượt về (cameraPitchDeg, defaultZoom); 0 = tắt
  autoSwitchAfterTurns: 0.05,
  // Thời lượng chuyển góc nhìn mượt mà (giây, nội suy easeInOutCubic) sau khi đủ số vòng xoay
  autoSwitchDuration: 2.8,
  // Góc ngước nhìn thấp nhất khi kéo chuột lên (độ âm = nhìn từ dưới đáy đảo & bụi đáy nhìn lên cây)
  minPitchDeg: -28.0,
  // Góc nhìn chúc cao nhất khi kéo chuột xuống (độ dương = nhìn từ trên cao xuống mặt tuyết & vòng sáng)
  maxPitchDeg: 58.0,
  // Độ nhạy đổi góc cao độ khi kéo chuột / ngón tay theo chiều dọc (độ trên mỗi pixel kéo)
  dragPitchSensitivity: 0.24,
  // Góc nghiêng lên/xuống mượt khi chỉ di chuyển chuột trên màn hình mà chưa bấm kéo (0 = tắt, chỉ đổi góc khi bấm kéo)
  hoverPitchDeg: 0,
  // Độ mượt khi camera nội suy góc nhìn lên/xuống (5–9 là êm dịu)
  pitchSmoothness: 6.5,
  // Góc mở ống kính dọc FOV (độ; tăng = không gian có chiều sâu rộng hơn, giảm = cảm giác gần hơn)
  fov: 44,
};

/**
 * Thông số hình học và mật độ hạt của cây thông (nguồn dữ liệu duy nhất cho tán, thân, quả châu, dải xoắn).
 * Mẹo chỉnh nhanh độ dài tán:
 *   - Muốn tán NGẮN LẠI (lộ thân nhiều hơn): TĂNG `foliageBottomY` (VD: -2.68 -> -2.40 hoặc -2.10)
 *   - Muốn tán DÀI RA (phủ sát tuyết hơn): GIẢM `foliageBottomY` (VD: -2.68 -> -2.95 hoặc -3.10)
 *   (Mặt gò tuyết tại gốc nằm ở y = -3.56; quả châu, khối vàng và dải xoắn sẽ tự tính lại theo tán.)
 */
export const tree = {
  // Cao độ Y của đỉnh tán lá (giữ nguyên ngay dưới ngôi sao đỉnh; tăng = cây cao lên, giảm = cây thấp xuống)
  topY: 3.08,
  // Cao độ Y của đáy tán lá (tăng = tán ngắn lại & lộ thân nhiều hơn; giảm = tán dài xuống sát tuyết)
  foliageBottomY: -2.68,
  // Bán kính đáy tán lá (tăng = tán phình rộng hơn; giảm = tán thon gọn hơn)
  baseRadius: 3.24,
  // Tổng số hạt tạo nên tán lá 8 tầng (tăng = lá dày hơn nhưng tốn GPU hơn; khuyến nghị 15000–28000)
  leafCount: 24000,
  // Hệ số tăng mật độ hạt ở 1/3 đáy tán lá (1.0 = phân bố đều; tăng lên 2.0–3.5 giúp đáy tán đầy đặn hơn)
  bottomDensity: 3.0,
  // Độ sáng / độ rõ lõi thân cây xuyên qua tán lá (giá trị cũ: 0.44 -> giảm 40% còn 60% = 0.264)
  trunkOpacity: 0.264,
};

export const TREE_CONFIG = {
  trunkCount: 7400,
  foliageCount: tree.leafCount,
  foliageTiers: 8,

  trunkBottomY: -3.68,
  trunkTopY: tree.topY - 0.02,
  foliageBottomY: tree.foliageBottomY,
  foliageTopY: tree.topY,
  baseRadius: tree.baseRadius,
  trunkBaseRadiusRatio: 0.07,
  trunkTopRadiusRatio: 0.01,

  redBaubleCount: 95,
  goldBaubleCount: 75,
  goldCubeCount: 35,
  ribbonTurns: 4.5,
  ribbonTopRadius: 0.008,
  ribbonBottomRadius: 0.025,

  scatterRadius: 9.8,
};

export const STARFIELD_CONFIG = {
  count: 100,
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
  // Tỉ lệ thu nhỏ nhẹ của cụm đảo + cây ở cảnh SNOW trên màn ngang
  treeScaleInSnow: 0.84,
  // Độ lệch tâm sang phải ở màn ngang: 0.50 + 0.22 = 72% chiều ngang màn hình
  treeViewportShiftRatio: 0.22,
  // Độ trễ hiện lời nhắn góc trên trái (giây)
  messageDelaySeconds: 2.0,
};

/**
 * Cờ bật/tắt và cấu hình chi tiết cho nền tuyết & shader tô sáng mặt đảo.
 */
export const snow = {
  // Bật/tắt hàng dấu chân nhỏ mờ (dự phòng cấu hình)
  footprints: true,
  // Bật/tắt 5 hộp quà nhỏ trên đảo tuyết
  gifts: true,
  // Số lượng điểm lấp lánh nhỏ sáng tắt chậm lệch pha trên mặt đảo tuyết
  sparkleCount: 150,
  // Chiều cao đèn ảo trên trục cây so với tâm mặt đảo (tính theo bội số bán kính tán R; mặc định 0.55R)
  lightHeight: 0.3,
  // Tầm lan của ánh vàng ấm #FFBE76 từ gốc cây phủ quanh cụm hộp quà (tính theo bội số R; viền ngoài vẫn giữ xanh lạnh)
  lightRange: 1.46,
  // Cường độ ánh vàng ấm #FFBE76 hắt xuống mặt tuyết trung tâm & vùng hộp quà (1.0 = chuẩn; 0 = tắt ánh ấm)
  warmGlow: 1.0,
  // Hệ số độ cao gợn sóng mặt tuyết (đã giảm 50% từ 1.0 -> 0.5 để mặt tuyết thoải mượt, không có hố sâu)
  bumpHeight: 1.0,
  // Độ đậm bóng đổ mềm từ 16 bước dò gò tuyết (đã giảm 50% từ 0.85 -> 0.425, bóng xanh dịu #7f9bc8)
  shadowStrength: 1.0,
  // Độ tương phản sáng/tối quanh ngưỡng smoothstep(0.05, 0.6) (1.0 = chuẩn; >1 gắt hơn; <1 dịu hơn)
  contrast: 1.0,
  // Cường độ các điểm tuyết lấp lánh nhỏ (sáng mạnh ở mặt được chiếu, gần tắt trong bóng)
  sparkle: 1.0,
};

/**
 * Cấu hình thẩm mĩ cho vòng sáng vàng hộp nhạc và khối đá đáy đảo gồ ghề gai góc (màn TREE).
 */
export const islandStyle = {
  // Độ gồ ghề, gai góc và cắt cạnh của khối đá phía dưới đảo (0.7 = dịu; 1.15 = gai góc sắc nét; 1.4 = rất gắt)
  rockRoughness: 1.18,
  // Độ sâu kéo nhọn của các chóp đá đáy đảo (1.0 = chuẩn; 1.12 = thon nhọn có chiều sâu hơn)
  rockDepthScale: 1.12,
  // Bán kính vòng sáng trong (bội số của bán kính tán R; 1.84R ôm gọn ngay ngoài viền tuyết)
  innerRingRadius: 1.84,
  // Bán kính vòng sáng ngoài (bội số của bán kính tán R; 2.26R tạo khoảng cách thanh thoát giữa 2 vòng)
  outerRingRadius: 2.26,
  // Cường độ ánh sáng & vầng hào quang vàng mềm của 2 vòng sáng (0.7–1.3)
  ringGlow: 1.0,
  // Tổng số hạt bụi sao vàng siêu mịn & đốm sao 4 cánh trôi ngược chiều quanh 2 vòng sáng
  ringDustCount: 380,
};

export const SNOW_CONFIG = {
  groundY: -3.90,
  moundRadius: 24.0,
  groundParticleCount: 5500,
  groundSparkleCount: snow.sparkleCount,

  farCount: 500,
  midCount: 250,
  nearCount: 40,
  volumeWidth: 28,
  topY: 7.4,
};

export const VILLAGE_CONFIG = {
  // Số ngôi nhà xa trên đồi tuyết (6-8 ngôi nhà)
  houseCount: 7,
  // Số cây thông nhỏ rải trên đồi xa
  pineCount: 34,
};

export const SILHOUETTE_CONFIG = {
  // Đường dẫn ảnh PNG nền trong suốt để lấy mẫu điểm ảnh tạo cô gái hạt
  imageUrl: '/public/silhouette.png',
  // Tổng số hạt vàng kem tạo hình cô gái quay nhìn cây
  particleCount: 5200,
};
