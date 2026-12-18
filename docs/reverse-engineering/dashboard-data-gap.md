# BE-DASH-01 · Nguồn dữ liệu và đề xuất lưu trữ

Căn cứ vào src/database/migrations/1797552000000-InitialToeicSchema.ts, Auth draft, src/personalized/sessions/session.service.ts và session.repository.ts. Phân loại theo khả năng của nguồn, không khẳng định đã có dữ liệu cho từng tài khoản.

| Trường | Phân loại | Nguồn và giới hạn |
|---|---|---|
| Hồ sơ | AVAILABLE | /api/auth/me khi có phiên, user gồm id, displayName, email, role. Không có entitlement |
| Mục tiêu tài khoản | REQUIRES_NEW_DATA | settings.config.targetToeic và dailyMinutes chỉ áp dụng cho phiên |
| Hoàn thành onboarding | REQUIRES_NEW_DATA | Thiếu bản nháp và mốc hoàn tất theo tài khoản |
| Hoạt động học cuối | REQUIRES_NEW_DATA | lastStudiedAt được ghi cả khi tạo và PATCH tiêu đề |
| Tiếp tục học | DERIVABLE | Phiên và bộ cùng chủ, settings.status, activities, currentActivityType |
| Chuỗi hiện tại | REQUIRES_NEW_DATA | Thiếu ngày có hoạt động đủ điều kiện |
| Chuỗi dài nhất | REQUIRES_NEW_DATA | Cần lịch sử đầy đủ và chính sách ngày nghỉ |
| Thời lượng ngày | REQUIRES_NEW_DATA | Phút dự kiến không đo thời gian học |
| Thời lượng tuần | REQUIRES_NEW_DATA | Cần khoảng học thực tế đã loại trùng |
| Câu đã luyện | REQUIRES_NEW_DATA | practice_attempts.answers và submitted_at có schema, thiếu luồng nộp và chuẩn câu trả lời |
| Từ đã học | REQUIRES_NEW_DATA | vocabulary_progress.mastery có schema, thiếu luồng ghi và tiêu chí đạt. Tổng từ trong kho tính riêng |
| Từ đến hạn | DERIVABLE | Có truy vấn chọn từ ôn BE03. Chưa xác nhận lịch được tạo đầy đủ nên tạm unavailable |
| Nhiệm vụ ngày | REQUIRES_NEW_DATA | activities trong phiên chưa có lịch giao theo ngày |
| Nhiệm vụ tuần | REQUIRES_NEW_DATA | Thiếu quy tắc giao và hoàn thành tuần |
| XP | OUT_OF_SCOPE | Chờ chính sách điểm và chống nhận thưởng lặp |
| Tiến độ lộ trình | REQUIRES_NEW_DATA | planProposal theo phiên chưa có chu kỳ và mốc cấp tài khoản |

## Quy tắc tính đề xuất

Chốt một thời điểm UTC mỗi lần đọc. Ngày theo tz của EP-01, tuần bắt đầu thứ Hai. Đổi biên địa phương sang UTC, lấy khoảng nửa mở. Xác nhận quy ước DATETIME hiện hữu trước khi so sánh. Cắt khoảng học theo biên rồi hợp các khoảng chồng lấn của cùng chủ. Tính streak từ ngày phân biệt có học, chưa áp dụng freeze. Cần cố định múi giờ tài khoản cho streak. Chỉ đếm cặp attempt và question đã trả lời trong lượt submitted hợp lệ một lần. Không tính từ chỉ vì đã import. Tiến độ có mẫu số rỗng trả null.

Lịch ôn đi từ vocabulary_sets.user_id qua vocabulary_words, vocabulary_progress đến review_schedules. Đếm DISTINCT word_id có pending và due_at <= thời điểm đọc, kể cả quá hạn. Nếu cần hạn trong ngày, lọc riêng theo biên ngày. Giữ các mốc D1/D2/D4/D7/D14. Không cộng các nhóm có chung từ.

## Đề xuất schema riêng, chưa duyệt

1. Hồ sơ học 1–1 users với user_id PK/FK, target_score, daily_minutes, timezone, onboarding_step, completed_at nullable. CHECK miền mục tiêu và bước sau khi chốt. Không suy diễn hoàn tất từ phiên cũ.
2. Sự kiện học thuộc users và learning_sessions, FK theo chủ và phiên với khóa ghép tương ứng, UNIQUE(user_id, event_key), INDEX(user_id, started_at), CHECK ended_at >= started_at. Xác thực chủ bộ khi ghi. Tái sử dụng event để tính thời lượng, streak và hoạt động cuối. Không cần bảng tổng Dashboard.
3. Giữ practice_attempts, kiểm tra content thuộc phiên, đề xuất UNIQUE(session_id, submission_key) và INDEX(session_id, status, submitted_at). Giữ UNIQUE(word_id) của progress và INDEX(status,due_at) của lịch. Chỉ thêm UNIQUE(progress_id,review_day) nếu mỗi từ có một chu kỳ duy nhất. Nếu cho học lại cần thêm khóa chu kỳ.
4. Nếu cần lưu lộ trình nhiều phiên, thêm chu kỳ FK users, INDEX(user_id, started_at), mốc FK cycle với UNIQUE(cycle_id, ordinal), completed_at nullable. Suy ra nhiệm vụ từ mốc có hạn sau khi chốt quy tắc. Chưa cần bảng XP, streak hoặc task riêng.

Rủi ro gồm chủ legacy chưa mapping, khóa trùng, DATETIME lệch múi giờ và khóa bảng khi tạo index. Kiểm tra orphan và duplicate, xác nhận mapping riêng, backup và thử restore, thử migration cô lập. Thêm nullable trước, giữ đường đọc cũ, chỉ siết ràng buộc sau kiểm chứng. Không tự gán tài khoản, backfill số 0 hay suy dựng lịch sử. Không có DDL nào được áp dụng trong BE-DASH-01.
