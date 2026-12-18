# ToeicLab • snapshot 18/12/2026

VERIFIED trên main 88a33c2. MySQL Community Server 26.7.0, toeic_db, TCP 3306. Không chép bản ghi. Đối chiếu từng SHOW CREATE TABLE sau bỏ bộ đếm AUTO_INCREMENT với [DDL đã lưu](../audit/02-database-audit.md) khớp 11/11. Dùng lại tài liệu này cho từng cột, kiểu, NULL, mặc định, PK, FK, CHECK và UNIQUE. SHOW INDEX và information_schema.tables xác nhận toàn bộ InnoDB, utf8mb4_0900_ai_ci. Không thấy routine, trigger hay event theo quyền hiện tại, event_scheduler ON. UNKNOWN nếu tài khoản thiếu quyền xem đối tượng.

|Bảng|COUNT(*)|KiB ước tính|Index kể cả PK|Entity và dữ liệu cần bảo toàn|Trạng thái|
|---|---:|---:|---:|---|---|
|generated_contents|0|32|PRIMARY, session_id|GeneratedContent • C lưu cả lô, bảo toàn body, validation, nguồn|VERIFIED|
|generated_media|0|48|PRIMARY, content_id, question_id|— • kho file BE05, giữ URL và FK question|UNUSED|
|generated_questions|0|32|PRIMARY, content_id|— • câu sinh, giữ đáp án riêng|UNUSED|
|learning_session_words|0|48|PRIMARY, session_id, word_id|LearningSessionWord • S giữ vai trò target/review|VERIFIED|
|learning_sessions|0|48|PRIMARY, user_id, set_id|LearningSession • S giữ settings, trạng thái và chủ|VERIFIED|
|practice_attempts|0|48|PRIMARY, session_id, content_id|— • lượt làm, giữ answers và kết quả|UNUSED|
|review_schedules|0|48|PRIMARY, status, progress_id|— • S đọc SQL hạn ôn, giữ lịch|PARTIAL|
|vocabulary_part_mappings|0|32|PRIMARY, word_id|VocabularyPartMapping • A giữ điểm, reason và ID nguồn|VERIFIED|
|vocabulary_progress|0|32|PRIMARY, word_id|— • S đọc SQL, giữ bộ đếm|PARTIAL|
|vocabulary_sets|2|32|PRIMARY, user_id|VocabularySet • V giữ user_id, source|VERIFIED|
|vocabulary_words|2|32|PRIMARY, set_id|VocabularyWord • V giữ nghĩa, IPA và lexical_details|MISMATCH|

Tổng 432 KiB theo DATA_LENGTH + INDEX_LENGTH, không phải kích thước dump. Số đếm từng bảng tại thời điểm đọc, không phải snapshot giao dịch. Có 4 hàng cần bảo toàn. Không thấy dialogue trong DB này để demo BE05. Không suy ra nguyên nhân hay xóa dữ liệu từ kết quả lịch sử.

## Kiểm tra code dưới src/personalized

- personalized.module.ts đăng ký 6 entity. ../app.module.ts dùng autoLoadEntities true và synchronize false. V = vocabulary.repository.ts:152–271. S = sessions/session.repository.ts:28–83,111–159. A = vocabulary-analysis.service.ts. C = contents/content.repository.ts:38–110.
- MISMATCH vocabulary_words.topic nullable có trong DB nhưng không nằm trong vocabulary.entities.ts hoặc DTO ghi. topic bộ từ vẫn dùng được. Giữ cột. Không chạy schema diff tự động để áp dụng.
- V scope theo user và bộ, khóa pessimistic_write bộ trong transaction chung cho nhập tay, đổi tên (loại chính ID), import. Không UNIQUE từ, so sánh chịu collation không phân biệt dấu/hoa thường. Writer khác có thể bỏ qua lock. FK NO ACTION bảo vệ xóa. MISSING FK tới user. Không gán tài khoản mới theo DEV_USER_ID mặc định.
- S đọc review_schedules và vocabulary_progress bằng SQL có tham số, lưu phiên và link nguyên tử. C gọi LLM ngoài transaction rồi khóa bộ và phiên, kiểm lại snapshot. Không có khóa duy nhất ngăn phát sinh phí hai lần. Check ownership qua cả phiên và bộ. Các FK độc lập không đảm bảo word cùng bộ, question cùng content hoặc attempt cùng phiên. Cần xác minh chéo ở service.
- TypeORM 0.3.31 DataSource cùng tùy chọn kết nối trả chuỗi chính xác khi SELECT CAST(9007199254740993 AS UNSIGNED). mysql2 trực tiếp ở mặc định làm tròn giá trị thử này. Không ép Number cho ID. Giữ string từ driver đến FE, bật supportBigNumbers và bigNumberStrings nếu thêm raw connection.
- Xem [gap](04-schema-gap-analysis.md) và [ERD](05-target-erd.md) cho media, practice và phụ thuộc. Chưa có migration hoặc scripts backup trước lượt này. Không thấy thư mục backups, dumps hay đường dẫn backup đích. Không kết luận máy chưa có backup nơi khác.

Cập nhật BE-DB-02/03 ngày 18/12/2026. Đã có [backup](02-backup-and-restore.md) và [CLI baseline](03-migration-strategy.md) trong working tree. Chưa adoption trên toeic_db. Số liệu trên vẫn là snapshot của schema nghiệp vụ.
