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
  // Tiêu đề chính trên màn TREE (font Belinda đồng bộ toàn dự án)
  title: 'Merry Christmas',
  // Dòng phụ dưới tiêu đề màn TREE
  subtitle: 'A little winter gift for you',
  // Dòng gợi ý phía dưới cây trên màn TREE
  clickHint: 'Click the tree to unwrap the magic',
  // Nút chuyển sang cảnh cuối hiện ở đáy màn hình EXPLODE (giao diện 3) sau khi đã xem >= 1 ảnh
  continueFinalHint: 'Continue to the final scene',
  continueFinalHintTouch: 'Swipe right or tap for final scene',
  // Dòng gợi ý đóng ảnh khi đang phóng to ảnh (PHOTO) trên máy tính và cảm ứng
  photoCloseHint: 'Click anywhere to close',
  photoCloseHintTouch: 'Tap anywhere to close',
  // Nhãn & tooltip cho nút xem lại từ đầu ("↺") ở góc dưới trái cảnh SNOW (giao diện 4)
  replayLabel: 'Xem lại từ đầu',
  // Lời nhắn vẽ bằng hạt ở cột trái trong cảnh SNOW (giao diện 4) trên máy tính — đúng bố cục 10 dòng theo ảnh mẫu
  storyLines: [
    'I hope that',
    'next Christmas,',
    'we’ll get to share',
    'those little moments',
    'together,',
    'creating memories',
    'of our own',
    'instead of',
    'sending wishes',
    'from afar.',
  ],
  // Lời nhắn vẽ bằng hạt trải ngang căn giữa phía trên 2 chủ thể (cô gái & cây thông) riêng cho màn hình điện thoại dọc
  storyLinesMobile: [
    'I hope that next Christmas, we’ll get to share',
    'those little moments together, creating memories',
    'of our own instead of sending wishes from afar.',
  ],
  // Dòng phụ dưới lời nhắn ở cảnh SNOW (kèm ngôi sao 4 cánh lấp lánh)
  storySubline: 'Merry Christmas',
  // Chữ ký dưới dòng phụ ở cảnh SNOW (kèm nét uốn bụi vàng bên dưới)
  storySignature: '— DQN —',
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
  // Hệ số nhân bán kính cọ lau sương trên điện thoại màn dọc (màn cao & hẹp nên cọ to hơn ~38% giúp vuốt ngón tay vừa vặn)
  mobileBrushScale: 1.38,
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
  {
    number: '01',
    url: '/photos/01_A_Little_Warmth_for_dqn.jpg',
    caption: 'A Little Warmth, just for dqn',
    theme: 'aurora',
    date: '01 / 07',
    wish:
      'May the winter winds remind you\n' +
      'to cherish the little warmth around you,\n' +
      'and may even the coldest days\n' +
      'leave you with something lovely to remember.',
  },
  {
    number: '02',
    url: '/photos/02_Wherever_You_Are.jpg',
    caption: "Wherever You Are, You'll Find Me Here",
    theme: 'cocoa',
    date: '02 / 07',
    wish:
      "Sometimes, there needn't be a special reason\n" +
      'to reach out or start a conversation.\n\n' +
      "Whether it's a little story, a passing thought,\n" +
      "or simply a moment you'd like to share,\n" +
      'you know where to find me.',
  },
  {
    number: '03',
    url: '/photos/03_Moments_of_Stillness.jpg',
    caption: 'May Life Grant You Moments of Stillness',
    theme: 'forest',
    date: '03 / 07',
    wish:
      'Amid all the things that keep you busy,\n' +
      'I hope you find a little time for yourself.\n\n' +
      'To slow down, take a deep breath,\n' +
      'and let the world pass by for a while.\n' +
      'Not every moment needs to be spent in a hurry.',
  },
  {
    number: '04',
    url: '/photos/04_May_Joy_Find_You.jpg',
    caption: 'May Joy Find You When You Least Expect It',
    theme: 'lanterns',
    date: '04 / 07',
    wish:
      'May this winter bring you little surprises,\n' +
      'unexpected moments of happiness,\n' +
      'and reasons to smile when you least expect them.\n\n' +
      "Sometimes, it's the smallest things\n" +
      'that make an ordinary day worth remembering.',
  },
  {
    number: '05',
    url: '/photos/05_May_the_Days_Ahead_Be_Kinder.jpg',
    caption: 'May the Days Ahead Be Kinder to You',
    theme: 'moon',
    date: '05 / 07',
    wish:
      'May the days ahead be gentle with you,\n' +
      'and may whatever weighs on your heart\n' +
      'grow lighter with time.\n\n' +
      'Even when winter settles around you,\n' +
      "I hope there's always a little sunshine\n" +
      'somewhere within.',
  },
  {
    number: '06',
    url: '/photos/06_If_the_World_Grows_Heavy.jpg',
    caption: 'If Ever the World Grows Too Heavy',
    theme: 'cabin',
    date: '06 / 07',
    wish:
      'Not every burden needs an answer,\n' +
      'and not every difficult day needs advice.\n\n' +
      'Sometimes, all we need is someone\n' +
      'willing to listen without asking too much.\n\n' +
      'So, if the world ever feels a little too heavy,\n' +
      "you don't have to carry it all alone. And remember, I'll always be here, a little something for you to lean on.",
  },
  {
    number: '07',
    url: '/photos/07_May_We_Meet_One_Day.jpg',
    caption: 'Perhaps, One Day, Time Will Be Kind Enough to Let Us Meet',
    theme: 'bokeh',
    date: '07 / 07',
    wish:
      'Merry Christmas!\n\n' +
      'Perhaps, on some unhurried winter day,\n' +
      "we'll find ourselves sitting over a warm cup of coffee,\n" +
      'with nowhere in particular to be.\n\n' +
      'Just a little music, a few passing stories,\n' +
      'and conversations that need neither a beginning\n' +
      'nor an ending.\n\n' +
      "It would be lovely, wouldn't it?",
  },
];

