# Deploy lên TiDB Cloud Starter (v8.5.x) — chuẩn bị Round 14B

Bổ sung cho `docs/deploy-runbook.md` (mục A và B). **Chưa chạy trên TiDB thật**: toàn bộ kết luận dưới đây dựa trên đọc source và thử trên MySQL 3307; mục "Chưa kiểm chứng" nêu rõ phần cần chạy thật.

## Kết nối
- Host `gateway*.tidbcloud.com`, **cổng 4000**, TLS bắt buộc. Đặt `DB_SSL=true`. Không cần `DB_SSL_CA`: khi để trống, Node dùng kho CA hệ thống/đi kèm (TiDB Cloud dùng CA công cộng). Nếu TiDB Cloud yêu cầu CA riêng, tải file CA ở giao diện Connect rồi đặt `DB_SSL_CA` (PEM, xuống dòng viết thành `\n`).
- `DB_SSL_REJECT_UNAUTHORIZED=false` chỉ để chẩn đoán (vẫn mã hóa nhưng không xác thực server): **đừng dùng ở production**.
- User TiDB Cloud thường có tiền tố (ví dụ `xxxxxxx.root`): dùng đúng chuỗi hiển thị trong hộp Connect.
- Pool (`src/database/connection-options.ts`, dùng cho cả app và CLI migration): `DB_POOL_SIZE` (mặc định 10), kết nối rảnh bị đóng sau `DB_POOL_IDLE_MS` (mặc định 60 s, tối đa 5 phút), TCP keep-alive bật. TiDB cắt kết nối sau ~30 phút; mysql2 không có tùy chọn maxLifetime nên một kết nối bận liên tục > 30 phút có thể trả 1 lỗi rồi pool tự thay (trường hợp hiếm với tải này).
- Biến trên Render: thêm `DB_PORT=4000`, `DB_SSL=true`; các biến khác như runbook.

## Rủi ro migration với TiDB (đã rà 6 migration)
| Điểm | Kết luận |
|---|---|
| **Cột generated STORED qua ALTER** (`Review`: `pending_progress … STORED` + `UNIQUE KEY one_pending`) | **Rủi ro thật**: TiDB không hỗ trợ thêm cột STORED generated bằng `ALTER TABLE` → migration sẽ lỗi. Đã sửa: khi `VERSION()` chứa "TiDB" (hoặc `MIGRATION_DIALECT=tidb`) dùng `VIRTUAL` và tách `ALTER` thành từng câu; MySQL giữ nguyên `STORED`. Ràng buộc duy nhất `one_pending` hoạt động như nhau. Đã chạy cả hai nhánh trên MySQL scratch (cột `STORED` / `VIRTUAL`, index tạo được). |
| `DROP CHECK review_schedules_chk_1` | Có thể lỗi nếu cụm TiDB tắt CHECK (`tidb_enable_check_constraint=OFF`, CHECK chỉ được phân tích, không lưu). Nhánh TiDB bọc `DROP CHECK` trong try/catch. Hệ quả nếu CHECK tắt: các ràng buộc CHECK (ví dụ giá trị `review_day`) **không được DB cưỡng chế**; ứng dụng vẫn kiểm tra ở tầng code. |
| Khóa ngoại + `ON DELETE RESTRICT` | TiDB v8.5 hỗ trợ GA, `foreign_key_checks` mặc định bật. Không phát hiện vấn đề. |
| `BIGINT UNSIGNED`, `AUTO_INCREMENT` | Hỗ trợ. **Lưu ý**: id AUTO_INCREMENT của TiDB tăng nhưng không liên tục/không đúng thứ tự thời gian giữa các node. Code có vài chỗ `ORDER BY id DESC` (danh sách user admin, audit, lịch sử luyện tập): thứ tự hiển thị có thể lệch nhẹ so với thời điểm tạo. |
| JSON (không DEFAULT biểu thức, không index trên JSON) | Hỗ trợ; không phát hiện index trên cột JSON. |
| `ENUM`, `ON UPDATE CURRENT_TIMESTAMP(3)`, `COLLATE utf8mb4_0900_ai_ci / utf8mb4_bin`, `BINARY(32) UNIQUE` | Hỗ trợ (0900_ai_ci từ TiDB 7.4 với "new collation" bật — mặc định ở cụm mới). |
| `migrationsTransactionMode: none`, DDL | DDL của TiDB là online và tự commit từng câu: phù hợp; nếu một migration dừng giữa chừng vẫn dùng quy trình rollback trong runbook (xoá DB rỗng, tạo lại). |
| Không dùng trigger/procedure/view/FULLTEXT/GET_LOCK/multipleStatements | Đã grep, không có. |

Rủi ro runtime (không phải migration, chưa kiểm chứng): TiDB mặc định giao dịch **pessimistic** và `REPEATABLE READ` kiểu snapshot (không gap lock). Mã dùng `SELECT … FOR UPDATE` (hạn mức, review, content) nên khóa hàng vẫn hoạt động, nhưng có thể gặp lỗi write-conflict hiếm; ứng dụng chưa có retry riêng cho lỗi này.

## Chưa kiểm chứng
- Chạy 6 migration trên TiDB v8.5.3 thật; hành vi CHECK; `information_schema` trên TiDB. Nếu `migration:run` lỗi, **dừng** và gửi đúng dòng lỗi (không kèm mật khẩu).
- Bộ test API (`verify-*-mysql.cjs`) chỉ chạy trên MySQL 3307; trên TiDB chỉ có kiểm tra đọc ở bước Verify của script.

## Chạy
Dùng script có hỏi từng bước (mật khẩu nhập ẩn, chỉ nằm trong biến môi trường của tiến trình, tự xóa khi xong):
```powershell
cd D:\TOEIC_WEB\toeic-backend
powershell -ExecutionPolicy Bypass -File .\scripts\database\deploy-db.ps1
```
Các stage: `Check` (chỉ kiểm tra kết nối), `Migrate`, `Admin`, `Seed`, `Verify`, `All` (mặc định). Chạy một stage riêng để làm tiếp sau lỗi: `... -Stage Seed`. Thêm `-DryRunOnly` để chỉ chạy kiểm tra và dry-run, `-BaseUrl https://api-toeiclab.tomoe046.com` để Verify gọi `curl.exe /health/ready`.
Thứ tự gợi ý: `-Stage Check` → `-Stage Migrate` → đăng ký tài khoản admin trên FE (hoặc dùng tài khoản đã có) → `-Stage Admin` → `-Stage Seed` → `-Stage Verify`.
Mỗi bước ghi đều có dry-run trước và bắt gõ lại tên DB (hoặc email) để xác nhận; lỗi ở bước nào là dừng ngay. Script build vào `dist-deploy` (không đụng `dist/`); xóa thư mục này sau khi xong.
