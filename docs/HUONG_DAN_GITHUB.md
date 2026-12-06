# Hướng dẫn đưa dự án lên GitHub (và bật trang web miễn phí)

## 0. Chuẩn bị
- Dự án là **mã nguồn mở công khai (Public)**: ai cũng xem, tải, dùng, đóng góp được. Người dùng ứng dụng **không cần tài khoản**.
- Riêng bạn (người đăng) cần **một tài khoản GitHub miễn phí** để tạo repo. Đây là yêu cầu của GitHub, không phải của ứng dụng. Người muốn báo lỗi hoặc gửi Pull Request cũng cần tài khoản GitHub; người chỉ dùng ứng dụng thì không.
- Giải nén `phatarian-lighting-studio-v1.0.0.zip`.
- Mở file `LICENSE`, thay `<TÊN CỦA BẠN / YOUR NAME>` bằng tên (hoặc nickname) bạn muốn ghi bản quyền. Giấy phép MIT cho phép mọi người dùng/sửa/phân phối lại; nếu bạn muốn giấy phép khác (Apache-2.0, GPL…), hãy đổi trước khi đăng.

## 1. Tạo repo công khai
1. Vào https://github.com/new
2. **Repository name**: `phatarian-lighting-studio`.
3. Chọn **Public**.
4. **Không** tick "Add a README / .gitignore / license" (dự án đã có sẵn).
5. Bấm **Create repository**.

## 2. Đưa mã lên: chọn MỘT cách (không cần nhập mật khẩu)
GitHub đã bỏ đăng nhập bằng mật khẩu cho `git` từ 2021, nên bạn sẽ không phải nhập mật khẩu ở bất kỳ cách nào dưới đây.

**Cách A. Kéo-thả trên web (dễ nhất, không cần cài Git)**
1. Ở trang repo vừa tạo, bấm **uploading an existing file**.
2. Mở thư mục `phatarian-lighting-studio` đã giải nén, chọn **tất cả bên trong** (kể cả thư mục `css`, `js`, `docs`, `tests`, `assets`) và kéo vào trình duyệt. Một lần kéo tối đa 100 file, dự án có 67 file.
3. Các file/thư mục bắt đầu bằng dấu chấm (`.github`, `.gitignore`, `.nojekyll`) bị ẩn mặc định: trên Windows bật *View → Hidden items*, trên macOS bấm `Cmd+Shift+.`. Nếu thiếu `.github`, CI sẽ không chạy, nhưng ứng dụng vẫn chạy bình thường.
4. Ghi lời nhắn commit rồi bấm **Commit changes**.

**Cách B. GitHub Desktop (giao diện đồ họa)**
1. Cài https://desktop.github.com, đăng nhập bằng trình duyệt.
2. File → *Add local repository* → chọn thư mục dự án (hoặc *Create new repository* tại đó).
3. **Commit to main** → **Publish repository** → bỏ tick "Keep this code private".

**Cách C. Dòng lệnh**
```bash
git config --global user.name  "Tên của bạn"
git config --global user.email "email-github@example.com"
gh auth login            # đăng nhập bằng trình duyệt, không nhập mật khẩu (cài GitHub CLI: https://cli.github.com)

git init
git add .
git commit -m "Phatarian Web Lighting Studio v1.0.0"
git branch -M main
git remote add origin https://github.com/<tên-bạn>/phatarian-lighting-studio.git
git push -u origin main
```
Nếu không dùng GitHub CLI, `git push` sẽ yêu cầu Personal Access Token thay cho mật khẩu (Settings → Developer settings → Personal access tokens → Fine-grained, quyền `Contents: Read and write` cho repo này). Cách A và B không cần token.

## 3. Bật GitHub Pages (chạy ứng dụng trên web)
1. Repo → **Settings** → **Pages**.
2. **Source**: *Deploy from a branch* · Branch: `main` · Folder: `/ (root)` → **Save**.
3. Đợi 1–2 phút, địa chỉ sẽ là `https://<tên-bạn>.github.io/phatarian-lighting-studio/`.

Ứng dụng là web tĩnh, không cần build. Three.js được tải từ jsDelivr nên cần có mạng.

## 3b. Làm cho repo dễ tìm và dễ đóng góp
- Trang repo → biểu tượng ⚙ cạnh **About**: nhập mô tả ngắn, tick *Use GitHub Pages URL* làm Website, thêm **Topics**: `threejs`, `webgl`, `lighting`, `look-development`, `3d-editor`, `open-source`.
- Tab **Issues** đã bật sẵn để nhận báo lỗi. Có thể bật **Discussions** (Settings → General → Features) để hỏi đáp.
- `README.md`, `CONTRIBUTING.md` và `LICENSE` đã có sẵn; GitHub tự hiển thị chúng.
- Mục `"private": true` trong `package.json` chỉ ngăn vô tình `npm publish`, không liên quan đến việc repo công khai.

## 4. Cập nhật về sau
```bash
git add .
git commit -m "Mô tả thay đổi"
git push
```

## 5. Phát hành phiên bản (tùy chọn)
```bash
git tag v1.0.0
git push origin v1.0.0
```
Trên GitHub: **Releases → Draft a new release** → chọn tag `v1.0.0` → đính kèm file zip nếu muốn.

## 6. CI tự chạy test (đã cấu hình sẵn)
File `.github/workflows/test.yml` tự chạy bộ test hồi quy mỗi lần push / pull request. Xem kết quả ở tab **Actions** của repo. Nếu một lần chạy đỏ, mở log của bước `python3 tests/regression.py` để xem kiểm tra nào thất bại.

## Lỗi thường gặp
- **Trang trắng trên GitHub Pages**: mở DevTools (F12) → Console. Nếu có lỗi tải `cdn.jsdelivr.net` thì kiểm tra mạng/chặn quảng cáo. Mở bằng đường dẫn có dấu `/` ở cuối.
- **Không muốn ai ngoài mình sửa trực tiếp `main`**: Settings → Branches → thêm rule cho `main` (yêu cầu Pull Request). Người ngoài mặc định chỉ gửi được qua fork + Pull Request.
- **`git push` bị từ chối (rejected)**: repo trên GitHub đã có nội dung. Tạo repo mới trống, hoặc `git pull origin main --rebase` rồi push lại.
- **`remote origin already exists`**: `git remote set-url origin <địa-chỉ-repo>`.
- **File lớn (GLB/HDR) > 100 MB** không push được lên GitHub thường; dùng Git LFS hoặc để asset ngoài repo.
- **Không muốn commit file `.glb`/`.hdr` thử nghiệm**: thêm tên file vào `.gitignore`.
