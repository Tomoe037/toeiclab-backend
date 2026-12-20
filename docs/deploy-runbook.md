# Runbook deploy ToeicLab Backend (Render + MySQL ngoài + Cloudflare)

Mục tiêu: FE `https://toeiclab.tomoe046.com`, BE `https://api-toeiclab.tomoe046.com`.
Tài liệu này chỉ là hướng dẫn: **chưa có gì được tạo/deploy**. Ký hiệu: 🖱 = chỉ làm được trên giao diện web (Render, nhà cung cấp MySQL, Cloudflare); 💻 = lệnh PowerShell chạy ở máy local trong thư mục `D:\TOEIC_WEB\toeic-backend`.

Thứ tự bắt buộc: **A. MySQL → B. Migration → C. Render (env + deploy) → D. Health → E. Domain → F. ADMIN + seed → G. Kiểm tra cuối**. Migration phải xong trước khi deploy lần đầu, vì health check của Render (`/health/ready`) cần DB sẵn sàng.

## 0. Chuẩn bị (một lần)
- Cần: Node 24 (phiên bản đã kiểm thử), `npm ci` đã chạy ở máy local, `curl.exe` (có sẵn Windows 10/11).
- Không ghi mật khẩu vào lệnh hay file. Mọi mật khẩu nhập bằng `Read-Host -AsSecureString` (xem mục B).
- Build riêng để không đè `dist/` đang dùng cho dev (3106):
```powershell
npx tsc -p tsconfig.build.json --outDir dist-deploy
```
(Nếu `git status` hiện `dist-deploy/`, đừng add/commit; xoá sau khi xong.)

> Dùng TiDB Cloud (cổng 4000)? Đọc `docs/deploy-tidb.md` (rủi ro migration, pool, script `scripts/database/deploy-db.ps1` làm các mục B và F có hỏi từng bước).

## A. MySQL production 🖱
Render **không** có MySQL managed. Dùng MySQL ngoài, yêu cầu:
- **MySQL 8.0+** (migration dùng collation `utf8mb4_0900_ai_ci`, cột JSON, khóa ngoại). MariaDB hoặc DB "tương thích MySQL" chưa được kiểm thử, **không dùng nếu chưa thử**.
- Bắt buộc TLS. Tạo database **rỗng**, tên khuyến nghị `toeiclab` (không dùng tên `toeic_db`: tên này bị chặn thêm một lớp bảo vệ).
- Tạo user riêng cho ứng dụng (quyền SELECT/INSERT/UPDATE/DELETE/CREATE/ALTER/INDEX/DROP/REFERENCES trên DB đó; không dùng root).
- Ghi lại: `host`, `port`, `database`, `user`, `password`, và **CA certificate** (file `.pem`) nếu nhà cung cấp phát riêng (không phải CA công cộng).
- Nếu nhà cung cấp có "IP allowlist": thêm IP máy bạn (để chạy migration) và IP outbound của dịch vụ Render (xem Render → Service → Connect → Outbound). Nếu không thêm, backend sẽ không kết nối được.

## B. Migration lên DB rỗng 💻
Có 6 migration (Initial → AuthAccounts → Review → Plan → ExamAttempts → AdminContentAudit). Guard bắt buộc `MIGRATION_TARGET` (phải trùng DB đang nối) và `MIGRATION_APPROVED=deploy`, nếu thiếu/sai lệnh dừng trước khi ghi.