/**
 * Cấu hình tấm thiệp Polaroid 3D trung tâm ở trạng thái PHOTO (lật 180°, nhập lời chúc & chữ ký).
 */
export const CARD_CONFIG = {
  // Chỉ số thẻ mặc định khi mở bằng phím 3 (0 = thẻ 01 "A Little Warmth, just for dqn")
  defaultPhotoIndex: 0,
  // Kích thước tấm thẻ khi bấm mở lên giữa màn hình:
  //   - scale: hệ số phóng to/thu nhỏ nhanh toàn bộ tấm thẻ (1.0 = chuẩn; 1.15 = to hơn 15%; 0.85 = nhỏ hơn 15%)
  //   - maxWidthPx: chiều rộng tối đa trên màn hình lớn (px; mặc định 396)
  //   - maxViewportWidthPct: giới hạn chiều rộng tối đa theo % màn hình (hữu ích trên điện thoại; mặc định 88)
  //   - maxViewportHeightPct: giới hạn chiều cao tối đa theo % màn hình để không bị tràn dọc (mặc định 78)
  //   - aspectRatio: tỉ lệ rộng / cao của tấm thẻ (mặc định '370 / 478')
  scale: 1.3,
  maxWidthPx: 396,
  maxViewportWidthPct: 88,
  maxViewportHeightPct: 78,
  // Giới hạn chiều rộng & chiều cao tối đa riêng cho điện thoại (đảm bảo thẻ luôn vừa vặn trong khung hình, không bao giờ tràn mép)
  mobileMaxViewportWidthPct: 90,
  mobileMaxViewportHeightPct: 76,
  aspectRatio: '370 / 478',
  // Tốc độ bay ra của 7 tấm thẻ trong không gian EXPLODE (càng nhỏ bay càng chậm & êm; cũ: 7.2 -> mới: 2.2)
  flyOutSpeed: 2.2,
  // Thời gian tấm thẻ bay phóng từ vị trí bấm ra giữa màn hình khi mở thẻ (giây; mặc định 1.5s)
  flyOutDuration: 3.0,
  // Thời gian tự động lật ra mặt sau sau khi ấn mở tấm thẻ (giây; mặc định 3.0s; đặt 0 để tắt tự lật)
  autoFlipDelay: 3.0,
  // Bật bức tranh rừng thông vẽ sẵn (false = ưu tiên hiển thị trực tiếp ảnh thật của từng thẻ từ PHOTO_ITEMS)
  useLiveWinterArt: false,
  // Lời chúc dự phòng nếu thẻ chưa có nội dung riêng
  defaultWish: 'Merry Christmas!',
  // Chữ ký mặc định ở cuối mặt sau tấm thiệp (để trống nếu muốn hiển thị nguyên văn nội dung từng thẻ)
  defaultSignature: '',
};

