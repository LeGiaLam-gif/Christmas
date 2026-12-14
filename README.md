# Interactive 3D Hand-Tracked Christmas Experience

Trải nghiệm web 3D chủ đề Giáng Sinh lãng mạn tương tác trực tiếp bằng **cử chỉ bàn tay qua Webcam theo thời gian thực** (kèm chế độ điều khiển dự phòng đầy đủ bằng Chuột & Bàn phím), chạy **100% ở phía Client** — không cần backend, không phụ thuộc API trả phí.

---

## 1. Công nghệ sử dụng (Tech Stack)

### 3D Graphics & Shaders
- **Three.js (`r170`)**: Xây dựng toàn bộ không gian 3D, camera phối cảnh (`PerspectiveCamera`), sương mù mũ (`FogExp2`) và hệ thống ánh sáng.
- **Custom GLSL Shaders (`THREE.ShaderMaterial`)**:
  - Morphing mượt giữa 2 trạng thái không gian (hình nón xoắn ốc Cây thông ↔ khối cầu Thiên hà) trực tiếp trên GPU cho 8.000 hạt.
  - Đám mây điểm 20.000 hạt hội tụ theo đường xoáy cho 2 nhân vật phân cảnh tuyết.
  - Tuyết rơi 3 tầng độ sâu, đĩa mặt đất tuyết phát sáng và bầu trời sao lấp lánh.
- **HDR Post-Processing (`EffectComposer`, `RenderPass`, `UnrealBloomPass`, `OutputPass`)**:
  - Sử dụng render target `THREE.HalfFloatType` giữ nguyên giá trị HDR `> 1.0`.
  - Ngưỡng bloom `threshold: 0.85`, `strength: 0.9`, `radius: 0.5` giúp các hạt phát sáng, ruy-băng vàng, ngôi sao và cửa sổ nhà đèn lồng tỏa hào quang điện ảnh trong khi khung và ảnh Polaroid (giới hạn luminance `<= 0.8`) vẫn sắc nét, không bị cháy sáng.
- **Tối ưu GPU**:
  - `THREE.InstancedMesh` cho 60 quả cầu đỏ và 40 hộp quà vàng (giảm draw calls xuống còn 2).
  - `GLTFLoader` + `MeshSurfaceSampler` hỗ trợ lấy mẫu hạt bề mặt từ file `.glb` (kèm thuật toán sinh hình học procedural dự phòng).
  - Giới hạn `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))` để duy trì 60 FPS ổn định.

### Computer Vision trên trình duyệt
- **MediaPipe Tasks Vision (`@mediapipe/tasks-vision`)**: Chạy `HandLandmarker` trên WebGL/WASM hoàn toàn cục bộ trên trình duyệt (tự động fallback sang CPU delegate nếu GPU delegate không khả dụng).
- **Pipeline xử lý tín hiệu cử chỉ**:
  - **Lật gương trục X** (`x = 1 - landmark.x`) tạo cảm giác điều khiển tự nhiên như soi gương.
  - **Chuẩn hóa theo kích thước tay** bằng khoảng cách cổ tay tới gốc ngón giữa $S = d(0, 9)$ giúp thuật toán không phụ thuộc tay gần hay xa webcam.
  - **Lọc làm mượt EMA** ($\alpha = 0.2$) trên tọa độ lòng bàn tay (landmark `9`) để xoay thiên hà mượt mà.
  - **Debounce 7 khung hình (~200ms)** chống nhảy trạng thái ngoài ý muốn.
  - **Tách nhịp chạy (Decoupled FPS)**: Render 3D chạy 60 FPS, còn `detectForVideo()` chỉ chạy khi `video.currentTime` đổi (20–30 FPS).

### Frontend & Kiến trúc
- **Vanilla JavaScript (Modular ES Modules)** + **HTML5** + **CSS3** (bố cục DOM 3 lớp cố định: WebGL Canvas, HUD/Story Typography, Hand Skeleton Canvas & Controls).
- **Importmap + Node Static Server / Vite**: Có thể chạy trực tiếp bằng Node thuần qua `npm start` (không cần bundler) hoặc dùng Vite (`npm run dev` / `npm run build`).

