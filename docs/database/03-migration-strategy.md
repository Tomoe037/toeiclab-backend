# BE-DB-03 • TypeORM CLI

IMPLEMENTED [DataSource](../../src/database/data-source.ts) và [baseline](../../src/database/migrations/1797552000000-InitialToeicSchema.ts) tách khỏi Nest runtime. NOT RUN trên DB thật hoặc instance mới. Đã đối chiếu cả bản TS và JS qua query runner giả lập với 11 DDL nguồn. DB hiện tại chưa có history. CLI đọc DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME từ process hoặc .env bằng Node có process.loadEnvFile (máy này Node 24). Xác nhận đích phải đặt trong process, không lưu cờ duyệt vào .env. 6 entity hiện có, migration glob chỉ cùng loại TS hoặc JS. synchronize, migrationsRun, dropSchema đều false. History toeiclab_migrations tách khỏi 11 bảng. CLI có thể ghi bảng kỹ thuật, kể cả khi up sau đó từ chối DB không trống.

Initial up dùng DDL đã kiểm chứng ở [snapshot](../audit/02-database-audit.md), chỉ schema, không dữ liệu, không bộ đếm, không thông tin môi trường. Thứ tự sets → words → mappings → sessions → session_words → contents → questions → media → attempts → progress → schedules. Không dùng IF NOT EXISTS để che drift. Baseline down từ chối phá dữ liệu. Ghi checksum và mã release trong hồ sơ triển khai.

|Đích|Quy trình sau phê duyệt|
|---|---|
|Dev mới trống|Xác minh đúng DB trống, apply up thật một lần, so DDL, test fixture riêng|
|Production mới|Provision schema và quyền riêng, chạy artifact đã kiểm thử bằng một runner trước app, xác minh history và health|
|Local có dữ liệu|Backup và restore thử thành công trước. So sánh clone 11 bảng với DB trống đã apply. Chỉ khi trùng hoàn toàn và duy nhất baseline pending mới đánh dấu đã áp dụng trên clone, xác minh lại rồi trình duyệt cho DB thật|
|Có drift hoặc lịch sử không rõ|Dừng. Không fake hoặc replay DDL. Đối soát thủ công và lập kế hoạch bảo toàn cột, index, dữ liệu|

## Sau duyệt • các nhánh loại trừ nhau

Dùng terminal mới, cấp DB_USER và DB_PASSWORD riêng từ kho bí mật cho process trước khi chạy. Không để CLI trên 3307 kế thừa mật khẩu DB nguồn. Xác minh port, UUID, DB, quyền và bản release ngoài CLI. Không chạy nếu lệnh trước lỗi.

~~~powershell
# A. Only empty baseline trial, after isolation checks
$env:DB_HOST='127.0.0.1'
$env:DB_PORT='3307'
$env:DB_NAME='toeiclab_baseline_trial01'
$env:MIGRATION_TARGET='127.0.0.1:3307/toeiclab_baseline_trial01'
if (!$env:DB_USER -or !$env:DB_PASSWORD) { throw 'Inject isolated credentials first' }
npm.cmd run migration:show
npm.cmd run migration:run
npm.cmd run migration:show
~~~

So SHOW CREATE TABLE sau chuẩn hóa bộ đếm, SHOW INDEX, FK, charset, collation, NULL, defaults và CHECK với 11 bảng nguồn. Cần đúng một history InitialToeicSchema1797552000000. Sau restore riêng, nghiệm thu 11 bảng và số hàng từng bảng trước mọi ghi history. Diễn tập nhánh B trên clone bằng đích 127.0.0.1:3307/toeiclab_restore_trial01 với tài khoản clone, không bật cờ live.

~~~powershell
# B. Existing source ONLY after successful restore, schema match,
# adoption rehearsal, separate owner approval and fresh backup.
# Fresh shell with verified source migration credentials injected.
$env:DB_HOST='127.0.0.1'
$env:DB_PORT='3306'
$env:DB_NAME='toeic_db'
$env:MIGRATION_TARGET='127.0.0.1:3306/toeic_db'
$env:MIGRATION_ALLOW_TOEIC_DB='approved'
try {
  npm.cmd run migration:show
  if ($LASTEXITCODE -ne 0) { throw 'Status failed' }
  if ((Read-Host 'Type ONLY_BASELINE if the sole pending migration is InitialToeicSchema1797552000000') -cne 'ONLY_BASELINE') { throw 'Stop' }
  npm.cmd run migration:run -- --fake
  if ($LASTEXITCODE -ne 0) { throw 'Adoption failed' }
  npm.cmd run migration:show
} finally {
  Remove-Item Env:MIGRATION_ALLOW_TOEIC_DB,Env:MIGRATION_TARGET -ErrorAction SilentlyContinue
}
~~~

Không chạy B trong BE-DB-03. Xác nhận history đúng một dòng, 11 DDL nghiệp vụ và count không đổi. Production build dùng npm.cmd run build và các script migration:show:prod, migration:run:prod, migration:revert:prod trên dist. Chỉ revert migration sau baseline đã review. Tạo draft ở DB scratch có baseline bằng npm.cmd run migration:generate -- src/database/migrations/ChangeName. Chuyển draft ra ngoài glob cho đến khi review, đặc biệt cột topic và các table thiếu entity. Không áp dụng tự động.

Fake ghi history cho tất cả pending, không chạy up. Không fake thay đổi mới. Sau adoption so schema trước/sau trừ history, hash DDL chuẩn hóa chỉ bỏ AUTO_INCREMENT counter, kiểm tra count, index, FK, CHECK, enum, collation, mặc định, generated columns, triggers, routines, events và status pending. CI dựng DB rỗng và clone theo hai nhánh, so lại từng release.

Tương lai thêm thay đổi tương thích trước, backfill có checkpoint, kiểm duplicate và orphan, dual read khi cần, siết constraint sau kiểm chứng. Không sửa migration đã phát hành. MySQL có implicit commit cho DDL. Khôi phục bằng dừng writer, quay về app tương thích, sửa tiến hoặc restore vào instance mới đã xác minh, đối soát thay đổi sau backup rồi chuyển lưu lượng có phê duyệt. Không revert mù.