```powershell
cd D:\TOEIC_WEB\toeic-backend
$env:DB_HOST='<host>'; $env:DB_PORT='3306'; $env:DB_NAME='toeiclab'; $env:DB_USER='<user>'
$env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host 'DB password' -AsSecureString)))
$env:DB_SSL = 'true'
# Chỉ khi nhà cung cấp đưa file CA riêng (dán PEM thành 1 dòng với \n):
$env:DB_SSL_CA = (Get-Content .\ca.pem -Raw).Trim() -replace "\r?\n", '\n'
$env:MIGRATION_TARGET = "$($env:DB_HOST):$($env:DB_PORT)/$($env:DB_NAME)"
$env:MIGRATION_APPROVED = 'deploy'

# 1) KIỂM TRA TRƯỚC KHI GHI (không thay đổi gì): phải thấy 6 dòng [ ] và đúng host/DB
Write-Host "Đích: $env:MIGRATION_TARGET"
npx typeorm migration:show -d dist-deploy/database/data-source.js

# 2) Ghi thật (chỉ chạy khi bước 1 đúng host/DB và DB còn rỗng)
npx typeorm migration:run -d dist-deploy/database/data-source.js

# 3) Xác nhận: 6 dòng [X]
npx typeorm migration:show -d dist-deploy/database/data-source.js
```
Dấu hiệu lỗi và cách xử lý:
- `Verify DB settings and explicitly set MIGRATION_TARGET` → `MIGRATION_TARGET` không trùng `DB_HOST:DB_PORT/DB_NAME`.
- Lỗi chứng chỉ / `self-signed` → thiếu hoặc sai `DB_SSL_CA`.
- `ETIMEDOUT/ECONNREFUSED` → IP allowlist hoặc sai host/port.
- Chạy lại `migration:run` an toàn (đã chạy rồi thì bỏ qua). **Đừng** chạy lên DB có dữ liệu thật mà chưa backup.
Giữ nguyên cửa sổ PowerShell này để dùng cho mục F; **đóng nó sau cùng** (xóa mật khẩu: `Remove-Item Env:DB_PASSWORD`).

## C. Render: tạo dịch vụ 🖱
Cách 1 (khuyến nghị cho người mới, làm tay): Render Dashboard → **New + → Web Service** → chọn repo GitHub (cần đã push; việc push do bạn quyết định) → nhập:
- Runtime: **Node**. Branch: nhánh deploy.
- Build Command: `npm ci --include=dev && npm run build`
  (bắt buộc `--include=dev` vì build cần `@nestjs/cli`/`typescript` trong devDependencies; Render đặt `NODE_ENV=production` nên `npm ci` thường sẽ bỏ qua devDependencies và build lỗi `nest: not found`).
- Start Command: `npm run start:prod`
- Health Check Path: `/health/ready`
- Instance type: xem mục "Ổ đĩa" bên dưới.
- Auto-Deploy: **Off**.
Cách 2: Blueprint từ `render.yaml` (đã sửa build command/Node/mock). `render.yaml` khai báo disk, **chỉ chạy trên gói trả phí**; trên free hãy xoá khối `disk:` và dòng `MEDIA_STORAGE_DIR` trước.

### Biến môi trường (Render → Service → Environment) 🖱
| Tên | Giá trị | Ghi chú |
|---|---|---|
| `PORT` | **không đặt** | Render tự cấp; BE nghe `0.0.0.0:$PORT` |
| `NODE_ENV` | `production` | |
| `NODE_VERSION` | `24.11.1` | phiên bản đã kiểm thử |
| `TRUST_PROXY` | `1` | Render đứng sau 1 proxy; thiếu thì cookie/IP sai |
| `AUTH_MODE` | `session` | bắt buộc |
| `AUTH_ORIGIN` | `https://toeiclab.tomoe046.com` | origin của FE: https, không dấu `/` cuối, đúng từng ký tự |
| `AUTH_CSRF_SECRET` | chuỗi ngẫu nhiên ≥ 32 ký tự (secret) | tạo: `[Convert]::ToBase64String((1..48 \| ForEach-Object { Get-Random -Max 256 }))` hoặc nút **Generate** của Render |
| `DB_HOST` `DB_PORT` `DB_NAME` `DB_USER` | theo mục A | |
| `DB_PASSWORD` | secret | |
| `DB_SSL` | `true` | xác thực chứng chỉ server |
| `DB_SSL_CA` | PEM, newline viết thành `\n` | chỉ khi CA riêng |
| `EXAM_STORE` | `mysql` | `fixture` bị bỏ qua ngoài development |
| `CONTENT_STORE` | `mysql` | bật CRUD học liệu Admin; cần migration xong |
| `PLAN_ENFORCEMENT` | `true` hoặc `false` | `true` = giới hạn hạn mức FREE/PRO |
| `CONTENT_PROVIDER` | `mock` | `openai` cần `OPENAI_API_KEY`+`OPENAI_MODEL` (trả phí) |
| `TTS_PROVIDER` | `mock` | audio im lặng, chỉ demo |
| `VOCAB_AI_ENABLED` | không đặt (hoặc `false`) | chỉ `true` mới bật AI từ vựng |
| `MEDIA_STORAGE_DIR` | `/var/data/media` nếu có Disk | xem dưới |