---

## 2. Những thứ ứng dụng có thể làm

### 4 trạng thái chuyển đổi mượt (Finite State Machine)
Mọi tham số toàn cục (`morphFactor`, `snowBlend`, `treeOffsetX`, `treeScale`, góc xoay) đều sử dụng nội suy mũ độc lập tốc độ khung hình:

$$v_{\text{new}} = v + (v_{\text{target}} - v)\cdot\left(1 - e^{-\text{speed}\cdot \Delta t}\right)$$

1. **`TREE` (Cây thông Noel 3D):**
   - 8.000 hạt xanh ngọc `#4ef2d2`, trắng tuyết `#ffffff` và vàng ấm `#ffd86b` xếp thành hình nón xoắn ốc có độ xốp tự nhiên.
   - Dải ruy-băng ánh sáng vàng quấn 3.5 vòng (`CatmullRomCurve3` + `TubeGeometry`), ngôi sao đỉnh kèm vòng hào quang xoay chậm, 100 món đồ trang trí `InstancedMesh` và 12 ảnh Polaroid thu nhỏ treo xen kẽ.
2. **`SCATTER` (Thiên hà 3D & Thư viện Polaroid):**
   - Cây thông phân rã mượt thành khối cầu thiên hà bán kính 10 đơn vị, dải ruy-băng mờ dần, 12 thẻ Polaroid bung rộng thành quỹ đạo 3D để quan sát.
   - Di chuyển bàn tay hoặc kéo chuột để xoay tự do không gian thiên hà.
3. **`PHOTO_ZOOM` (Kéo ảnh Polaroid xem cận cảnh):**
   - Khi chụm ngón cái & trỏ (`PINCH`) hoặc nhấn `P`, thuật toán chiếu tọa độ thế giới của cả 12 thẻ ảnh lên không gian NDC 2D và tự chọn tấm ảnh nằm trước camera gần tâm màn hình nhất, kéo sát về trước ống kính (`camera.position + forward * 3.2`) và xoay mặt ảnh song song hoàn toàn với màn hình.
   - Cũng có thể click chuột trực tiếp vào bất kỳ thẻ ảnh Polaroid nào để phóng to.
4. **`SNOW_STORY` (Phân cảnh điện ảnh Tuyết rơi & Câu chuyện):**
   - **Giai đoạn A (`0s – 3s`):** Bầu trời và sương mù chuyển sang xanh đêm mùa đông `#0a1738`; cây thông trượt sang phải (`x = +5.5`, `scale = 0.85`); đĩa nền tuyết phát sáng hiện ra tại `y = -4.2`; 2.000 bông tuyết 3 tầng rơi đung đưa theo gió; nhân vật tuyết trắng đội lá xanh (`LeafCreature`) kèm đèn ấm dưới chân xuất hiện.
   - **Giai đoạn B (`3.5s – 8s`):** Câu thoại *"Next time, come watch the snow with me."* hiện từng từ từ trái sang phải theo hiệu ứng **Blur-to-Sharp**, tiếp theo là dòng chữ ký.
   - **Giai đoạn C (`7.5s – 16s+`):** 8 ngôi nhà đèn lồng mái đỏ cửa sổ vàng cam bay lơ lửng lên cao dọc trục $Y$, đồng thời 20.000 hạt tím lavender pha trắng hội tụ thành hai nhân vật đứng đối diện nhau.

### Bảng điều khiển (Webcam & Dự phòng Chuột/Bàn phím)

| Hành động | Cử chỉ bàn tay (Webcam) | Chuột / Bàn phím (Fallback) |
| :--- | :--- | :--- |
| Thu hạt về **Cây thông (`TREE`)** | Nắm tay (`FIST`) | Phím `1` |
| Bung thành **Thiên hà (`SCATTER`)** | Xòe bàn tay (`OPEN_PALM`) | Phím `2` |
| **Xoay thiên hà** khi ở `SCATTER` | Di chuyển lòng bàn tay (`HAND_PAN`) | Kéo giữ chuột trái |
| **Kéo ảnh Polaroid** (`PHOTO_ZOOM`) | Chụm ngón cái & trỏ (`PINCH`), thả để về `SCATTER` | Click vào ảnh Polaroid hoặc phím `P` / `Esc` |
| Bật / thoát **Cảnh tuyết (`SNOW_STORY`)** | Giơ 2 ngón chữ V (`PEACE`) | Phím `Space` |