/**
 * Cấu hình kiểu chữ (font) cho toàn bộ project và kích cỡ chữ bên trong tấm thẻ Polaroid.
 * Các font đã nạp sẵn bạn có thể đổi dùng ngay:
 *   - "'MTD Daytonia', 'Belinda', 'Great Vibes', 'Cormorant Garamond', cursive" (chữ viết tay Việt hóa — mặc định)
 *   - "'Belinda', 'Great Vibes', 'Cormorant Garamond', cursive" (chữ viết tay mềm mại)
 *   - "'Cormorant Garamond', serif" (chữ serif cổ điển sang trọng, hỗ trợ tiếng Việt đẹp)
 *   - "'Playfair Display', serif" (tiêu đề serif thanh lịch)
 *   - "'Great Vibes', cursive" (chữ ký nghệ thuật)
 *   - "'Montserrat', sans-serif" (chữ không chân hiện đại, dễ đọc)
 */
export const TYPOGRAPHY_CONFIG = {
  // Kiểu chữ áp dụng đồng bộ cho toàn bộ project (HUD, lời nhắn, nút bấm, khung ảnh 3D và tấm thẻ)
  fontFamily: "'MTD Daytonia', 'Belinda', 'Great Vibes', 'Cormorant Garamond', cursive",

  // Kích cỡ các thành phần chữ bên trong tấm thẻ Polaroid 3D & khung ảnh bay
  card: {
    // Tiêu đề mặt trước tấm thẻ (VD: "A Little Warmth, just for dqn")
    frontTitleSize: 'clamp(1.72rem, 3.7vmin, 2.24rem)',
    // Dòng số thứ tự / ngày ở mặt trước (VD: "No. 01 · 01 / 07")
    frontDateSize: '1.34rem',
    // Dòng tiêu đề nhỏ trên đầu mặt sau (VD: "Letter 01 / 07")
    backKickerSize: '1.44rem',
    // Tiêu đề bức thư ở mặt sau (VD: "01. A Little Warmth, just for dqn")
    backTitleSize: 'clamp(1.64rem, 3.5vmin, 2.08rem)',
    // Nội dung lời chúc chính ở mặt sau (to, rõ, phủ cân đối mặt sau tấm thẻ)
    backWishSize: 'clamp(1.52rem, 3.15vmin, 1.92rem)',
    // Giãn dòng của nội dung lời chúc ở mặt sau (1.3–1.5)
    backWishLineHeight: 1.36,
    // Chữ ký ở cuối mặt sau tấm thẻ
    backSignatureSize: 'clamp(1.45rem, 2.9vmin, 1.76rem)',
    // Cỡ chữ (px) tiêu đề in trên các khung Polaroid 3D bay trong không gian EXPLODE
    galleryCaptionPx: 34,
    // Cỡ chữ (px) số thứ tự in trên các khung Polaroid 3D bay trong không gian EXPLODE
    galleryDatePx: 24,
  },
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
  defaultDuration: 1.85,
  photoDuration: 1.75,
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
  // Tỉ lệ phóng mặc định riêng trên điện thoại màn dọc (tối ưu cho khung hình hẹp và cao để đảo tuyết & cây nổi trọn trong nền sao)
  mobileInitialZoom: 1.38,
  mobileDefaultZoom: 1.30,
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
  // Vùng an toàn dọc riêng cho điện thoại màn dọc (nâng nhẹ tâm cây lên giữa màn cao, cách thoáng dòng gợi ý & nút đáy)
  safeTopPctPortrait: 0.20,
  safeBottomPctPortrait: 0.80,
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
  // Tỉ lệ kích thước cây thông ở cảnh SNOW trên máy tính (tăng lên 1.06 để ngôi sao đỉnh nằm đúng tầm mắt ngước nhìn ~47° của cô gái)
  treeScaleInSnow: 1.06,
  // Tỉ lệ kích thước cây thông ở cảnh SNOW trên điện thoại (màn dọc) — cân đối với camera gần hơn trên màn cao
  treeScaleInSnowPortrait: 0.66,
  // Độ lệch tâm sang phải ở màn ngang: 0.50 + 0.185 = 68.5% chiều ngang (cân bằng khung hình trái/phải và giữ nguyên góc nhìn từ cô gái tới sao)
  treeViewportShiftRatio: 0.185,
  // Độ lệch tâm sang phải ở màn dọc (điện thoại): 0.50 + 0.162 = 66.2% chiều ngang -> cân đều cụm [cô gái + cây thông] đúng chính giữa màn hình dưới dòng chữ trải ngang
  treeViewportShiftRatioPortrait: 0.162,
  // Lề trái cột chữ hạt trên màn ngang (0.105 = 10.5% chiều ngang -> cân đều hai mép và kéo chữ lại gần cô gái hơn)
  textLeftPct: 0.105,
  // Vị trí lề trên & bề rộng trải ngang của khối chữ hạt căn giữa phía trên 2 chủ thể trên điện thoại màn dọc
  mobileTextTopPct: 0.066,
  mobileTextMaxWidthPct: 0.88,
  // Tịnh tiến cây thông tiến nhẹ về phía trước theo trục Z trong cảnh SNOW để cùng mặt phẳng tuyết với cô gái
  treeOffsetZInSnow: 0.52,
  // Thời gian các hạt tuyết & khí phân tán khắp màn hình tụ dần thành dòng chữ ở trang 4 (giây; mặc định 5.0s)
  textGatherDuration: 5.0,
  // Thời gian các hạt nhân vật cô gái 2D tụ dần lại ở trang 4 (giây; đặt bằng textGatherDuration = 5.0 để đồng bộ tuyệt đối với chữ)
  girlGatherDuration: 5.0,
  // Tổng số hạt cấu thành chữ viết bằng hạt, chữ ký và nét uốn bụi sao ở trang 4
  textParticleCount: 100000,
  // Độ trễ hiện nút điều khiển góc dưới trái (giây)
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
  // Đường dẫn ảnh PNG nền trong suốt (giữ tương thích cũ)
  imageUrl: '/silhouette.png',
  particleCount: 5200,
};

