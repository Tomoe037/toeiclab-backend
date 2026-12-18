# Backup và phục hồi thử trên Windows

BE-DB-02 • PASS backup ứng dụng 18/12/2026, NOT RUN restore. Bản hợp lệ 12.807 byte, SHA256 đã kiểm tra độc lập với manifest trong cùng lượt. Đường dẫn và hash bàn giao riêng cho chủ dự án. Kiểm tra không đọc ra màn hình dữ liệu bản ghi cho thấy 11 CREATE TABLE, 13 FK, 2 INSERT, footer hoàn thành, không thấy chuyển schema. Lần đầu dừng do chính sách masking toàn server. Không dùng thư mục thiếu manifest. Bản mới dùng --skip-masking-policies trên 26.7, không gồm chính sách cấp server. Không đổi grant. Tùy chọn -ClientOptionFile nhận file client MySQL tạm ngoài repo, ACL riêng, xóa ngay sau lệnh. Ưu tiên login path cho vận hành thường xuyên.

 Máy có mysql, mysqldump, mysql_config_editor 26.7.0 đúng phiên bản server trong thư mục bin dưới đây, ngoài PATH. Có Workbench ở D:\Program Files All\MySQL\MySQL Workbench. Ưu tiên CLI để kiểm tra exit code và hash. Windows PowerShell 5.1 chặn script theo mặc định ở máy này. Sau khi duyệt file, nếu chính sách máy cho phép, dùng RemoteSigned chỉ cho process hiện tại.

## Lệnh chạy sau khi duyệt

