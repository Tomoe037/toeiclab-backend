# BE-REVIEW-02 · Review1797659600000

Đối chiếu migration InitialToeicSchema với DESCRIBE, SHOW INDEX và FK trên toeiclab_migration_test 3307. Không đọc bản ghi cá nhân, chưa xác định số lịch trùng hoặc độ phủ thực tế.

- vocabulary_sets.user_id → vocabulary_words.set_id → vocabulary_progress.word_id (FK và UNIQUE). Mỗi ID từ chỉ thuộc một bộ. Giữ mastery 0–100, correct_count, wrong_count, last_reviewed_at và created_at. Không suy ra mastery từ số lần thấy từ. Không cần thêm user_id vào progress. Đổi chủ bộ cần quy trình riêng tránh lộ lịch sử.
- review_schedules có FK và index progress_id, index (status,due_at), review_day giới hạn 1/2/4/7/14, completed_at và created_at. Nhiều pending hợp lệ về mặt SQL. DISTINCT ở Dashboard và GROUP BY ở BE03 chỉ chống đếm lặp. Không dùng UNIQUE(progress_id,review_day) vì có thể quay lại D1.
- practice_attempts có FK và index session_id, content_id, answers JSON, status, score, submitted_at, created_at. Giữ làm nguồn bài luyện. Không tạo học liệu giả để gắn lượt flashcard. Các bảng đều có PK id.


## Migration trial

Chỉ triển khai trên toeiclab_migration_test 3307. Đã kiểm tra UUID, history, không có pending trùng, bảng lịch trống. Dump riêng ngoài repo đã phục hồi thử, đối chiếu checksum 14 bảng. Không tự chuyển lịch cũ. Kiểm tra timezone trước khi nhập. Mọi hạn mới ghi DATETIME UTC, so UTC_TIMESTAMP(). MySQL có timezone hệ thống +07.

- progress thêm revision, lịch thêm anchor_date, algorithm_version, CHECK cho 30 và UNIQUE pending_progress sinh từ progress_id khi pending, NULL khi đã đóng. Giữ index status và due_at. Không xóa lịch sử.
- review_events một hàng cho mỗi lệnh gồm chủ, submission_id nhị phân, hash nội dung và response. UNIQUE(user_id,submission_id) kể cả mở phiên. review_event_words lưu rating, outcome và UNIQUE(progress_id,revision). Không cần review_submissions. review_sessions và review_session_words giữ danh sách và revision chốt khi mở. Các FK chặn xóa dữ liệu được tham chiếu.
- Transaction khóa users theo PK để tuần tự hóa request cùng chủ, kiểm tra hash, khóa từ và kiểm tra chủ qua bộ. Trả kết quả đã lưu khi replay. So revision và thành viên phiên trước khi ghi. Ghi tiến độ, đóng lịch, tạo lịch kế tiếp, lưu event và đóng đúng phiên trong một transaction. Lỗi rollback toàn bộ. Mất kết nối gửi lại cùng khóa.
- DDL MySQL có implicit commit. Khi lỗi dừng ghi, quay về phiên bản app trước, so SHOW CREATE TABLE với migration và bổ sung phần thiếu bằng bản sửa được duyệt. Không down phá dữ liệu. Phục hồi dump sang DB riêng để đối chiếu trước khi quyết định chuyển đích. Không dùng lại migration khóa UUID trên nguồn.