/**
 * Cấu hình riêng cho Actor 2D cô gái áo dài đội nón lá đứng nhìn cây thông ở trang 4 (SNOW).
 * Tách biệt hoàn toàn để dễ chỉnh vị trí, tỉ lệ, mật độ hạt hoặc điểm tiếp đất mà không ảnh hưởng trang.
 */
export const SNOW_GIRL_2D_CONFIG = {
  // Bật/tắt nhân vật cô gái ở trang 4
  enabled: true,
  // Ảnh mẫu tách hạt cô gái áo dài đội nón lá ngước nhìn cây thông
  imageUrl: '/snow-girl-aodai.jpg',
  // Tổng số hạt chính tạo hình cô gái, viền vàng phát sáng, nón lá, tà áo dài và bụi sao (110.000 hạt siêu mịn)
  particleCount: 110000,
  // Số lượng hạt bụi tuyết-vàng phát sáng tại điểm tiếp đất ngay dưới chân nhân vật
  groundDustCount: 5500,
  // Vị trí & chiều cao trên máy tính (ngang) — dịch sang phải đồng bộ với cây thông (+0.80) để giữ nguyên tia nhìn khớp thẳng đỉnh sao
  landscape: { x: -1.05, yOffset: -0.02, z: 1.05, height: 2.92 },
  // Vị trí & chiều cao trên điện thoại (dọc) — cân đều cặp [cô gái + cây thông] vào giữa khung hình dưới dòng chữ trải ngang, giữ nguyên góc ngước ~49° nhìn đỉnh sao
  portrait: { x: -1.56, yOffset: -0.02, z: 0.95, height: 2.34 },
  // Lật ngang nhân vật (false = quay mặt hướng sang phải nhìn cây thông)
  flipX: false,
  // Độ sáng/rõ tổng thể (0.0 – 1.2)
  opacity: 1.0,
  // Biên độ đung đưa nhẹ dải lụa tóc & tà áo dài sau theo gió tuyết (bàn chân luôn khóa chặt vào mặt tuyết)
  swayAmplitude: 0.022,
  // Tốc độ nhịp gió nhẹ
  swaySpeed: 1.15,
};

/**
 * Cấu hình nhạc nền (.mp3 / .m4a / .ogg) phát xuyên suốt trải nghiệm Giáng Sinh.
 * Mẹo chỉnh nhanh:
 *   - Chỉnh độ lớn chung: sửa `volume` (0.0 = tắt, 0.35 = dịu ấm vừa phải, 1.0 = tối đa).
 *   - Chỉnh độ lớn riêng từng cảnh: sửa các hệ số trong `sceneVolumeScale`.
 *   - Đổi bài hát: chép file .mp3 vào `public/sounds/` rồi cập nhật lại `url`.
 *   - Phím tắt `M` hoặc bấm nút loa ở góc màn hình để bật/tắt nhạc bất kỳ lúc nào.
 */
