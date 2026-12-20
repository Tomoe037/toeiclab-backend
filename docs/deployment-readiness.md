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

## Round 11B — cấu hình mục tiêu (chưa deploy, chưa đổi DNS)
- FE `https://toeiclab.tomoe046.com`, BE `https://api-toeiclab.tomoe046.com` (custom domain trên Render, thêm sau).
- `AUTH_ORIGIN=https://toeiclab.tomoe046.com` (đã ghi trong `render.yaml`). BE so khớp header `Origin` nên proxy FE phải chuyển tiếp `Origin`; cookie `__Host-toeiclab` là host-only, Secure, SameSite=Lax nên FE bắt buộc proxy cùng origin, không bật CORS.
- `TRUST_PROXY=1`, `PORT` do Render cấp (BE nghe `0.0.0.0`), health `/health/ready`, `DB_SSL=true` (+ `DB_SSL_CA` nếu CA riêng; TLS xác thực chứng chỉ, kiểm chứng: server không có TLS hợp lệ thì BE không lên).
- `MEDIA_STORAGE_DIR=/var/data/media` (disk Render). Code dùng `path.resolve`/`path.sep`, chuẩn hoá khoá về `/` và chặn `..`, nên chạy được trên Linux; chưa chạy thực tế trên Linux trong phiên này.
- Mã nguồn không còn `localhost`/đường dẫn Windows; trial guard chỉ chặn nhầm DB, không dùng khi `MIGRATION_TARGET` khác. `render.yaml` không chứa secret.
- Migration lên DB mới: chuỗi 6 migration đã chạy thành công trên DB trống (scratch). Content + audit tables nay nằm trong `src/database/migrations/` (đã gỡ khỏi `drafts/`).
- Đã áp dụng trên `127.0.0.1:3307/toeiclab_migration_test` (Round 11B), backup trước migration: `D:\ToeicLabTrial01\backups\round11b-pre-migration\`.
- Việc còn lại trước khi deploy thật: tạo MySQL ngoài có TLS, điền secret, chạy migration với `MIGRATION_TARGET`/`MIGRATION_APPROVED=deploy`, CLI cấp ADMIN, gắn domain, cấu hình proxy FE.

## Round 13A — Gói học liệu demo và seed
Gói tự biên soạn (official=false, `source: manual`, `provenance` ghi rõ không phải đề chính thức, không sao chép ETS/nhà xuất bản) nằm ở `docs/samples/content/demo-pack/`: 10 chủ đề Grammar mới (tổng 27 với 17 bài tĩnh), 1 bộ Exam đọc `demo-reading-01` (Part 5: 37 câu; Part 6: 4 đoạn, 16 câu; Part 7: 4 nhóm, 15 câu, có nhóm 2 và 3 đoạn; mỗi câu có đáp án + giải thích tiếng Việt), 2 đề Writing (picture-sentence, email-response), 2 đề Speaking (describe-picture, respond-information). 10 chủ đề Grammar mới thuộc `grammarExtra` (chỉ có dưới dạng nội dung quản lý; 17 chủ đề lõi vẫn là bài tĩnh).

Seed (`scripts/database/seed-demo-content.cjs`): mặc định dry-run; cần `--execute --confirm <tên DB> --target <host:port/db>` để ghi; chạy qua chính validator của build; idempotent (mục đã có `(type, slug)` được bỏ qua, không bao giờ ghi đè); ghi `admin_audit_log` (`content.import`, `demo-pack`); in host/port/UUID/DB trước khi ghi; yêu cầu hai bảng content đã tồn tại và `--actor-email` là một ADMIN ACTIVE. Mặc định hàng mới là `draft`; thêm `--status published` để học viên thấy ngay.
```powershell
# DB production: dùng cùng biến DB_* như grant-admin (mật khẩu nhập bằng Read-Host -AsSecureString, không để trong lệnh)
$env:DB_HOST='<host>'; $env:DB_PORT='3306'; $env:DB_NAME='<db>'; $env:DB_USER='<user>'; $env:DB_SSL='true'
$env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host 'DB password' -AsSecureString)))
npm run build                                   # seed đọc validator từ dist (hoặc $env:DIST_DIR='<thư mục build riêng>')
node scripts/database/seed-demo-content.cjs --actor-email <admin email> --status published            # dry-run
node scripts/database/seed-demo-content.cjs --actor-email <admin email> --status published --execute --confirm <db> --target "<host>:3306/<db>"
Remove-Item Env:DB_PASSWORD
```
Điều kiện: đã áp dụng migration `AdminContentAudit`, có tài khoản ADMIN (CLI `grant-admin.cjs`), và backend bật `CONTENT_STORE=mysql` thì học viên mới thấy nội dung. Gỡ nội dung demo: dùng API Admin để archive từng mục (không xóa cứng).
- Runbook từng bước (Render + MySQL ngoài + Cloudflare): `docs/deploy-runbook.md`.
