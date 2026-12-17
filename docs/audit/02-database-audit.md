# MySQL • bằng chứng runtime

AppModule TypeORM DataSource, mysql2. SELECT DATABASE() = toeic_db, SELECT 1 thành công, VERSION() trả 26.7.0 (chỉ ghi chuỗi driver trả, không suy bản phân phối). src/app.module.ts:9–23 lấy DB_HOST/PORT/USER/PASSWORD/NAME theo tiền tố DB_, autoLoadEntities true, synchronize false. Không cấu hình migrationsRun, migration, seed hay schedule. Không thấy migration file và bảng lịch sử trong 11 bảng. Không suy ra lịch sử ngoài repo.

## Entity metadata từ DataSource đã khởi tạo

Dấu ? nghĩa là nullable. So với DDL cuối trang, 6 entity khớp tên cột ánh xạ, kiểu chính và nullable. Default, check, index và FK thực tế lấy theo DDL, không dựa vào decorator để dựng lại DB.

- **vocabulary_sets** — id bigint unsigned, user_id bigint unsigned, title varchar(200), topic varchar(120)?, source enum, created_at datetime
- **vocabulary_words** — id bigint unsigned, set_id bigint unsigned, word varchar(200), meaning text?, ipa varchar(200)?, word_type varchar(80)?, example text?, lexical_details json?, analysis_status enum, created_at datetime
- **vocabulary_part_mappings** — id bigint unsigned, word_id bigint unsigned, part tinyint unsigned, relevance_score tinyint unsigned, priority enum, question_types json?, reason text?, created_at datetime
- **learning_sessions** — id bigint unsigned, user_id bigint unsigned, set_id bigint unsigned, mode enum, settings json, status enum, created_at datetime
- **learning_session_words** — id bigint unsigned, session_id bigint unsigned, word_id bigint unsigned, role enum, created_at datetime
- **generated_contents** — id bigint unsigned, session_id bigint unsigned, type enum, part tinyint? unsigned, title varchar(200), body json, validation json?, created_at datetime

|Chênh lệch|Ảnh hưởng|
|---|---|
|vocabulary_words.topic varchar(120) nullable không có ở vocabulary.entities.ts:42–80|Không tự đọc/ghi qua entity. Không tự xóa cột.|
|generated_media, generated_questions, practice_attempts, vocabulary_progress, review_schedules chưa có entity đăng ký|Hai bảng cuối được đọc SQL trực tiếp ở sessions/session.repository.ts:38–44. Không suy ra CRUD.|
|Không có migration baseline cho cả 11 bảng|Không thể chứng minh môi trường mới dựng lại tương đương. Cấm bật synchronize để bù.|

FK đều NO ACTION theo metadata, không tự xóa dây chuyền. Ownership user_id chưa có FK user. Không có UNIQUE(set_id,word), collation ai_ci cần kiểm thử dấu và hoa thường. vocabulary.repository.ts:152–217,241–271 khóa bộ trong transaction, kiểm tra trùng cả import và đổi tên loại trừ chính nó. Ngoại lệ ghi rollback qua TypeORM, dòng sai/trùng chủ động bỏ qua. Writer ngoài cơ chế này có thể gây trùng. Mapping theo word/part unique, xóa từ đã tham chiếu có thể trả 409. Phiên và word links chung transaction dưới khóa bộ (session.repository.ts:28–83). Ghi học liệu theo thứ tự bộ → phiên, xem [AI](03-ai-rag-personalization-audit.md). FK riêng không chứng minh word và session cùng bộ hoặc content và attempt cùng phiên. Service phải kiểm tra. Không truy vấn bản ghi để đo vi phạm.

**PROPOSAL — REQUIRES APPROVAL** cho toàn bộ thay đổi schema tại [thiết kế trước](../reverse-engineering/database-design.md). BE05 thử nghiệm tận dụng generated_media trước. Chưa có khóa cache duy nhất, cần khóa ứng dụng và kiểm tra lại file. practice_attempts.content_id bắt buộc cản đề nhiều passage, progress unique word_id chưa đại diện canonicalWordId xuyên bộ. Trước DDL cần baseline, thử restore trên clone, đối soát duplicate/owner, backfill và rollback tương thích. Không có DDL đã chạy.

## SHOW CREATE TABLE • bỏ bộ đếm AUTO_INCREMENT hiện tại

