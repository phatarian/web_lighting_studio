# Phatarian — Web Lighting Studio

Trình dựng ánh sáng và look-development 3D chạy hoàn toàn trên trình duyệt (HTML + CSS + JavaScript ES Modules, **Three.js 0.170.0**, không cần build).
*A browser-based 3D lighting and look-development studio.*

## Mã nguồn mở · không cần tài khoản

- Giấy phép **MIT**: ai cũng được dùng, sửa, phân phối lại (kể cả thương mại), chỉ cần giữ thông báo bản quyền.
- Người dùng **không cần đăng ký / đăng nhập**. Không có backend, không cookie, không localStorage, không analytics. File GLB/HDR bạn nạp chỉ được xử lý trong trình duyệt của bạn và không bị gửi đi đâu.
- Yêu cầu mạng duy nhất khi mở trang là tải Three.js từ jsDelivr. Muốn chạy hoàn toàn offline, xem mục "Chạy offline" bên dưới.
- Muốn đóng góp: xem [CONTRIBUTING.md](CONTRIBUTING.md).

## Chạy thử

```bash
python3 -m http.server 8000      # hoặc: npm start
# mở http://localhost:8000
```
Không mở bằng `file://` (ES Modules cần server). Three.js được tải từ CDN jsDelivr qua import map trong `index.html`.

## Tính năng

- **Scene**: primitive (Sphere, Cube, Torus Knot, Ground), nhập `.glb` / `.gltf` (tự chứa), giữ nguyên hierarchy, tên, UUID, material, texture, animation clip.
- **Outliner dạng cây**: expand/collapse, chọn, đổi tên (double-click), ẩn/hiện, khóa, xóa, **kéo-thả để đổi cha** (giữ world transform).
- **Transform**: Q/W/E/R, World/Local, Inspector cập nhật realtime khi kéo gizmo. Một lần kéo = một bước Undo.
- **Ánh sáng**: Directional, Point, Spot (hướng do *Target position* quyết định, có gizmo cho target), Area (width/height/rotation). Helper cập nhật realtime.
- **Môi trường**: nạp / thay / xóa HDR-EXR, intensity, rotation, background (strength, blur, rotation tách hoặc liên kết với environment).
- **Material**: sửa Base color, Roughness, Metalness, Normal scale (X/Y), Emissive, Opacity, Transparent, Alpha test, Clearcoat (Physical). **Shared** (mặc định) hoặc **Unique** (clone cho một slot, texture vẫn dùng chung).
- **Material Multiplier** (không phá hủy): Roughness / Metallic / Normal. `final = clamp(base × multiplier)` (Normal: `base × multiplier`, giữ cả X và Y). Slider + ô số + Reset từng mục + Reset All.
- **Undo / Redo** theo command (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y): transform, thêm/xóa/nhân bản, đổi cha, đổi tên, ẩn/khóa, material, multiplier, Shared/Unique, đèn, môi trường, camera, renderer, import scene.
- **JSON v3**: metadata, assets, entities (hierarchy), materials (base / multiplier / effective), lights, environment, camera, renderer. Có validate, kiểm tra parse trước khi tải, import + migrate từ schema 2.0.0, báo cáo asset thiếu và **Relink**.
- **Export Bundle (.zip)**: JSON + toàn bộ asset (GLB/HDR) trong một file. **JSON thường chỉ là manifest**, không nhúng dữ liệu GLB/HDR.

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
Đã kiểm thử: ứng dụng khởi động và thêm đèn/đối tượng bình thường với 0 request ra ngoài. Thư mục `vendor` nặng khoảng 22 MB; nếu đưa vào repo, giữ nguyên file `LICENSE` của Three.js.

## Phím tắt

`Q` Select · `W` Move · `E` Rotate · `R` Scale · `Del` Xóa · `Ctrl+Z` Undo · `Ctrl+Shift+Z` / `Ctrl+Y` Redo · `Shift+click` trong viewport để chọn đúng mesh bên trong một model (click thường chọn cả model).

## Cấu trúc

```
index.html
css/            style.css · components.css · layout.css
js/main.js, App.js            khởi tạo và nối các manager (nơi duy nhất tạo manager)
js/core/        EventBus, SceneManager, CameraManager, RendererManager
js/objects/     ObjectManager, SelectionManager, EntityState
js/lighting/    LightingManager, LightHelpers, EnvironmentManager
js/materials/   MaterialManager, MaterialRegistry, MaterialMultiplier
js/controls/    TransformManager, OrbitManager, KeyboardManager
js/systems/     HistoryManager, AssetManager, SerializationManager, SceneMigration
js/ui/          UIManager, Outliner, Inspector, MaterialPanel, Toolbar, ProjectPanel
js/utils/       Helpers, Validation, Zip, Resources
tests/          regression.py (124 kiểm tra trên trình duyệt headless)
```
Các module giao tiếp qua đối tượng được inject và `EventBus`; không có phụ thuộc vòng, không có biến toàn cục (hook `window.__phatarian` chỉ bật khi mở trang với `?debug`, dùng cho test).

## Test

```bash
npm ci
pip install playwright && playwright install chromium
python3 tests/regression.py
```
Bộ test điều khiển giao diện thật (kể cả kéo gizmo bằng chuột) và bao phủ toàn bộ acceptance test trong tài liệu phát triển. CI trên GitHub Actions chạy cùng bộ test (`.github/workflows/test.yml`).

## Giới hạn đã biết

- `.gltf` phải tự chứa (dữ liệu nhúng); `.gltf` tham chiếu file `.bin`/texture rời chưa hỗ trợ.
- Animation clip được giữ nguyên và liệt kê, chưa có chức năng phát.
- Texture chỉ hiển thị (read-only); chưa chỉnh UV/thay texture. Multiplier nhân **hệ số** của material, không nhân từng pixel của roughness/metalness map.
- Xoay/zoom camera bằng chuột không phải một bước Undo (chỉnh FOV/near/far/target/Reset camera thì có).
- Lịch sử tối đa 100 bước.
- Chỉ kiểm thử trên Chromium headless (SwiftShader). Chưa kiểm thử trên GPU thật, Firefox, Safari. Không đảm bảo ảnh render giống hệt nhau giữa GPU/driver/trình duyệt/phiên bản Three.js.

## Giấy phép

MIT — nhớ sửa tên chủ sở hữu trong `LICENSE`. Three.js (MIT) không nằm trong repo này; nó được tải từ CDN hoặc từ thư mục `vendor` nếu bạn tự thêm.
