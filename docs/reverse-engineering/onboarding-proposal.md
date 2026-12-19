# BE-ONBOARDING-02 · Hồ sơ học tập đã triển khai

GET/PATCH đã chạy với MySQL trial. Căn cứ vào FE src/features/personalized/types/onboarding.ts, components/onboarding-wizard.tsx, services/onboarding-service.ts, handoff REA-04C và BE src/auth/auth.entities.ts. Khi đăng nhập, server là nguồn chính. Không nhập tự động dữ liệu demo theo ID hoặc email.

## Hồ sơ theo tài khoản

Dùng users.preferences JSON NULL đã khai báo trong AuthAccounts và User. Dành riêng khóa onboardingV1 cho một hồ sơ và một mục tiêu hiện tại. Không cần bảng draft, FK, unique hoặc index mới. PK users.id BIGINT UNSIGNED đảm bảo một hàng mỗi chủ. auth_identities.user_id đã tham chiếu users.id, mọi danh tính cùng tài khoản đọc cùng hồ sơ. Không tìm theo email, không lưu lại role, email hoặc mật khẩu. Không dùng users.updated_at làm mốc hồ sơ vì Auth cập nhật phiên.

Không cần migration onboarding. Điều kiện kích hoạt là đích đã có schema Auth được duyệt, đối chiếu SHOW CREATE TABLE users và kiểm tra kiểu preferences. Auth draft vẫn ngoài glob. Nếu thiếu schema thì dừng kích hoạt và theo quy trình backup, restore, thử cô lập và duyệt Auth riêng. Không backfill. Khi tắt tính năng giữ nguyên JSON, phiên BE03 và Auth cũ tiếp tục đọc như trước.

Đọc đúng users.id từ SessionGuard. GET thiếu khóa hoặc cột NULL trả trạng thái ban đầu. Với JSON sai cấu trúc, không ghi đè, báo lỗi nội bộ đã lọc. PATCH trong transaction khóa hàng users theo PK, đọc lại, áp dụng applyOnboarding rồi chỉ thay onboardingV1 khi có thay đổi, giữ các khóa khác. Không trả toàn bộ preferences của users. Hai thiết bị ghi hai trường khác nhau giữ cả hai. Cùng trường không có phiên bản thì lần ghi sau thắng. Không giữ khóa trong lúc chờ client. Chỉ tách bảng khi cần nhiều mục tiêu, lịch sử hoặc truy vấn thống kê theo trường.

## Hợp đồng HTTP

Hồ sơ tài khoản dùng GET /api/auth/me. Dưới /api/personalized chỉ thêm GET và PATCH /onboarding theo handoff FE. Dùng SessionGuard, cookie HttpOnly Secure, Cache-Control private, no-store. GET không có query. PATCH yêu cầu Origin hợp lệ và X-CSRF-Token. Cấm userId, role, status, completedSteps, timestamps và persistenceMode trong body. Giữ lỗi Nest 400 khi sai dữ liệu, 401 khi thiếu phiên, 403 khi sai Origin hoặc CSRF và 409 khi cố mở lại hoặc gửi xác nhận khác sau hoàn tất.

GET và PATCH trả 200 với OnboardingRecord. Sau login hoặc F5 gọi GET để khôi phục. Ví dụ trước khi lưu lần đầu

```json
{"status":"not_started","currentStep":1,"completedSteps":[],"preferences":{},"updatedAt":null,"completedAt":null,"persistenceMode":"server"}
```

PATCH lưu một phần, trường thiếu giữ nguyên, mảng thay thế toàn bộ. Ví dụ chuyển sang bước 2

```json
{"currentStep":2,"preferences":{"examTrack":"toeic_lr"}}
```

PATCH xác nhận sau khi đã chọn bài thi

```json
{"complete":true,"preferences":{"targetScore":700,"noExamDate":true,"purposes":["graduation"],"proficiency":"unknown","dailyMinutes":30,"studyFrequency":"5_days","preferredActivities":["reading","quiz"]}}
```

Sau đó sửa mục tiêu bằng `{"preferences":{"targetScore":750}}`. Server giữ completedAt ban đầu. Gửi lại cùng xác nhận trả bản ghi cũ, không đổi timestamp. Xác nhận cũ khác nội dung trả 409. Không hỗ trợ reset qua complete=false. Bản nháp in_progress được thiếu dữ liệu, không nhảy quá bước chưa đủ điều kiện đầu tiên. Server tính completedSteps liên tiếp theo dữ liệu hợp lệ. Bước 6 chỉ hoàn tất khi complete=true. Timestamp UTC ISO do server cấp.

## Sáu bước

| Bước | Dữ liệu khi xác nhận |
|---|---|
| 1 | examTrack thuộc toeic_lr, toeic_sw, toeic_4skills |
| 2 | targetScore nguyên 10–400 cho SW, 10–990 cho LR và mục tiêu LR của 4 kỹ năng theo FE. isCustomTarget tùy chọn. noExamDate=true hoặc false kèm examDate YYYY-MM-DD hợp lệ. purposes ít nhất một trong graduation, job_search, promotion, study_abroad, self_improvement |
| 3 | proficiency beginner, unknown hoặc has_score. Chỉ has_score cần currentScore theo cùng thang. Không ép mục tiêu cao hơn điểm cũ |
| 4 | dailyMinutes nguyên 10–180 và studyFrequency daily, 5_days, 3_days hoặc weekend. Không tự gán ngày cụ thể |
| 5 | preferredTopics tùy chọn trong sáu chủ đề FE. preferredActivities ít nhất một trong bảy activityTypes BE03. Mảng không trùng. FE chưa có skillPriorities riêng |
| 6 | Kiểm tra lại toàn hồ sơ sau merge. Chỉ examDate và currentScore có thể xóa bằng null. Đổi sang chưa có lịch hoặc không có điểm cần gửi null nếu trước đó đã có giá trị |

## Đồng thời và tích hợp

PATCH có thể gửi expectedUpdatedAt bằng updatedAt từ lần GET hoặc PATCH trước (null nếu chưa có bản ghi). Server so sánh bên trong khóa hàng. Phiên bản cũ, xác nhận cũ khác nội dung hoặc lưu nháp có currentStep sau hoàn tất trả 409. Xác nhận trùng nội dung vẫn trả 200. Không truyền phiên bản thì server không phân biệt được hai chỉnh sửa cùng trường. FE cần GET lại và cho người học xác nhận trước khi gửi lại. Không tự đồng bộ dữ liệu demo.

EP-01 dùng onboardingSummary trên cùng hồ sơ. availability.onboarding=true khi đọc được nguồn, onboardingComplete là boolean. Chỉ completed mới trả learningGoal gồm examTrack, targetScore, dailyMinutes và availability.goal=true. Không cộng XP, streak, thời gian hoặc tiến độ. Không đổi /auth/me. BE03 vẫn dùng config phiên đã lưu. Chỉ gợi ý targetToeic cho LR hoặc thành phần LR sau khi người học xác nhận. Không đưa điểm SW vào xếp hạng Part 1–7.

Với toeic_4skills, targetScore là mục tiêu LR. Mục tiêu Speaking và Writing sau này cần trường riêng theo kỹ năng, không cộng vào điểm LR. Chưa nhận thêm trường ngoài DTO.