~~~sql
CREATE TABLE `generated_contents` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `session_id` bigint unsigned NOT NULL,
  `type` enum('reading','dialogue','talk','shadowing','exercise','flashcard') NOT NULL,
  `part` tinyint unsigned DEFAULT NULL,
  `title` varchar(200) NOT NULL,
  `body` json NOT NULL,
  `validation` json DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `session_id` (`session_id`),
  CONSTRAINT `generated_contents_ibfk_1` FOREIGN KEY (`session_id`) REFERENCES `learning_sessions` (`id`),
  CONSTRAINT `generated_contents_chk_1` CHECK (((`part` is null) or (`part` between 1 and 7)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `generated_media` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `content_id` bigint unsigned NOT NULL,
  `question_id` bigint unsigned DEFAULT NULL,
  `type` enum('audio','image','video','subtitle') NOT NULL,
  `role` varchar(80) NOT NULL,
  `url` text NOT NULL,
  `metadata` json DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `content_id` (`content_id`),
  KEY `question_id` (`question_id`),
  CONSTRAINT `generated_media_ibfk_1` FOREIGN KEY (`content_id`) REFERENCES `generated_contents` (`id`),
  CONSTRAINT `generated_media_ibfk_2` FOREIGN KEY (`question_id`) REFERENCES `generated_questions` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `generated_questions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `content_id` bigint unsigned NOT NULL,
  `part` tinyint unsigned DEFAULT NULL,
  `question_type` varchar(80) NOT NULL,
  `prompt` text NOT NULL,
  `options` json NOT NULL,
  `correct_answer` json NOT NULL,
  `explanation` text,
  `target_word_ids` json DEFAULT NULL,
  `order_index` int unsigned NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `content_id` (`content_id`),
  CONSTRAINT `generated_questions_ibfk_1` FOREIGN KEY (`content_id`) REFERENCES `generated_contents` (`id`),
  CONSTRAINT `generated_questions_chk_1` CHECK (((`part` is null) or (`part` between 1 and 7)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `learning_session_words` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `session_id` bigint unsigned NOT NULL,
  `word_id` bigint unsigned NOT NULL,
  `role` enum('target','review') NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `session_id` (`session_id`,`word_id`),
  KEY `word_id` (`word_id`),
  CONSTRAINT `learning_session_words_ibfk_1` FOREIGN KEY (`session_id`) REFERENCES `learning_sessions` (`id`),
  CONSTRAINT `learning_session_words_ibfk_2` FOREIGN KEY (`word_id`) REFERENCES `vocabulary_words` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `learning_sessions` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `set_id` bigint unsigned NOT NULL,
  `mode` enum('smart','custom') NOT NULL DEFAULT 'smart',
  `settings` json NOT NULL,
  `status` enum('draft','generating','ready','failed','completed') NOT NULL DEFAULT 'draft',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `set_id` (`set_id`),
  CONSTRAINT `learning_sessions_ibfk_1` FOREIGN KEY (`set_id`) REFERENCES `vocabulary_sets` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `practice_attempts` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `session_id` bigint unsigned NOT NULL,
  `content_id` bigint unsigned NOT NULL,
  `status` enum('in_progress','submitted') NOT NULL DEFAULT 'in_progress',
  `answers` json NOT NULL,
  `score` decimal(5,2) DEFAULT NULL,
  `submitted_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `session_id` (`session_id`),
  KEY `content_id` (`content_id`),
  CONSTRAINT `practice_attempts_ibfk_1` FOREIGN KEY (`session_id`) REFERENCES `learning_sessions` (`id`),
  CONSTRAINT `practice_attempts_ibfk_2` FOREIGN KEY (`content_id`) REFERENCES `generated_contents` (`id`),
  CONSTRAINT `practice_attempts_chk_1` CHECK (((`score` is null) or (`score` between 0 and 100)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `review_schedules` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `progress_id` bigint unsigned NOT NULL,
  `review_day` tinyint unsigned NOT NULL,
  `due_at` datetime NOT NULL,
  `completed_at` datetime DEFAULT NULL,
  `status` enum('pending','completed','skipped') NOT NULL DEFAULT 'pending',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `status` (`status`,`due_at`),
  KEY `progress_id` (`progress_id`),
  CONSTRAINT `review_schedules_ibfk_1` FOREIGN KEY (`progress_id`) REFERENCES `vocabulary_progress` (`id`),
  CONSTRAINT `review_schedules_chk_1` CHECK ((`review_day` in (1,2,4,7,14)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vocabulary_part_mappings` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `word_id` bigint unsigned NOT NULL,
  `part` tinyint unsigned NOT NULL,
  `relevance_score` tinyint unsigned NOT NULL,
  `priority` enum('primary','secondary','low') NOT NULL,
  `question_types` json DEFAULT NULL,
  `reason` text,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `word_id` (`word_id`,`part`),
  CONSTRAINT `vocabulary_part_mappings_ibfk_1` FOREIGN KEY (`word_id`) REFERENCES `vocabulary_words` (`id`),
  CONSTRAINT `vocabulary_part_mappings_chk_1` CHECK ((`part` between 1 and 7)),
  CONSTRAINT `vocabulary_part_mappings_chk_2` CHECK ((`relevance_score` <= 100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vocabulary_progress` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `word_id` bigint unsigned NOT NULL,
  `mastery` tinyint unsigned NOT NULL DEFAULT '0',
  `correct_count` int unsigned NOT NULL DEFAULT '0',
  `wrong_count` int unsigned NOT NULL DEFAULT '0',
  `last_reviewed_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `word_id` (`word_id`),
  CONSTRAINT `vocabulary_progress_ibfk_1` FOREIGN KEY (`word_id`) REFERENCES `vocabulary_words` (`id`),
  CONSTRAINT `vocabulary_progress_chk_1` CHECK ((`mastery` <= 100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vocabulary_sets` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint unsigned NOT NULL,
  `title` varchar(200) NOT NULL,
  `topic` varchar(120) DEFAULT NULL,
  `source` enum('manual','excel') NOT NULL DEFAULT 'manual',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `vocabulary_words` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `set_id` bigint unsigned NOT NULL,
  `word` varchar(200) NOT NULL,
  `meaning` text,
  `ipa` varchar(200) DEFAULT NULL,
  `word_type` varchar(80) DEFAULT NULL,
  `example` text,
  `lexical_details` json DEFAULT NULL,
  `topic` varchar(120) DEFAULT NULL,
  `analysis_status` enum('pending','ready','failed') NOT NULL DEFAULT 'pending',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `set_id` (`set_id`),
  CONSTRAINT `vocabulary_words_ibfk_1` FOREIGN KEY (`set_id`) REFERENCES `vocabulary_sets` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
~~~