Không đặt: `DEV_USER_ID` (phải để trống), `MIGRATION_*` (chỉ dùng ở máy local).

### Ổ đĩa bền (media) — rủi ro 🖱
- Audio sinh ra được ghi vào `MEDIA_STORAGE_DIR`. **Gói free của Render không có Persistent Disk**: hệ thống file bị xoá mỗi lần deploy/restart (và dịch vụ free "ngủ" sau thời gian không dùng, khởi động lại sau ~1 phút). Hệ quả: file audio mất, bản ghi media trong DB còn nhưng file không còn → phát audio lỗi 404 cho tới khi sinh lại. Học liệu, tài khoản, bài làm nằm trong MySQL nên **không mất**.
- Nếu demo chỉ dùng `TTS_PROVIDER=mock` thì chấp nhận được: bỏ trống `MEDIA_STORAGE_DIR` (mặc định thư mục tạm của user chạy dịch vụ) hoặc đặt `/tmp/toeiclab-media`.
- Cần audio bền: dùng gói trả phí + Disk (mount `/var/data`, đặt `MEDIA_STORAGE_DIR=/var/data/media`). Lưu ý: dịch vụ có Disk không scale ngang và deploy có khoảng ngắt ngắn.
- Gói free còn: giới hạn giờ chạy tháng, cold start làm request đầu chậm; không phù hợp demo trực tiếp có người chấm. Nên dùng gói trả phí nhỏ trong ngày demo.

Bấm **Create Web Service** → Render build và deploy. Xem tab **Logs**: phải thấy `Nest application successfully started`.

## D. Health / readiness sau deploy 💻
Thay `<svc>` bằng tên miền Render cấp (dạng `toeiclab-backend.onrender.com`; chưa cần domain riêng).
```powershell
curl.exe -s -i https://<svc>/health/ready
```
Kỳ vọng: `HTTP/1.1 200`, body `{"status":"ok","database":"up","modes":{"auth":"session","examStore":"mysql","content":"mock","tts":"mock","planEnforcement":true,...}}`.
Kiểm tra bảo mật nhanh:
```powershell
curl.exe -s -o NUL -w "anon exams=%{http_code}`n" https://<svc>/api/exams            # 401
curl.exe -s -o NUL -w "anon admin=%{http_code}`n" https://<svc>/api/admin/content     # 401
curl.exe -s -o NUL -w "bad origin=%{http_code}`n" -X POST https://<svc>/api/auth/login -H "Origin: https://evil.example" -H "Content-Type: application/json" -d "{}"   # 403
```
Lỗi thường gặp: `503 {"database":"down"}` → sai DB_* / chưa allowlist IP Render / thiếu `DB_SSL_CA`; Deploy failed ở build → xem mục build command; 502 lâu → `PORT` bị đặt cứng (xoá biến `PORT`).

## E. Gắn domain `api-toeiclab.tomoe046.com` 🖱
1. Render → Service → **Settings → Custom Domains → Add Custom Domain** → nhập `api-toeiclab.tomoe046.com`. Render hiển thị bản ghi CNAME cần tạo (đích dạng `<svc>.onrender.com`).
2. Cloudflare → chọn zone `tomoe046.com` → **DNS → Records → Add record**: Type `CNAME`, Name `api-toeiclab`, Target = giá trị Render đưa ra, **Proxy status = DNS only (đám mây xám)**.
3. Quay lại Render bấm **Verify**; chờ chứng chỉ TLS cấp xong (vài phút, trạng thái "Certificate issued").
4. Chỉ sau khi hoạt động mới (tuỳ chọn) bật proxy cam; khi đó Cloudflare → **SSL/TLS → Overview** phải là **Full (strict)** (không dùng Flexible: gây vòng lặp redirect).
5. Kiểm tra: `curl.exe -s -i https://api-toeiclab.tomoe046.com/health/ready` → 200.
Việc FE: FE `https://toeiclab.tomoe046.com` phải **proxy `/api/*` cùng origin** sang `https://api-toeiclab.tomoe046.com/api/*` và giữ nguyên header `Origin` của trình duyệt. Cookie `__Host-toeiclab` là host-only (Secure, không Domain), nên gọi thẳng cross-origin từ trình duyệt sẽ không đăng nhập được. Không bật CORS wildcard. (Phần này thuộc cấu hình FE/hosting FE, không sửa trong repo BE.)

