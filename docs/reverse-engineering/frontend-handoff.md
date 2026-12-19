# ToeicLab · Bàn giao FE-UI-02 ngày 18/12/2026

## ROUND 03

Proxy cần cho phép GET /api/subscriptions/me sau đăng nhập. Dùng [DTO và mã lỗi](subscription-proposal.md), [mã tính năng](entitlement-matrix.md) và [EP-18 Smart](personalized-learning-rules.md). 3102 trả enforcement=false, không tự khóa analytics hoặc chặn 30d/all trên FE. Khi bật, phân biệt 409 PLAN_LIMIT_EXCEEDED với stale revision, 403 FEATURE_NOT_AVAILABLE với CSRF và 429 QUOTA_EXCEEDED với rate limit. Luôn cho xem dữ liệu sau downgrade. Không suy ra gói từ role.

## BE-PROGRESS-02 · API đã mở trên Nest trial 3102

EP-01 trả streak, longestStreak, studiedToday, weeklyCalendar, weeklyActivities, daysStudiedThisWeek và lastQualifiedStudyDate. Kiểm tra availability.streaks. [Ví dụ tính ngày](study-streak.md). Không đổi EP-43.

GET /api/personalized/progress?include=metrics&range=7d trả thêm metrics.library, metrics.calendar và metrics.period. [Các khoảng hợp lệ](learning-progress.md). FE cần whitelist include, range, from và to trong proxy, không ghép wordId với metrics. Không truyền include giữ lịch sử cũ. HTTP Nest đã kiểm thử trực tiếp, chưa kiểm thử qua giao diện. Không biến null thành 0.

[FREE/PRO](subscription-proposal.md) tắt enforcement trên 3102. Chưa giới hạn lịch sử hoặc quota.

## BE-REVIEW-02 · FE-UI-04A

[EP-38–43](review-api-proposal.md) dùng lịch server. Mở proxy đúng route và bộ lọc, gửi cookie và CSRF. Giữ submissionId qua retry, tải lại khi 409. Không đồng thời chấm standalone và batch. Dùng revision từ danh sách tiến độ bộ hoặc hàng đợi. [Chuyển dữ liệu cũ](review-legacy.md) chờ duyệt.

## BE-ONBOARDING-02 · Đã mở trên trial

[GET và PATCH /api/personalized/onboarding](onboarding-proposal.md) qua HTTPS proxy. Sau login, F5 hoặc đổi thiết bị hãy GET lại, dùng persistenceMode server. PATCH gửi Origin, X-CSRF-Token, trường đã sửa và nên gửi expectedUpdatedAt bằng updatedAt lần đọc gần nhất, kể cả null. FE-UI-03 hiện chưa gửi trường này. Nếu nhận 409, giữ chỉnh sửa trên UI, tải lại hồ sơ và yêu cầu xác nhận trước khi gửi lại. Không tự ghi đè. Sau thành công đọc lại overview. availability.onboarding luôn true khi đọc được, onboardingComplete là boolean, learningGoal chỉ có khi hoàn tất.

Kiểm thử scripts/database/verify-trial.cjs --proxy đã xác nhận 84 kiểm tra HTTP trực tiếp, thêm 9 qua HTTPS gồm GET hồ sơ, PATCH 409, PATCH 200 và kiểm tra mục tiêu trên overview. Kiểm tra lưu bền bằng restart tiến trình Nest thử riêng cổng 3103. Không dùng trình duyệt tự động.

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