---

## 3. Cấu trúc thư mục

```text
.
├── index.html                   # Bố cục DOM 3 lớp + Importmap
├── style.css                    # Styling HUD, Blur-to-Sharp keyframes, Hand Widget
├── package.json                 # Dependencies & scripts
├── server.mjs                   # Node HTTP static server không cần bundler
└── src/
    ├── config/
    │   └── constants.js         # Bảng màu, cấu hình hạt, ngưỡng cử chỉ, ảnh & timeline
    ├── core/
    │   ├── SceneManager.js      # WebGLRenderer, Scene, Camera, FogExp2, Resize
    │   ├── PostProcessing.js    # HDR EffectComposer + UnrealBloomPass + OutputPass
    │   └── StateMachine.js      # FSM 4 trạng thái & nội suy mũ độc lập FPS
    ├── systems/
    │   ├── HandTracker.js       # Webcam + MediaPipe HandLandmarker (20-30 FPS)
    │   ├── GestureClassifier.js # Chuẩn hóa 21 landmarks, EMA smoothing, Debounce 7 frames
    │   └── InputFallback.js     # Phím tắt, kéo chuột & Raycaster click Polaroid
    ├── actors/
    │   ├── ChristmasTree.js     # 8.000 hạt Shader + Ruy-băng HDR + Ngôi sao + InstancedMesh
    │   ├── PolaroidGallery.js   # 12 thẻ Polaroid + tranh procedural + NDC Pinch Zoom
    │   ├── LeafCreature.js      # Nhân vật nhỏ màu trắng đội lá xanh + PointLight dưới chân
    │   └── PointCloudCharacters.js # 20.000 hạt nhân vật (GLB MeshSurfaceSampler + Procedural)
    ├── layers/
    │   ├── Starfield.js         # Nền sao sâu trong không gian
    │   ├── SnowSystem.js        # Tuyết rơi 3 tầng độ sâu + Mặt đất tuyết phát sáng
    │   └── FloatingHouses.js    # 8 ngôi nhà đèn lồng bay theo trục Y
    ├── ui/
    │   ├── HandSkeletonCanvas.js # Vẽ khung xương bàn tay phát sáng trắng góc dưới phải
    │   └── StoryOverlay.js      # Tiêu đề HUD & hiệu ứng chữ Blur-to-Sharp
    └── main.js                  # Khởi tạo ứng dụng & Render Loop 60 FPS
```

---

## 4. Hướng dẫn Setup & Chạy

### Yêu cầu môi trường
- **Node.js `v18+`** (khuyến nghị `v20+` / `v24+`).
- Trình duyệt hiện đại hỗ trợ **WebGL2** và **Import Maps** (Chrome, Edge, Safari 16.4+, Firefox 108+).
- Kết nối mạng lần đầu để tải font chữ Google Fonts, thư viện qua CDN (nếu chạy bằng `npm start`) và model `hand_landmarker.task` khi bật Webcam.

### Cách 1: Chạy trực tiếp bằng Node thuần (Khuyến nghị, chạy ngay không cần build)
```bash
npm start
```
Mở trình duyệt tại: **http://localhost:5173**

> **Lưu ý trên Windows:** Cách này sử dụng `node:http` thuần trong `server.mjs`, hoàn toàn tránh lỗi Windows Application Control chặn file native `.node` của Rollup/esbuild.

### Cách 2: Chạy & Build bằng Vite (nếu môi trường cho phép native binary)
```bash
npm install
npm run dev      # Chạy dev server
npm run build    # Build bản production vào dist/
npm run preview  # Xem trước bản build
```

### Lưu ý khi dùng Webcam
- Trình duyệt chỉ cho phép truy cập `getUserMedia` trên `http://localhost` hoặc giao thức **`HTTPS`**.
- Nhấn nút **Enable Camera** ở góc dưới bên trái để kích hoạt MediaPipe Hand Tracking; nếu từ chối quyền camera hoặc không có webcam, toàn bộ trải nghiệm vẫn hoạt động 100% bằng Chuột và Bàn phím.

