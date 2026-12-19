# Deployment readiness (ToeicLab backend)

Trạng thái kiểm tra ở môi trường cô lập (MySQL 3307). Chưa deploy, chưa đổi hạ tầng.

## Đã xác minh
- `npm run build` rồi `node dist/main` khởi động được với env production; `/health` 200, `/health/ready` 200 (DB up, cờ mock/real).
- Cookie phiên `Secure`, `HttpOnly`, `SameSite=Lax`; CSRF HMAC cho mọi ghi; kiểm Origin chính xác.
- `.env.example` không chứa secret, liệt kê đủ biến.

## Checklist trước khi deploy
1. **Env bắt buộc**: `AUTH_MODE=session`, `AUTH_ORIGIN` (https, đúng origin FE), `AUTH_CSRF_SECRET` (>=32 byte ngẫu nhiên), `DB_*`, `EXAM_STORE=mysql`, `MEDIA_STORAGE_DIR` (ngoài repo, ghi được). Để trống `DEV_USER_ID`.
2. **HTTPS + same-origin**: cookie `Secure` nên bắt buộc HTTPS. Backend không bật CORS; FE phải gọi qua reverse proxy cùng origin. Đặt proxy chuyển `Origin` nguyên vẹn. Chưa cấu hình `trust proxy`; cần nếu dùng IP thật cho rate limit đăng nhập.
3. **Migration** (cập nhật Round 11): chuỗi baseline cho DB trống gồm Initial, AuthAccounts, Review, Plan, ExamAttempts. AuthAccounts đã nằm trong `migrations/` (cùng tên, lịch sử 3307 giữ nguyên). Đã chạy thử trên DB scratch trống: schema giống hệt DB thử. Lệnh: `MIGRATION_TARGET=host:port/db MIGRATION_APPROVED=deploy npm run migration:run:prod`. Guard dùng chung `src/database/migration-guard.ts`: DB thử 3307 giữ điều kiện cũ; DB khác bắt buộc cả hai biến trên và tên DB khớp. Migration admin/content/audit còn ở `drafts/` chờ duyệt (xem `docs/database/round11-migration-review.md`).
4. **ADMIN đầu tiên**: dùng CLI `scripts/admin/grant-admin.cjs` (không có API). Tài khoản phải đăng ký trước. Mặc định dry-run. PowerShell (không để mật khẩu trong lệnh hay lịch sử):
   ```powershell
   $env:DB_HOST='<host>'; $env:DB_PORT='3306'; $env:DB_NAME='<db>'; $env:DB_USER='<user>'
   $env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host 'DB password' -AsSecureString)))
   $env:DB_SSL='true'   # managed MySQL
   node scripts/admin/grant-admin.cjs --email admin@example.com                      # dry-run
   node scripts/admin/grant-admin.cjs --email admin@example.com --execute --confirm admin@example.com --target "<host>:3306/<db>"
   Remove-Item Env:DB_PASSWORD
   ```
   Cần `--confirm` đúng email/ID và `--target` đúng `host:port/db`. Người được cấp đăng nhập lại.
5. **Mock vs thật**: `CONTENT_PROVIDER` (mock|openai), `TTS_PROVIDER` (mock = WAV im lặng), AI chấm Writing/Speaking chưa có (luôn `assessmentUnavailable`). Dùng `GET /health/ready` xem cờ `modes`. Không đặt `mock` ở production.
6. **Quota**: `PLAN_ENFORCEMENT=true` chỉ bật sau khi có tài khoản ADMIN để cấp PRO.
7. **Media**: audio sinh ra nằm ở `MEDIA_STORAGE_DIR` (mặc định `~/.toeiclab/private-media`); cần sao lưu và đủ dung lượng. Ghi âm Speaking không lên server.
8. **Backup**: backup + restore verification trước mỗi migration (script `scripts/database`).
9. **Render + MySQL**: `render.yaml` (chưa áp dụng) khai báo web service, health `/health/ready`, `TRUST_PROXY=1`, `DB_SSL=true`, disk cho media; secret nhập ở dashboard. Render không có MySQL managed: dùng MySQL 8 ngoài (TLS). FE phải đi qua proxy cùng origin; không bật CORS wildcard. Không dùng `localhost` hay đường dẫn Windows trong env production.
10. **Chưa có**: bảng `content_items`/`admin_audit_log` (draft chờ duyệt: CRUD học liệu và audit tự bật khi có bảng và `CONTENT_STORE=mysql`), rate limit cho API admin, rotate secret.
11. **Sau khi build mới**: tiến trình đang chạy phải restart mới có route mới.