export const AUDIO_CONFIG = {
  // Bật/tắt toàn bộ hệ thống nhạc nền (false = tắt hẳn nhạc và ẩn nút loa)
  enabled: true,
  // Đường dẫn tới file nhạc nền (nên đặt tên không dấu, không khoảng trắng trong public/sounds/, VD: bgm.mp3)
  url: '/sounds/bgm.mp3',
  // Âm lượng chính của nhạc nền (0.0 – 1.0; khuyến nghị 0.35 – 0.55 để nghe rõ ấm như nhạc nền)
  volume: 0.20,
  // Hệ số nhân âm lượng theo từng cảnh (nhân với `volume`, tự giới hạn tối đa 1.0)
  sceneVolumeScale: {
    FROST: 0.72,    // Nhẹ dịu như vang qua cửa kính đọng sương
    TREE: 1.0,      // Âm lượng chuẩn ở màn chính cây thông
    EXPLODE: 1.0,   // Âm lượng chuẩn ở không gian các tấm thẻ bay
    PHOTO: 0.85,    // Dịu nhẹ lại chút khi đang mở thiệp đọc lời chúc
    SNOW: 1.08,     // Rõ và đầy đặn hơn chút ở cảnh tuyết cuối
  },
  // Lặp lại vô hạn khi phát hết bài
  loop: true,
  // Thời điểm bắt đầu phát trong bài nhạc (giây; 0 = phát từ đầu, VD: 12 = nhảy qua 12 giây đầu)
  startTime: 0,
  // Tốc độ phát nhạc (1.0 = chuẩn; 0.95 = chậm dịu nhẹ)
  playbackRate: 1.0,
  // Thời gian tăng dần âm lượng mượt mà (fade-in) khi bắt đầu phát (giây)
  fadeInDuration: 1.6,
  // Thời gian giảm dần âm lượng mượt mà (fade-out) khi bấm tắt tiếng (giây)
  fadeOutDuration: 0.75,
  // Thời gian chuyển mượt âm lượng khi đổi giữa các cảnh (giây)
  sceneFadeDuration: 1.5,
  // Tự động phát nhạc ngay ở tương tác đầu tiên (gạt lau sương, click chuột, chạm màn hình hoặc bấm phím)
  autoStartOnFirstInteraction: true,
  // Tự tạm dừng nhạc khi chuyển sang tab khác và phát tiếp êm ái khi quay lại
  pauseWhenTabHidden: true,
  // Hiện nút bật/tắt loa hình tròn tinh tế ở góc màn hình (cạnh nút Camera)
  showToggleButton: true,
};

/**
 * Cấu hình cử chỉ cảm ứng riêng cho điện thoại (Mobile Touch Gestures).
 */
export const MOBILE_GESTURE_CONFIG = {
  // Bật/tắt hiệu ứng trên điện thoại: dùng 2 ngón phóng to (mở rộng) cây quá mức giới hạn maxZoom để bung sang màn EXPLODE
  pinchExpandToExplode: true,
  // Ngưỡng kéo giãn vượt quá maxZoom để kích hoạt bung cây (1.18 = mở rộng vượt 18% sau khi chạm maxZoom)
  pinchOvershootRatio: 1.18,
  // Hệ số đàn hồi thị giác tối đa khi đang kéo giãn cây vượt maxZoom trước khi bung (1.13 = cây phình nhẹ 13% tạo lực căng)
  pinchVisualElasticMaxRatio: 1.13,
  // Bật/tắt cử chỉ trên điện thoại: ở màn EXPLODE (sau khi đã mở >= 1 thẻ), vuốt nhanh sang phải (flick) sẽ qua cảnh cuối SNOW (UI 4)
  swipeRightToSnow: true,
  // Quãng đường vuốt sang phải tối thiểu (px) để nhận diện cú vuốt chuyển cảnh
  swipeRightMinDistancePx: 54,
  // Vận tốc vuốt ngang tối thiểu (px/ms; 0.25 = 250 px/giây) — kéo chậm dưới ngưỡng này vẫn xoay vòng 7 thẻ bình thường
  swipeRightMinVelocityPxPerMs: 0.25,
  // Thời lượng tối đa của một cú vuốt nhanh (ms) — giữ ngón tay kéo lâu hơn sẽ chỉ xoay không gian thẻ
  swipeRightMaxDurationMs: 580,
  // Tỉ lệ độ lệch dọc tối đa so với độ lệch ngang (0.65 = hướng vuốt ngang rõ ràng)
  swipeRightMaxVerticalRatio: 0.65,
};
