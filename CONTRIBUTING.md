# Đóng góp / Contributing

Cảm ơn bạn đã quan tâm! Dự án là mã nguồn mở (MIT), mọi đóng góp đều được hoan nghênh: báo lỗi, ý tưởng, tài liệu, mã nguồn.
*Thanks for your interest — bug reports, ideas, docs and code are all welcome.*

## Báo lỗi / đề xuất
Mở một **Issue** trên GitHub và ghi rõ: các bước tái hiện, kết quả mong đợi và thực tế, trình duyệt + hệ điều hành, và (nếu có) file scene JSON hoặc model nhỏ gây lỗi. Đừng đính kèm tài sản có bản quyền của người khác.

## Gửi mã (Pull Request)
1. Fork repo, tạo nhánh mới từ `main`.
2. Chạy thử: `python3 -m http.server 8000` rồi mở `http://localhost:8000`.
3. Chạy test trước khi gửi:
   ```bash
   npm ci
   pip install playwright && playwright install chromium
   python3 tests/regression.py && python3 tests/regression_v11.py
   ```
4. Mở Pull Request, mô tả thay đổi và cách bạn đã kiểm tra.

## Quy tắc mã nguồn
- **Giữ nguyên tính năng hiện có.** Không xóa hay đơn giản hóa chức năng nếu chưa thảo luận.
- Đặt logic đúng module (xem sơ đồ trong `README.md`). Các manager chỉ được tạo trong `js/App.js`; module giao tiếp qua đối tượng được inject và `EventBus`. Không dùng biến toàn cục, không tạo phụ thuộc vòng.
- Mọi thao tác của người dùng làm thay đổi scene phải là **một command trong `HistoryManager`** (Undo/Redo). Kéo gizmo, kéo slider: một lần tương tác = một command.
- Không cố định Three.js ngoài 0.170.0 nếu chưa thống nhất nâng cấp.
- Thêm hoặc sửa tính năng thì thêm/sửa kiểm tra trong `tests/regression.py`. Đừng nói một tính năng "đã hoàn thành" nếu chưa chạy kiểm tra thật sự.
- Giữ ứng dụng **không cần tài khoản, không gửi dữ liệu người dùng ra ngoài**, không thêm analytics/cookie.

## Giấy phép
Khi gửi đóng góp, bạn đồng ý phát hành nó theo giấy phép MIT của dự án.
