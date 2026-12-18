# Triển khai • PROPOSED, chưa provision

Không tìm thấy Dockerfile, Compose, workflow deploy hoặc CLI migration trong các đường dẫn dự án đã kiểm tra. FE package.json Next 16.4.6 start cổng 3001, BE src/main.ts PORT mặc định 3000. Ứng dụng Node độc lập REA. Chưa chạy deploy hoặc xác minh image production.

|Mô hình|Ưu điểm|Điều kiện và rủi ro|
|---|---|---|
|Một VPS + Compose|Ít thành phần, một origin, phù hợp pilot|Một điểm lỗi. Cần giới hạn CPU/RAM cho FE, Nest, MySQL và xử lý audio, volume bền và backup ngoài máy|
|FE hosting riêng + BE VPS|Cache và scale FE độc lập|Chốt domain, proxy, cookie, CORS allowlist chính xác, giới hạn upload, timeout và chi phí egress|
|Managed MySQL + app hosting|Giảm vận hành snapshot, có thể có PITR|Xác minh restore, quyền DDL, TLS, private endpoint, collation và phiên bản tương thích MySQL 26.7.0. Không giả định import sang version thấp hơn an toàn|

## Điều kiện trước mở mạng

- BLOCKED public bởi DevUserGuard. Triển khai principal thực, ownership, CSRF nếu dùng cookie, rate limit và quota LLM/TTS trước khi public. Đặt TLS reverse proxy 443, frontend / và Nest /api/personalized cùng origin, giữ path. Không publish 3306 hoặc cổng app. Health trên private network. Proxy không biến mọi người dùng thành cùng identity dev.
- Chốt Node runtime tương thích, pin image và lockfile. NODE_ENV production, PORT, DB_HOST trỏ DNS nội bộ, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD từ secret manager. Không đưa DEV_USER_ID lên production. OPENAI_API_KEY và OPENAI_MODEL chỉ phía BE, chưa có biến TTS chính thức. Không đưa secret vào NEXT_PUBLIC hoặc image. Chia runtime DML, backup và migration account. Cấu hình TLS DB và pool sau duyệt, tổng pool × replicas cộng worker phải dưới giới hạn server và dành kết nối quản trị.
- Volume MySQL bền, backup mã hóa ngoài host và test restore. Script Windows chỉ dành cho local. Production cần runner phù hợp hạ tầng. Media audio/image để private object storage hoặc volume bền có backup và kiểm orphan, không phụ thuộc filesystem tạm của container. Kiểm quyền trước cấp signed URL TTL ngắn hoặc stream Range.
- Trình tự sau phê duyệt: kiểm backup và restore → kiểm drift → một migration runner → xác minh schema → Nest → probe readiness DB → Next và kiểm thử quyền, upload và đọc media → mở lưu lượng. GET /health hiện tĩnh, SELECT 1 chỉ khi startup. Cần readiness riêng, không restart hàng loạt vì DB chậm.
- Theo dõi requestId, 4xx/5xx, độ trễ, deadlock, pool, dung lượng, tuổi backup, chi phí token/audio, cache hit và lỗi provider. Không log credential, nội dung học viên hay SQL có giá trị nhạy cảm. Cảnh báo vượt ngân sách. Quay về image tương thích khi lỗi và dùng [runbook](03-migration-strategy.md) nếu drift. Chưa phê duyệt RPO, RTO, retention hay nhà cung cấp.
