# BE-PROGRESS-02 · Tiến độ theo dữ liệu đã ghi

## Nguồn dữ liệu

| Dữ liệu | Mức sẵn sàng | Cách dùng |
|---|---|---|
| Kho từ và lịch đến hạn | AVAILABLE | EP-01 totalWords, dueNow. Đếm ID từ riêng biệt trong bộ của chủ. Không lịch trả null, có lịch nhưng chưa đến hạn trả 0 |
| Đánh giá từ | AVAILABLE | EP-42 trả từng review_event_words cùng eventId và outcome. EP-43 trả tiến độ bộ, revision và bộ đếm tự đánh giá |
| Từ đã học, ôn và ngày học | DERIVABLE | learningProgress trong src/personalized/progress đọc các lượt có đánh giá, xem công thức dưới đây |
| Phiên ôn hoàn tất | DERIVABLE | session_id riêng biệt có sự kiện chấm. review_session_words chỉ là snapshot. Tạo phiên không tính |
| Mục tiêu | AVAILABLE | users.preferences.onboardingV1 và EP-01 learningGoal. dailyMinutes là mục tiêu |
| Practice attempts, quiz chấm khách quan | UNKNOWN | practice_attempts có answers, score, submitted_at nhưng chưa có luồng nộp/chấm đã kiểm chứng. mode quiz hiện tự đánh giá |
| Reading, Listening, Dictation, Shadowing, thi, thời lượng | REQUIRES_NEW_DATA | Thiếu sự kiện làm bài thực, đoạn thời gian hoạt động hoặc kết quả nộp. learning_sessions.settings và generated_contents chỉ chứng minh cấu hình, học liệu hoặc thao tác điều hướng |

Không cộng ngày học cho đăng ký, login, onboarding, mở trang, sửa tên bộ hoặc phiên, import, tạo phiên, sinh nội dung hay phát media. Không đổi GOOD thành đáp án đúng. Không tính XP.

## Phép tính

Chỉ lấy review_events có review_event_words, nối vocabulary_progress → vocabulary_words → vocabulary_sets. Cả event và bộ phải thuộc tài khoản phiên. Không cộng từ bảng lịch hoặc cộng thêm lần đóng phiên. UNIQUE(user_id,submission_id) và UNIQUE(progress_id,revision) cùng transaction Review chống ghi trùng. Một event chấm 5 từ tạo 1 hoạt động và 5 ratings. Trong kỳ, vocabularyStudied đếm từ phân biệt có đánh giá, vocabularyReviewed chỉ lấy revision > 1, completedReviews đếm lượt từ revision > 1, reviewSessions đếm phiên hoàn tất. Một từ ôn có thể nằm trong cả hai tập. Không suy ra đã thuộc.

Lịch và streak tính trên toàn lịch sử đến clock, độc lập bộ lọc. period.days chỉ gồm ngày có hoạt động. weeklyCalendar có 7 ngày, weeklyActivities là tổng hoạt động tuần. [Ví dụ 10 ngày](study-streak.md). Kho và hạn là snapshot hiện tại. Thời lượng, số bài luyện và số câu đúng sai khách quan trả null. Không có sự kiện hợp lệ trả 0 trong phạm vi lịch sử server.

## Contract đã kích hoạt

EP-01 trả streak, longestStreak, studiedToday, daysStudiedThisWeek, weeklyCalendar, weeklyActivities và lastQualifiedStudyDate. availability.streaks=true. Người mới có streak 0. learnedWords vẫn null vì chưa xác định mức thuộc. Lịch học luôn theo giờ Việt Nam.

GET /api/personalized/progress?include=metrics&range=7d trả items,nextCursor và metrics gồm library, calendar, period. Không gửi include thì response cũ giữ nguyên. Có metrics không kết hợp wordId. Mặc định range=all. Bộ lọc áp dụng cho items và period, tổng độc lập phân trang. Ví dụ range=custom&from=2026-01-01&to=2026-01-07. Sai query trả 400. EP-43 giữ nguyên.

range hỗ trợ today, 7d, 30d (kể cả hôm nay), all và {from,to} dạng YYYY-MM-DD. Hai ngày nhập đều bao gồm, từ 1 tới 366 ngày, không đảo chiều hoặc vượt hôm nay. Truy vấn UTC từ đầu ngày đầu đến trước đầu ngày sau ngày cuối và không lấy event sau clock. Chỉ Asia/Ho_Chi_Minh.

## Vận hành

Ba SELECT cố định cho lịch, kỳ và kho. HTTP dùng chung snapshot REPEATABLE READ với EntityManager, lấy owner từ SessionGuard. Tái sử dụng truy vấn kho EP-01 nếu cùng request. Hiện index khóa replay có tiền tố user_id, các join có PK/FK. Đánh giá EXPLAIN khi lịch sử lớn trước khi đề xuất index (user_id,created_at,id). Giữ event trong thời hạn lưu lịch sử tài khoản, việc xóa sẽ làm thay đổi streak. Chưa cần bảng learning_activity hay migration. Khi có nguồn mới phải xác định ID gốc và sự kiện hoàn tất duy nhất trước khi cộng chung.

Kiểm thử bằng node scripts/database/verify-trial.cjs --progress trên trial có schema Review. HTTP kiểm tra cả hai API, đối chiếu thêm bằng cùng kết nối MySQL của script và clock kiểm soát trên dữ liệu thử riêng.