### Hướng dẫn tùy biến & Bảng tham số (`src/config.js`)
Toàn bộ thông số tùy chỉnh đều tập trung tại **[src/config.js](./src/config.js)** (không cần sửa code 3D ở các file khác; quả châu, khối vàng và dải xoắn sẽ tự tính lại theo tán mới):

#### 1. Chỉnh độ dài/ngắn tán cây & mật độ lá (`export const tree`)
- **Muốn tán NGẮN LẠI (lộ thêm thân phía trên tuyết):** **TĂNG** `tree.foliageBottomY` về phía `0` (ví dụ từ `-2.68` → `-2.35` hoặc `-2.05`).
- **Muốn tán DÀI RA (phủ sâu gần sát tuyết):** **GIẢM** `tree.foliageBottomY` về phía `-3.56` (ví dụ `-2.68` → `-3.02` chỉ lộ ~8% thân).
  *(Ghi chú: mặt đỉnh gò tuyết dưới gốc cây cố định ở `y = -3.56`, còn đỉnh tán ở `topY = 3.08`.)*

| Tham số trong `src/config.js` | Giá trị hiện tại | Tác dụng & Gợi ý điều chỉnh |
| :--- | :---: | :--- |
| `tree.topY` | `3.08` | Cao độ Y của đỉnh tán lá (ngay dưới sao đỉnh). Tăng để cây cao lên, giảm để thấp xuống. |
| `tree.foliageBottomY` | `-2.68` | Cao độ Y của đáy tán lá. **Tăng = tán ngắn hơn**, **Giảm = tán dài hơn**. |
| `tree.baseRadius` | `3.24` | Bán kính đáy tán lá. Tăng nếu muốn tán xòe rộng hơn khi kéo dài tán, giảm để tán thon hơn. |
| `tree.leafCount` | `24000` | Tổng số hạt lá 8 tầng. Tăng để dày hơn, giảm về `15000–18000` nếu máy yếu cần tăng FPS. |
| `tree.bottomDensity` | `3.0` | Hệ số dồn hạt vào 1/3 đáy tán (`1.0` = không dồn; `2.0–3.5` = phần đáy dày đầy đặn). |
| `tree.trunkOpacity` | `0.44` | Độ rõ của thân cây xuyên qua tán (`0.3–0.55` thấy mờ tự nhiên, không chói hơn tán lá). |

#### 2. Chỉnh tỉ lệ cây / không gian mặc định & Zoom ở UI 1 (`export const treeView`)
- **Thao tác phóng to / thu nhỏ không gian ngay trên màn chính (`TREE`):**
  - **Máy tính:** Lăn **con lăn chuột / trackpad** lên–xuống, hoặc dùng phím **`+` / `-`** (phím **`0`** để trả về mặc định).
  - **Điện thoại / màn cảm ứng:** **Chụm / tách 2 ngón tay** để thu nhỏ / phóng to.
- **Chỉnh tỉ lệ mặc định trong `src/config.js` (`export const treeView`):**
  - **Muốn cây to hơn mặc định:** tăng `treeView.defaultZoom` (VD `1.0` → `1.15`) hoặc nới rộng khoảng `safeTopPct`–`safeBottomPct` (VD `0.18`–`0.86`).
  - **Muốn không gian rộng hơn mặc định (cây gọn hơn):** giảm `treeView.defaultZoom` (VD `1.0` → `0.85`) hoặc thu gọn `safeTopPct`–`safeBottomPct` (VD `0.25`–`0.78`).

