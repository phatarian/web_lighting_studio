# Phatarian — Web Lighting Studio

Trình dựng ánh sáng và look-development 3D chạy hoàn toàn trên trình duyệt (HTML + CSS + JavaScript ES Modules, **Three.js 0.170.0**, renderer **WebGL**, không cần build).
*A browser-based 3D lighting and look-development studio.*

## Mã nguồn mở · không cần tài khoản

- Giấy phép **MIT**: ai cũng được dùng, sửa, phân phối lại, chỉ cần giữ thông báo bản quyền.
- Người dùng **không cần đăng ký / đăng nhập**. Không backend, không cookie, không localStorage, không analytics. File bạn nạp (GLB, HDR, ảnh, GLSL) chỉ được xử lý trong trình duyệt của bạn.
- Yêu cầu mạng duy nhất khi mở trang là tải Three.js từ jsDelivr. Muốn chạy hoàn toàn offline, xem mục "Chạy offline".
- Muốn đóng góp: xem [CONTRIBUTING.md](CONTRIBUTING.md).

## Chạy thử

```bash
python3 -m http.server 8000      # hoặc: npm start
# mở http://localhost:8000
```
Không mở bằng `file://` (ES Modules cần server).

## Giao diện

- **Header**: `Add ▾` · Undo / Redo · World/Local · (góc phải) `Scene / Project ▾`.
- **Cột trái**: HDRI → Outliner → Post Process → Renderer. **Cột phải**: Camera → Object properties.
- Ghi chú dài được gom vào biểu tượng **ⓘ** (rê chuột để xem) để UI gọn, ít phải cuộn.

### Add
| Nhóm | Mục |
|---|---|
| Lighting | Directional, Point, Spot, Area |
| Object | Sphere, Cube, Torus Knot, Ground, **Load GLB / GLTF…** |
| Effect Particle | Fire, Smoke, Magic, Rain |
| Effect Physic | Explosion, Impact, Falling debris |
| Shader | **Load GLSL…** (TSL: xem Giới hạn) |

### Scene / Project
Reset scene · Render PNG · Export JSON · Import JSON / Bundle · Export Bundle (.zip).

## Tính năng

- **Scene**: primitive, `.glb` / `.gltf` (tự chứa) giữ nguyên hierarchy, tên, UUID, material, texture, animation clip. Outliner dạng cây, ẩn/hiện, khóa, xóa, **kéo-thả đổi cha**.
- **Transform**: Q/W/E/R, World/Local; Inspector cập nhật realtime khi kéo gizmo; một lần kéo = một bước Undo. Outline vật đang chọn không glow.
- **Phím F**: lia camera vào vật đang chọn (hoặc cả scene nếu chưa chọn).
- **Ánh sáng**: Directional / Point / Spot (hướng theo *Target*, có gizmo cho target) / Area (width, height, rotation).
- **HDRI**: nạp / thay / xóa, intensity, rotation, background (strength, blur, rotation tách hoặc liên kết).
- **Post Process** (danh sách xếp chồng, bật/tắt, đổi thứ tự, xóa): Bloom, Depth of Field (nút *Focus on selection*), Glitch, Film, Pixel, Anti-aliasing (SMAA / FXAA / MSAA 4x). Dùng cho Render PNG, lưu trong JSON, Undo được.
- **Material**: Base color, roughness, metalness, normal scale X/Y, emissive, opacity, transparent, alpha test, clearcoat (Physical). **Shared / Unique** (clone cho một slot, texture dùng chung).
- **Texture**: thêm / thay / xóa ảnh (PNG, JPG, WebP) cho Base color, Normal, Roughness, Metalness, AO, Emissive, Alpha; **chọn UV channel** (UV0–UV3, chỉ hiện khi mesh có nhiều UV); repeat / offset / rotation / flip Y. Ảnh nằm trong asset registry và đi cùng Export Bundle.
- **Material Multiplier** (không phá hủy): Roughness / Metallic / Normal. `final = clamp(base × multiplier)` (Normal: `base × multiplier`, giữ cả X và Y). Slider + ô số + Reset từng mục + Reset All.
- **Effect Particle / Physic**: hạt mô phỏng trên CPU (có seed nên lặp lại được), mỗi effect là một entity trong Outliner, di chuyển bằng gizmo, ~20 thông số (rate, tuổi thọ, tốc độ, độ tản, gravity, drag, turbulence, swirl, màu, kích thước, alpha, blend, shape, floor kill/bounce…). Preset physic có va chạm sàn / nảy.
- **Custom GLSL**: nạp `.frag` (+ `.vert`) tạo object mới hoặc áp lên một slot material. Có `uTime`; mọi `uniform float/int/bool/vec2/3/4` khai báo trong shader tự hiện thành ô chỉnh. Lỗi biên dịch được báo bằng toast.
- **Animation** (Object properties): Spin, Float, Pulse, Swing, Orbit, Bounce, Shake, nhiều lớp mỗi object; phát animation clip có sẵn trong GLB. Animation **không phá hủy**: chỉ áp lúc vẽ, Inspector / gizmo / Undo / JSON luôn dùng pose gốc. Nút ▶/⏸ và ⏮ trên viewport điều khiển thời gian chung (animation + effect).
- **Undo / Redo** theo command (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y) cho mọi thao tác trên.
- **JSON v3.1**: hierarchy, transform, light, material (base / multiplier / effective, texture, shader), effect, animation, post-process, environment, camera, renderer, tham chiếu asset. Có validate, kiểm tra parse trước khi tải, import + migrate từ 2.0.0 và 3.0.0, báo cáo asset thiếu và **Relink**.
- **Export Bundle (.zip)**: JSON + toàn bộ asset (GLB, HDR, ảnh, GLSL). **JSON thường chỉ là manifest**, không nhúng dữ liệu asset.

