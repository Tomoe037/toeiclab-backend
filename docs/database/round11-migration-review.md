# Round 11 — migration AdminContentAudit (ĐÃ DUYỆT và áp dụng trên DB isolated ở Round 11B)

File: `src/database/migrations/1797720000000-AdminContentAudit.ts` (đã chuyển từ `drafts/`). Trạng thái: áp dụng trên `127.0.0.1:3307/toeiclab_migration_test` (Round 11B, sau backup + restore verification); chưa áp dụng ở bất kỳ DB nào khác.

## Schema
- `content_items(id, type ENUM(exams,grammar,writing,speaking), slug, title, status ENUM(draft,published,archived), revision, payload JSON, created_by/updated_by FK users RESTRICT, created_at, updated_at, published_at, archived_at)`; `UNIQUE(type,slug)`, `INDEX(type,status,updated_at)`.
- `admin_audit_log(id, actor_id FK users RESTRICT, action, target_type, target_id, detail JSON, created_at)`; index theo thời gian, theo đối tượng, theo người thực hiện.

## Ảnh hưởng
- Chỉ thêm 2 bảng, không sửa bảng hiện có, không đổi dữ liệu. FK RESTRICT nên không xóa cứng được user đã có thao tác admin.
- Cần bật `CONTENT_STORE=mysql` để dùng CRUD. Không có biến này, hành vi y hệt hiện tại (bank tĩnh).
- Lịch sử: bài Exam giữ snapshot đề; Writing/Speaking attempt mới giữ snapshot task. Attempt Writing/Speaking cũ (trước Round 11) vẫn đọc task từ bank tĩnh.
- Kích thước: payload Exam khoảng vài chục KB mỗi đề; bảng nhỏ.

## Rollback
`down()` từ chối nếu bảng còn dữ liệu (bảo toàn lịch sử). Rollback thực tế: tắt `CONTENT_STORE`, giữ bảng; chỉ DROP khi cả hai bảng rỗng.

## Đã kiểm chứng
Áp dụng trên DB scratch trống `toeiclab_scratch_r11_*` (3307, đã xóa sau test) cùng chuỗi baseline 5 migration. Schema baseline giống hệt DB thử. Chưa chạy trên `toeiclab_migration_test`.

## Cách áp dụng khi được duyệt (đối với DB đích)
1. Backup + restore verification.
2. Chép file từ `drafts/` sang `migrations/`.
3. `MIGRATION_TARGET=host:port/db MIGRATION_APPROVED=deploy npm run migration:run:prod`.
4. Đặt `CONTENT_STORE=mysql`, restart.

## DB mới (baseline)
Thứ tự: Initial, AuthAccounts (đã chuyển vào `migrations/`, cùng tên nên lịch sử 3307 giữ nguyên), Review, Plan, ExamAttempts. Mỗi migration (trừ Initial vốn đòi DB trống) gọi `assertMigrationTarget`: DB thử 3307 giữ nguyên điều kiện cũ; DB khác cần `MIGRATION_TARGET=host:port/db` khớp DB đang kết nối và `MIGRATION_APPROVED=deploy`; `toeic_db` cần thêm `MIGRATION_ALLOW_TOEIC_DB=approved`.

## Round 11B
Pending trước khi chạy chỉ có đúng migration này. Backup: `D:\ToeicLabTrial01\backups\round11b-pre-migration\<ts>\` (SHA256 kèm theo, restore vào scratch: 21 bảng, 709 hàng, 0 sai lệch). Hồ sơ audit giữ FK RESTRICT nên tài khoản đã xuất hiện trong audit không thể xoá cứng (ứng dụng không có chức năng xoá user).
