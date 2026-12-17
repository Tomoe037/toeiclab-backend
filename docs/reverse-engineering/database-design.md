# MySQL • hiện trạng và đề xuất

Đọc information_schema.columns, statistics, key_column_usage, referential_constraints trong database cấu hình local. 11 bảng đều có PK id. Các FK hiện tại dùng NO ACTION khi update/delete. Không thấy migration phiên bản hóa trong repo. Giữ synchronize: false.

|Bảng|FK và index hiện tại ngoài PK|Hướng dùng|
|---|---|---|
|vocabulary_sets|index user_id, chưa FK user|Gốc ownership, title không unique|
|vocabulary_words|set_id → sets, index set_id|lexical_details JSON và analysis_status. Không có UNIQUE theo bộ + từ|
|vocabulary_part_mappings|word_id → words, UNIQUE(word_id,part)|Điểm, priority, reason|
|learning_sessions|set_id → sets, index riêng user_id và set_id|settings và mode, status draft/generating/ready/failed/completed|
|learning_session_words|FK session_id, word_id, UNIQUE(session_id,word_id), index word_id|role target/review|
|generated_contents|session_id → sessions, index session_id|body và validation. Nhiều học liệu cùng loại hợp lệ|
|generated_questions|content_id → contents, index content_id|options, correct_answer, explanation, target_word_ids, order_index|
|generated_media|content_id bắt buộc, question_id tùy chọn, cả hai có FK và index riêng|type audio/image/video/subtitle, role, url, metadata|
|practice_attempts|session_id và content_id đều bắt buộc, FK và index riêng|answers, status in_progress/submitted, score DECIMAL(5,2), submitted_at|
|vocabulary_progress|UNIQUE word_id → words|mastery, correct_count, wrong_count, last_reviewed_at|
|review_schedules|progress_id → progress, index progress_id và (status,due_at)|review_day unsigned, due_at, completed_at, pending/completed/skipped|

## Delta theo thứ tự, chưa áp dụng

1. Auth cần xác định IdP trước. Đề xuất users(id BIGINT UNSIGNED, issuer, subject, UNIQUE(issuer,subject)), user_preferences(user_id PK FK, timezone, settings). Đối soát owner cũ trước FK. Không tự gán tài khoản. Không cho chuyển chủ bộ đã có progress.
2. Media MVP dùng bảng cũ. Fingerprint gồm transcript, bản dịch, thứ tự, voice, tốc độ, cấu hình renderer và version. Render ngoài DB vào vùng riêng, kiểm tra, đưa file hoàn chỉnh vào kho private trước commit. Khóa set → session → content, kiểm lại chủ, fingerprint và file còn đọc được. Cùng key dùng lại, chỉ insert metadata cả lô khi đủ. Dọn staging và file thua cuộc, đối soát orphan sau crash. Không expose file trước commit. Ràng buộc question thuộc content trong service. Nếu tăng tải, thêm cache_key BINARY(32) nullable và UNIQUE(content_id,type,cache_key), gộp role và question vào hash. Tránh UNIQUE có question_id nullable để chống trùng.
3. Progress nghe/nhại tạm namespace settings dưới lock, tránh ghi đè PATCH. Khi tần suất cao tách activity_progress(session_id,content_id,kind,state,version) UNIQUE ba cột đầu. Job async chỉ khi chốt EP-23, cần generation_jobs(session_id,key_hash,state,error_code,updated_at), UNIQUE(session_id,key_hash), index (state,updated_at).
4. Practice giới hạn một content/lượt cho MVP. Xác nhận content.session_id khớp attempt. Đề nhiều passage cần attempt_questions(attempt_id,question_id,position,snapshot,group_key), UNIQUE(attempt_id,position) và UNIQUE(attempt_id,question_id), FK tới hai bảng. Chốt ý nghĩa content_id bắt buộc trước mở rộng. Không gắn content giả. Thêm deadline_at, version và submission key. Khóa attempt, chấm snapshot, lưu kết quả và cập nhật progress một lần trong transaction. Xem xét index questions(content_id,order_index) và attempts(session_id,status,submitted_at).
5. Review cần review_sessions(user_id,status,started_at,completed_at), review_items(session_id,word_id,grade) UNIQUE(session_id,word_id) với FK. Thêm cycle_start DATE sau backfill, UNIQUE(progress_id,cycle_start,review_day). Khóa session rồi progress theo word_id tăng dần. Ghi outcome, tiến lịch và aggregate cùng commit. Dedupe retry bằng submission_receipts(user_id,operation,submission_id,payload_hash,result) UNIQUE ba trường đầu. Cùng key khác payload trả 409. Analytics đọc trước, bổ sung study_events(user_id,occurred_at,activity,duration,source_key) UNIQUE(user_id,source_key), index (user_id,occurred_at) khi cần streak và thời gian thật.

## Triển khai an toàn

Đo EXPLAIN và cardinality trước thêm index. Giữ khóa bộ từ, chưa ép UNIQUE(set_id,word) khi chưa thống nhất trim, Unicode, collation và xử lý trùng cũ. FK cản xóa trả 409. ReferenceIds và analyzedAt cấp bộ chờ duyệt riêng. Lấy baseline DDL có kiểm duyệt, thử backup/restore trên clone, thêm nullable trước, dual read, backfill theo batch, đối soát owner, duplicate, orphan, timezone và số lượng rồi mới siết constraint. Theo dõi metadata lock và deadlock, retry có giới hạn. Rollback bằng tắt feature và quay về reader cũ, giữ dữ liệu mới. Không chạy DDL trong audit.