| Tham số trong `src/config.js` | Giá trị hiện tại | Tác dụng & Gợi ý điều chỉnh |
| :--- | :---: | :--- |
| `treeView.defaultZoom` | `1.0` | Tỉ lệ phóng mặc định (`> 1.0`: cây to hơn; `< 1.0`: không gian bầu trời sao rộng hơn). |
| `treeView.minZoom` / `maxZoom` | `0.65` / `1.85` | Giới hạn thu nhỏ tối đa và phóng to tối đa khi người dùng zoom ở UI 1. |
| `treeView.wheelSensitivity` | `0.0011` | Độ nhạy cuộn chuột (tăng để zoom nhanh hơn, giảm để zoom mịn chậm hơn). |
| `treeView.zoomSmoothness` | `7.5` | Độ mượt nội suy camera khi zoom (`6–10` cho cảm giác trôi êm). |
| `treeView.safeTopPct` / `safeBottomPct` | `0.22` / `0.82` | Vùng dọc (tính theo % chiều cao màn hình) mà cây + quầng sao + đảo tuyết tự canh khung vào. |
| `treeView.safeSidePct` | `0.05` | Lề ngang an toàn mỗi bên trái/phải (5% mỗi mép). |
| `treeView.cameraPitchDeg` | `7.2` | Góc nhìn chúc xuống của camera (độ; tăng để thấy rộng mặt trên đảo tuyết hơn). |
| `treeView.fov` | `44` | Góc mở ống kính dọc của màn `TREE` (độ; tăng = phối cảnh không gian rộng sâu hơn). |

#### 3. Bật/tắt chi tiết nền tuyết (`export const snow`)
| Tham số trong `src/config.js` | Giá trị hiện tại | Tác dụng |
| :--- | :---: | :--- |
| `snow.footprints` | `true` | `true` / `false` để bật/tắt hàng dấu chân mờ từ góc trái đi tới gốc cây. |
| `snow.gifts` | `true` | `true` / `false` để bật/tắt 3 hộp quà đỏ rượu & kem thắt nơ vàng lún nhẹ trong tuyết. |
| `snow.sparkleCount` | `150` | Số điểm lấp lánh sáng tắt chậm lệch pha trên mặt tuyết. |

#### 3. Các nhóm tham số khác trong `src/config.js`
- **`TREE_CONFIG`**: Số lượng trang trí & thân (`trunkCount: 7400`, `foliageTiers: 8`, `redBaubleCount: 95`, `goldBaubleCount: 75`, `goldCubeCount: 35`, `ribbonTurns: 4.5`, `ribbonTopRadius: 0.008`, `ribbonBottomRadius: 0.025`, `scatterRadius: 9.8`).
- **`SNOW_CONFIG`**: Cao độ nền tuyết (`groundY: -3.90`, `moundRadius: 12.0`, `groundParticleCount: 8000`) và 3 lớp tuyết rơi (`farCount: 500`, `midCount: 250`, `nearCount: 40`).
- **`COLORS`**: Toàn bộ bảng màu nền trời (`bgNightCenter`, `bgNightEdge`), tán lá (`foliageLight`, `foliageDeep`), thân (`trunkAmber`, `trunkLightGold`, `trunkDeepBronze`), tuyết (`snowLit`, `snowShadow`, `snowWarmGlow`) và hộp quà (`giftBurgundy`, `giftCream`, `giftRibbonGold`).
- **`BLOOM_CONFIG`**: Bloom chọn lọc chỉ áp dụng cho sao đỉnh & dải xoắn (`strength: 0.6`, `radius: 0.5`, `threshold: 0.0`).
- **`TRANSITION_CONFIG`**: Thời gian chuyển mượt giữa 4 trạng thái (`1.5` giây, `easeInOutCubic`).
- **`HAND_CONFIG`**: Ngưỡng cử chỉ tay MediaPipe (`emaAlpha: 0.22`, `debounceFrames: 8`, `pinchEnterRatio: 0.30`, `pinchExitRatio: 0.45`, `lostHandTimeoutSeconds: 5.0`).
- **`PERSONALIZATION` & `PHOTO_ITEMS`**: Đổi tiêu đề, tên người nhận, lời chúc cảnh `SNOW`, chữ ký và đường dẫn 10 ảnh Polaroid trong `/public/photos/1.jpg` ... `10.jpg`.
- **`SILHOUETTE_CONFIG`**: Gán `glbUrl: './models/couple.glb'` nếu muốn nạp model 3D `.glb` thay cho bóng người đám mây điểm procedural.

---

## 5. Những điều còn thiếu & Hướng phát triển tiếp theo