Chạy từ root backend. DBA chuẩn bị trước thư mục D:\ToeicLab-Backups\MySQL ngoài Git, mã hóa ổ đĩa, ACL chỉ người sao lưu và quản trị, không junction vào repo. Chuẩn bị tài khoản toeiclab_backup chỉ đọc đúng DB và có quyền xem metadata, SHOW VIEW, TRIGGER, EVENT và routine cần thiết theo đối tượng thực tế. Không dùng admin ứng dụng. Xác nhận quyền liệt kê đầy đủ, đủ chỗ, không DDL trong khi dump. Không dùng MYSQL_PWD, không truyền mật khẩu qua argv. Login path lưu cục bộ dạng che giấu, không thay thế secret vault, bảo vệ hồ sơ Windows theo [MySQL login paths](https://dev.mysql.com/doc/refman/8.4/en/mysql-config-editor.html).

~~~powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned -Force
$bin = 'D:\Program Files All\MySQL\MySQL Server 26.7\bin'
& "$bin\mysql_config_editor.exe" set --login-path=toeiclab-backup --host=127.0.0.1 --port=3306 --user=toeiclab_backup --password
if ($LASTEXITCODE -ne 0) { throw 'Login path failed' }
$b = .\scripts\database\backup-db.ps1
$b | Format-List
.\scripts\database\verify-backup.ps1 -File $b.File -ExpectedSha256 $b.SHA256
~~~

Chỉ nhập mật khẩu ở prompt native. Lưu hash riêng ở nơi tin cậy. [backup-db.ps1](../../scripts/database/backup-db.ps1) dùng thư mục UTC + GUID duy nhất cho mỗi lần, tên đầy đủ chứa timestamp, file toeic_db.dump và toeic_db.dump.json. Native --result-file và utf8mb4 tránh đổi encoding PowerShell. --single-transaction và --quick cho InnoDB, --hex-blob, GTID purged OFF, không CREATE DATABASE, không thêm lệnh xóa bảng, gồm routines/triggers/events. Không bao gồm tài khoản, grants hoặc file media. [verify-backup.ps1](../../scripts/database/verify-backup.ps1) đối chiếu manifest, bytes và SHA256. Không dùng backup lỗi hoặc thiếu manifest. Hash không chứng minh phục hồi thành công. Không import SQL không rõ nguồn gốc.

## Dựng môi trường thử sau khi chủ dự án duyệt riêng

Chưa thấy Docker Desktop, docker CLI hay listener 3307. Dùng mysqld 26.7 hiện có thay vì cài thêm. Chỉ dùng thư mục hoàn toàn mới dưới hồ sơ Windows riêng, ACL hạn chế. Giữ nhật ký khởi tạo kín vì có mật khẩu tạm của instance mới. Không xuất nhật ký lên chat. Không cài service. Không dùng --initialize-insecure.

~~~powershell
$bin = 'D:\Program Files All\MySQL\MySQL Server 26.7\bin'
$lab = Join-Path $env:LOCALAPPDATA 'ToeicLabRestoreTrial01'
if ((Test-Path -LiteralPath $lab) -or (Get-NetTCPConnection -LocalPort 3307 -State Listen -ErrorAction SilentlyContinue)) { throw 'Target is not free' }
New-Item -ItemType Directory -Path $lab -ErrorAction Stop | Out-Null
$opts = @('--no-defaults', "--basedir=$(Split-Path $bin)", "--datadir=$lab\data", "--log-error=$lab\server.err", '--bind-address=127.0.0.1', '--port=3307', '--mysqlx=OFF', '--event-scheduler=OFF', '--skip-log-bin', '--secure-file-priv=NULL')
& "$bin\mysqld.exe" @opts --initialize
if ($LASTEXITCODE -ne 0) { throw 'Initialization failed' }
& "$bin\mysqld.exe" @opts
~~~

Giữ terminal server mở. Từ Workbench kết nối riêng 127.0.0.1:3307 bằng tài khoản quản trị instance mới, đổi mật khẩu tạm qua giao diện, kiểm tra port và UUID khác nguồn trước mọi ghi. Chỉ trên instance này, chạy lần lượt sau duyệt:

~~~sql
SELECT @@port, @@server_uuid, @@event_scheduler;
CREATE DATABASE toeiclab_restore_trial01 CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE toeiclab_baseline_trial01 CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
~~~

Tạo user test bằng Workbench Users and Privileges, giới hạn localhost và quyền CREATE, REFERENCES, SELECT, INSERT trên đúng schema restore (không quyền global). Tài khoản migration riêng chỉ cho schema baseline. Không dùng mật khẩu nguồn. Nếu cần rehearsal adoption, cấp quyền migration trên clone riêng sau khi đã đối chiếu restore. Mở PowerShell thứ hai trong root repo, đặt lại $bin và policy process như trên.

## Phục hồi thử sau khi bản sao được xác thực

DBA phải chuẩn bị **instance riêng**, cùng version, loopback 3307, UUID khác, event_scheduler OFF, không có toeic_db và không nối vào app. Tạo sẵn schema trống toeiclab_restore_trial01 utf8mb4_0900_ai_ci cùng tài khoản toeiclab_restore chỉ có quyền trên schema đó, không quyền FILE, global hay truy cập nguồn. Cô lập network và người dùng khác. Không chạy trên máy chủ nguồn chỉ bằng đổi tên DB. Duyệt nội dung DDL, DEFINER và schema được tham chiếu trước khi nhập. Script từ chối manifest có đối tượng lập trình, cần diễn tập riêng trong sandbox trước khi cho phép. Không dùng lịch hoặc event thật.

~~~powershell
& "$bin\mysql_config_editor.exe" set --login-path=toeiclab-restore --host=127.0.0.1 --port=3307 --user=toeiclab_restore --password
if ($LASTEXITCODE -ne 0) { throw 'Login path failed' }
$file = Read-Host 'Full path to toeic_db.dump'
$hash = Read-Host 'SHA256 from trusted separate record'
.\scripts\database\verify-backup.ps1 -File $file -ExpectedSha256 $hash
.\scripts\database\restore-test-db.ps1 -File $file -ExpectedSha256 $hash -TestDatabase toeiclab_restore_trial01 -TestPort 3307
~~~

[restore-test-db.ps1](../../scripts/database/restore-test-db.ps1) kiểm tra lại hash khi đang giữ file đọc, khóa tên, cổng, UUID và đích trống, truyền byte vào stdin mysql, kiểm mã thoát và số bảng. Không dùng --force. Nếu lỗi, cô lập đích dở dang, dùng đích trống khác sau điều tra. SQL DDL không rollback toàn bộ. Để nghiệm thu, đối chiếu DDL, FK, UNIQUE, count và orphan bằng aggregate tại cùng mốc backup, thử round trip Unicode trên fixture riêng và kiểm tra app chỉ đọc trên clone. Ghi RTO thực đo. Lịch đề xuất hằng ngày và trước migration, thêm bản mã hóa ngoài máy, kiểm tra restore định kỳ, chốt RPO và retention trước production.
