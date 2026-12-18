# ToeicLab · Bàn giao FE-UI-02 ngày 18/12/2026

Bổ sung cho [danh mục API](api-contract.md) tại 88a33c2 và working tree có Auth, database và media chưa commit. [EP-01](dashboard-api-proposal.md) đã có trên Nest 3102. Xem [phân loại dữ liệu](dashboard-data-gap.md). Chưa xác nhận production readiness cho luồng nào dưới đây.

## API và bằng chứng

AppModule nạp PersonalizedModule, module này dùng AuthModule và RetrievalModule. GET / và /health nằm tại AppController. TypeORM synchronize false. Các đường dẫn nghiệp vụ bên dưới dùng prefix /api/personalized.

| Nhóm | Hiện trạng | Bằng chứng và giới hạn |
|---|---|---|
| AuthModule | POST /api/auth/register, login, logout và GET /api/auth/me | auth.entities.ts ánh xạ users, auth_identities. auth.repository.spec.ts và auth.http.spec.ts kiểm thử với mock, gồm hết hạn, idle 30 phút, đổi phiên, role, Origin, CSRF và quyền đọc bộ. HTTP MySQL cô lập đã qua |
| BE01 | CRUD sets, words và import | vocabulary.entities.ts, VocabularyRepository. Unit Excel, HTTP mock đọc bộ, người dùng đã xác nhận Postman trước Auth. CRUD với phiên thật đã qua |
| BE02 | POST sets/:id/analyze, GET sets/:id/analysis, POST words/:id/enrich | vocabulary_part_mappings, unit phân tích và retrieval |
| BE03 | GET/POST sessions, GET/PATCH sessions/:id | learning_sessions, learning_session_words. Unit LearningPlanEngine. Dùng danh sách và chi tiết cho liên kết tiếp tục học |
| BE04 | POST sessions/:id/generate, GET sessions/:id/contents, GET contents/:id | generated_contents. Unit service, validation và provider. Người dùng đã xác nhận MySQL thật với LLM giả lập trước Auth |
| Media | POST contents/:id/audio, GET contents/:id/media, GET media/:mediaId/stream | generated_media, unit mock. Chưa xác minh TTS thật |
| Progress và reviews | BE03 đọc từ đến hạn bằng SQL | Có bảng trong baseline, chưa có entity riêng hoặc API ghi tiến độ, submit attempt, tạo lịch và hoàn tất ôn. Không dùng placeholder trong detail làm metric |

## BE-AUTH-01C và BE-DASH-02

- MySQL 127.0.0.1:3307, toeiclab_migration_test, UUID khác 3306. Đã kiểm tra 14 FK, InitialToeicSchema và AuthAccounts trong lịch sử, không chạy migration. Auth draft vẫn ngoài glob. Không áp dụng kết quả cho DB nguồn.
- Sau npm run build, chạy node scripts/database/trial-backend.cjs hoặc scripts/database/start-trial-backend.ps1 trên máy trial có runtime.json được bảo vệ ngoài repo. Script xác minh UUID, datadir, host, port và database. Nest dùng HTTP loopback 3102, AUTH_MODE=session, AUTH_ORIGIN=https://localhost:3001. Không dùng root. Giữ cấu hình CSRF ổn định qua restart.
- FE dùng NEXT_PUBLIC_VOCABULARY_SOURCE=api, PERSONALIZED_BACKEND_URL=http://127.0.0.1:3102/api/personalized, AUTH_ORIGIN=https://localhost:3001. Dùng src/lib/session.ts qua HTTPS cùng origin, X-ToeicLab: session. Cookie __Host-toeiclab Secure HttpOnly SameSite=Lax. Đọc GET /api/auth/me lấy user và csrfToken, chỉ giữ token trong bộ nhớ. POST Auth kiểm tra Origin. Khi logout và ghi dữ liệu cá nhân gửi cả Origin và X-CSRF-Token. Thiếu phiên 401, sai CSRF 403, ngoài quyền 404.
- [GET /api/personalized/overview](dashboard-api-proposal.md) chạy trực tiếp trên backend. FE src/app/api/backend.ts đã cho phép GET overview và chuyển tiếp tz. src/features/personalized/services/dashboard-service.ts đọc các trường tương ứng. Hiển thị trạng thái chưa có dữ liệu theo availability. dueNow khác totalDueToday. Dùng activeSessionId mở chi tiết phiên. Hồ sơ lấy từ /api/auth/me.

## Bằng chứng

Ngày 18/12/2026, node scripts/database/verify-trial.cjs --proxy với NODE_EXTRA_CA_CERTS trỏ tới chứng chỉ công khai của FE. 53 kiểm tra HTTP trên Nest 3102 và tiến trình kiểm thử 3103 dùng cùng MySQL thật. Bao gồm register 201, trùng 409, login 200, sai mật khẩu 401, me 200, hết hạn 401, logout 204, CSRF 403, USER 403 và ADMIN 200 trên route thử chỉ có ở 3103. Restart tiến trình thử vẫn đọc được phiên và dữ liệu.

EP-04 đến EP-13 đã qua, gồm hai import đồng thời, lexical_details.extra_columns.Collocations, 404 khác chủ, 409 xóa bộ còn từ và 204 khi đủ điều kiện. EP-01 đã kiểm tra bộ trống, từ và lịch trùng, phiên đang học và hoàn tất bằng fixture MySQL. Không có scheduler hoặc luồng tiến độ mới.

Thêm 6 request HTTPS qua proxy 3001 đạt login 200, me 200, tạo bộ 201, overview?tz=UTC 200 với đúng một bộ và dueNow null, xóa bộ 204, logout 204. Client Node dùng chứng chỉ được tin cậy riêng, chưa kiểm thử giao diện trình duyệt.