Dự án hiện đã hoàn chỉnh lõi trải nghiệm 3D + Hand Tracking + Snow Story, tuy nhiên vẫn còn nhiều mảnh ghép có thể nâng cấp để đạt chất lượng sản phẩm hoàn thiện:

### 1. Âm thanh & Thiết kế âm thanh tương tác (Audio Experience)
- **Hiện thiếu:** Chưa có nhạc nền Giáng Sinh và hiệu ứng âm thanh (SFX) phản hồi thao tác.
- **Đề xuất:** Tích hợp Web Audio API / `THREE.AudioListener` với bản nhạc piano/music-box ấm áp có nút bật/tắt, âm thanh gió tuyết nhẹ khi vào `SNOW_STORY`, và tiếng chuông lấp lánh (chime) khi chuyển trạng thái hoặc kéo ảnh Polaroid.

### 2. Công cụ cá nhân hóa trực tiếp trên giao diện (No-Code Customizer)
- **Hiện thiếu:** Người dùng phải sửa code trong `src/config/constants.js` để thay ảnh, tên người nhận và lời chúc.
- **Đề xuất:** Thêm bảng cài đặt ẩn (hoặc trang tạo thiệp) cho phép kéo-thả 12 ảnh từ máy tính (lưu tạm vào `IndexedDB` hoặc chuyển data URL), chỉnh lời chúc trực tiếp và xuất thành gói quà/link chia sẻ.

### 3. Tài nguyên 3D chất lượng cao & Chuyển động nhân vật
- **Hiện thiếu:** Hai nhân vật đám mây điểm hiện dùng bộ sinh hình khối procedural tĩnh; ảnh Polaroid dùng tranh procedural minh họa; chưa có mặt sau ảnh ghi lời nhắn chi tiết.
- **Đề xuất:** Tích hợp model `.glb` điêu khắc tinh tế hơn (hoặc morph giữa nhiều tư thế), cho phép lật mặt sau Polaroid để đọc ghi chú kỷ niệm khi đang ở chế độ `PHOTO_ZOOM`.

### 4. Nâng cấp Computer Vision & Cử chỉ 2 bàn tay
- **Hiện thiếu:** Hiện chỉ theo dõi 1 bàn tay (`numHands: 1`), ngưỡng nhận diện cố định trong config nên có thể hơi nhạy/chậm tùy ánh sáng phòng.
- **Đề xuất:**
  - Hỗ trợ **2 bàn tay**: phóng to/thu nhỏ thiên hà bằng 2 tay, chụm 2 tay tạo hình trái tim kích hoạt hiệu ứng pháo hoa/tim hạt.
  - Thêm chế độ **Self-hosting WASM & Model** (tải cục bộ `hand_landmarker.task` và thư mục `wasm/` trong `public/`) để chạy offline hoàn toàn không cần internet.
  - Thêm thanh trượt hiệu chỉnh độ nhạy cử chỉ & chế độ debug hiển thị chỉ số $d/S$ khi cần tinh chỉnh.

### 5. Tối ưu di động (Mobile) & Adaptive Quality
- **Hiện thiếu:** Chưa hỗ trợ đầy đủ cử chỉ cảm ứng đa điểm (touch pinch-to-zoom, swipe) và chưa tự động hạ số lượng hạt trên GPU yếu/điện thoại đời cũ.
- **Đề xuất:** Thêm `Touch` gestures trong `InputFallback.js`, tự động đo FPS trung bình (Adaptive Quality) để điều chỉnh số lượng hạt cây thông (8.000 → 4.000) và nhân vật đám mây điểm (20.000 → 10.000) trên thiết bị di động.

### 6. Kiểm thử tự động & Đóng gói triển khai (Deployment)
- **Hiện thiếu:** Chưa có bộ test E2E trình duyệt (Playwright) cho WebGL canvas và chưa cấu hình CI/CD deploy tĩnh.
- **Đề xuất:** Bổ sung GitHub Actions deploy tự động lên **GitHub Pages / Cloudflare Pages / Netlify** (có HTTPS sẵn để Webcam chạy ngay trên mọi thiết bị).