## Phím tắt

`Q` Select · `W` Move · `E` Rotate · `R` Scale · `F` Focus · `Del` Xóa · `Ctrl+Z` Undo · `Ctrl+Shift+Z` / `Ctrl+Y` Redo · `Shift+click` trong viewport để chọn đúng mesh bên trong một model.

## Cấu trúc

```
index.html
css/            style.css · components.css · layout.css
js/main.js, App.js            khởi tạo và nối các manager (nơi duy nhất tạo manager)
js/core/        EventBus, SceneManager, CameraManager, RendererManager, PostProcessManager
js/objects/     ObjectManager, SelectionManager, EntityState
js/lighting/    LightingManager, LightHelpers, EnvironmentManager
js/materials/   MaterialManager, MaterialRegistry, MaterialMultiplier, TextureManager
js/effects/     EffectManager, ParticleSystem, EffectPresets
js/shaders/     ShaderManager (GLSL)
js/animation/   AnimationManager
js/controls/    TransformManager, OrbitManager, KeyboardManager, FocusManager
js/systems/     HistoryManager, AssetManager, SerializationManager, SceneMigration
js/ui/          UIManager, Outliner, Inspector, MaterialPanel, EffectPanel, AnimationPanel, PostPanel, Toolbar, ProjectPanel, MenuManager, Tooltip, widgets
js/utils/       Helpers, Validation, Zip, Resources
tests/          harness.py, regression.py (125 kiểm tra), regression_v11.py (118 kiểm tra)
```
Các module giao tiếp qua đối tượng được inject và `EventBus`; không phụ thuộc vòng, không biến toàn cục (hook `window.__phatarian` chỉ bật khi mở trang với `?debug`, dùng cho test).

## Chạy offline (không phụ thuộc CDN)

```bash
npm ci
mkdir -p vendor/three
cp -r node_modules/three/build vendor/three/build
cp -r node_modules/three/examples/jsm vendor/three/jsm
cp node_modules/three/LICENSE vendor/three/LICENSE
```
Rồi trong `index.html` đổi import map thành:
```html
{"imports":{"three":"./vendor/three/build/three.module.js","three/addons/":"./vendor/three/jsm/"}}
```
Đã kiểm thử với bản v1.0: khởi động và dùng được với 0 request ra ngoài (thư mục `vendor` ~22 MB; giữ nguyên file `LICENSE` của Three.js).

## Test

```bash
npm ci
pip install playwright && playwright install chromium
python3 tests/regression.py && python3 tests/regression_v11.py
```
Hai bộ test điều khiển giao diện thật trên Chromium headless (kể cả kéo gizmo bằng chuột). CI trên GitHub Actions chạy cùng bộ test (`.github/workflows/test.yml`).

## Giới hạn đã biết

- **TSL không được hỗ trợ**: TSL chỉ chạy trên WebGPU renderer, còn ứng dụng dùng WebGL (mục *Load TSL* hiển thị mờ kèm giải thích). Dùng GLSL.
- `.gltf` phải tự chứa dữ liệu (không có `.bin`/texture rời).
- Effect "physic" là mô phỏng hạt có trọng lực, drag, va chạm / nảy với **một mặt sàn**; không phải engine vật rắn (không va chạm giữa vật thể, không ragdoll).
- Hạt mô phỏng trong không gian local của effect (di chuyển effect thì cả emitter di chuyển theo). Chưa kiểm tra bằng mắt khi bật Depth of Field cùng particle.
- Multiplier nhân **hệ số** của material, không nhân từng pixel của roughness/metalness map.
- Xoay/zoom camera bằng chuột và phím F không phải một bước Undo (chỉnh FOV/near/far/target/Reset camera thì có). Lịch sử tối đa 100 bước.
- Chỉ kiểm thử trên Chromium headless (SwiftShader). Chưa kiểm thử trên GPU thật, Firefox, Safari. Không đảm bảo ảnh render giống hệt nhau giữa GPU/driver/trình duyệt/phiên bản Three.js.

## Giấy phép

MIT — nhớ sửa tên chủ sở hữu trong `LICENSE`. Three.js (MIT) không nằm trong repo này; nó được tải từ CDN hoặc từ thư mục `vendor` nếu bạn tự thêm.