## F. Tạo ADMIN và seed demo 💻
1. Mở FE (hoặc POST thẳng) **đăng ký** tài khoản quản trị bình thường (email thật của bạn). Tài khoản phải tồn tại trước khi cấp quyền.
2. Dùng cửa sổ PowerShell ở mục B (còn `DB_*`, `DB_SSL`, `DB_SSL_CA`). Cấp ADMIN (dry-run mặc định):
```powershell
node scripts/admin/grant-admin.cjs --email <email-admin>
# Kiểm tra dòng "Target database" đúng host/DB rồi mới ghi:
node scripts/admin/grant-admin.cjs --email <email-admin> --execute --confirm <email-admin> --target "$($env:DB_HOST):$($env:DB_PORT)/$($env:DB_NAME)"
```
3. Seed học liệu demo (đọc validator từ build riêng; dry-run mặc định; không ghi đè mục đã có):
```powershell
$env:DIST_DIR = 'dist-deploy'
node scripts/database/seed-demo-content.cjs --actor-email <email-admin> --status published
# Dry-run phải in đúng host/UUID/DB và new=10/1/2/2. Rồi ghi thật:
node scripts/database/seed-demo-content.cjs --actor-email <email-admin> --status published --execute --confirm $env:DB_NAME --target "$($env:DB_HOST):$($env:DB_PORT)/$($env:DB_NAME)"
```
4. Dọn secret: `Remove-Item Env:DB_PASSWORD, Env:DB_SSL_CA, Env:MIGRATION_APPROVED`.
Đăng xuất/đăng nhập lại trên FE để nhận quyền ADMIN.

## G. Kiểm tra cuối (5 phút)
- `GET /health/ready` = 200 (mục D); đăng nhập qua FE được; vào trang Admin thấy dashboard.
- Admin → Content: thấy 10 bài Grammar managed, đề `demo-reading-01`, 2 Writing, 2 Speaking; học viên thấy `GET /api/grammar` có 27 chủ đề.
- Học viên làm thử đề Part 5: đáp án chỉ hiện sau khi nộp.

## H. Rollback
| Tình huống | Hành động |
|---|---|
| Deploy mới lỗi (code) | 🖱 Render → **Events/Deploys** → deploy trước đó → **Rollback**. Database không bị đổi bởi deploy. |
| Biến môi trường sai | 🖱 sửa Environment → Save → **Manual Deploy**. Health `/health/ready` cho biết DB/mode. |
| Seed sai nội dung | Dùng Admin để **archive** từng mục (hoặc `POST .../status` `archived`); mục archived biến mất khỏi học viên. Không xóa cứng; seed chạy lại không nhân đôi. |
| Cần tắt CRUD học liệu | Đặt `CONTENT_STORE` rỗng/xoá → redeploy: BE về bank tĩnh (dữ liệu DB còn nguyên). |
| Migration hỏng giữa chừng | **Không** `DROP` tay trên DB có dữ liệu. DB rỗng/mới: xoá database và tạo lại rồi chạy lại mục B. DB đã có dữ liệu: khôi phục từ backup của nhà cung cấp (nên bật/chụp snapshot trước khi chạy B). |
| Domain lỗi | 🖱 Cloudflare: xoá/đổi bản ghi CNAME `api-toeiclab` về DNS only; FE tạm trỏ về URL `*.onrender.com`. |
| Khẩn cấp (lộ secret/lỗi bảo mật) | 🖱 Render → **Suspend** service; đổi `AUTH_CSRF_SECRET` (làm mọi phiên đăng nhập mất hiệu lực) và mật khẩu DB; deploy lại. |

## Giới hạn đã biết
- Chưa kiểm thử trên Linux/Render thực tế và trên MySQL của nhà cung cấp cụ thể (đã kiểm thử với MySQL 8-tương-đương 3307 có TLS).
- Audio không bền nếu không có Disk (mục C). AI/TTS thật chưa bật (mock).
- Tài khoản đã xuất hiện trong audit không thể xoá cứng (FK RESTRICT).
