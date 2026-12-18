import type { MigrationInterface, QueryRunner } from 'typeorm';

// Snapshot of SHOW CREATE TABLE, excluding only the mutable AUTO_INCREMENT counters.
export class InitialToeicSchema1797552000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    const existing: unknown = await queryRunner.query(
      "SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> 'toeiclab_migrations' LIMIT 1",
    );
    if (!Array.isArray(existing) || existing.length) {
      throw new Error(
        'Baseline requires an empty database. Review schema adoption instead.',
      );
    }

    await queryRunner.query(`CREATE TABLE \`vocabulary_sets\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`user_id\` bigint unsigned NOT NULL,
  \`title\` varchar(200) NOT NULL,
  \`topic\` varchar(120) DEFAULT NULL,
  \`source\` enum('manual','excel') NOT NULL DEFAULT 'manual',
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`user_id\` (\`user_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`vocabulary_words\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`set_id\` bigint unsigned NOT NULL,
  \`word\` varchar(200) NOT NULL,
  \`meaning\` text,
  \`ipa\` varchar(200) DEFAULT NULL,
  \`word_type\` varchar(80) DEFAULT NULL,
  \`example\` text,
  \`lexical_details\` json DEFAULT NULL,
  \`topic\` varchar(120) DEFAULT NULL,
  \`analysis_status\` enum('pending','ready','failed') NOT NULL DEFAULT 'pending',
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`set_id\` (\`set_id\`),
  CONSTRAINT \`vocabulary_words_ibfk_1\` FOREIGN KEY (\`set_id\`) REFERENCES \`vocabulary_sets\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`vocabulary_part_mappings\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`word_id\` bigint unsigned NOT NULL,
  \`part\` tinyint unsigned NOT NULL,
  \`relevance_score\` tinyint unsigned NOT NULL,
  \`priority\` enum('primary','secondary','low') NOT NULL,
  \`question_types\` json DEFAULT NULL,
  \`reason\` text,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`word_id\` (\`word_id\`,\`part\`),
  CONSTRAINT \`vocabulary_part_mappings_ibfk_1\` FOREIGN KEY (\`word_id\`) REFERENCES \`vocabulary_words\` (\`id\`),
  CONSTRAINT \`vocabulary_part_mappings_chk_1\` CHECK ((\`part\` between 1 and 7)),
  CONSTRAINT \`vocabulary_part_mappings_chk_2\` CHECK ((\`relevance_score\` <= 100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`learning_sessions\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`user_id\` bigint unsigned NOT NULL,
  \`set_id\` bigint unsigned NOT NULL,
  \`mode\` enum('smart','custom') NOT NULL DEFAULT 'smart',
  \`settings\` json NOT NULL,
  \`status\` enum('draft','generating','ready','failed','completed') NOT NULL DEFAULT 'draft',
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`user_id\` (\`user_id\`),
  KEY \`set_id\` (\`set_id\`),
  CONSTRAINT \`learning_sessions_ibfk_1\` FOREIGN KEY (\`set_id\`) REFERENCES \`vocabulary_sets\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`learning_session_words\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`session_id\` bigint unsigned NOT NULL,
  \`word_id\` bigint unsigned NOT NULL,
  \`role\` enum('target','review') NOT NULL,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`session_id\` (\`session_id\`,\`word_id\`),
  KEY \`word_id\` (\`word_id\`),
  CONSTRAINT \`learning_session_words_ibfk_1\` FOREIGN KEY (\`session_id\`) REFERENCES \`learning_sessions\` (\`id\`),
  CONSTRAINT \`learning_session_words_ibfk_2\` FOREIGN KEY (\`word_id\`) REFERENCES \`vocabulary_words\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`generated_contents\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`session_id\` bigint unsigned NOT NULL,
  \`type\` enum('reading','dialogue','talk','shadowing','exercise','flashcard') NOT NULL,
  \`part\` tinyint unsigned DEFAULT NULL,
  \`title\` varchar(200) NOT NULL,
  \`body\` json NOT NULL,
  \`validation\` json DEFAULT NULL,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`session_id\` (\`session_id\`),
  CONSTRAINT \`generated_contents_ibfk_1\` FOREIGN KEY (\`session_id\`) REFERENCES \`learning_sessions\` (\`id\`),
  CONSTRAINT \`generated_contents_chk_1\` CHECK (((\`part\` is null) or (\`part\` between 1 and 7)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`generated_questions\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`content_id\` bigint unsigned NOT NULL,
  \`part\` tinyint unsigned DEFAULT NULL,
  \`question_type\` varchar(80) NOT NULL,
  \`prompt\` text NOT NULL,
  \`options\` json NOT NULL,
  \`correct_answer\` json NOT NULL,
  \`explanation\` text,
  \`target_word_ids\` json DEFAULT NULL,
  \`order_index\` int unsigned NOT NULL DEFAULT '0',
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`content_id\` (\`content_id\`),
  CONSTRAINT \`generated_questions_ibfk_1\` FOREIGN KEY (\`content_id\`) REFERENCES \`generated_contents\` (\`id\`),
  CONSTRAINT \`generated_questions_chk_1\` CHECK (((\`part\` is null) or (\`part\` between 1 and 7)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`generated_media\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`content_id\` bigint unsigned NOT NULL,
  \`question_id\` bigint unsigned DEFAULT NULL,
  \`type\` enum('audio','image','video','subtitle') NOT NULL,
  \`role\` varchar(80) NOT NULL,
  \`url\` text NOT NULL,
  \`metadata\` json DEFAULT NULL,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`content_id\` (\`content_id\`),
  KEY \`question_id\` (\`question_id\`),
  CONSTRAINT \`generated_media_ibfk_1\` FOREIGN KEY (\`content_id\`) REFERENCES \`generated_contents\` (\`id\`),
  CONSTRAINT \`generated_media_ibfk_2\` FOREIGN KEY (\`question_id\`) REFERENCES \`generated_questions\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`practice_attempts\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`session_id\` bigint unsigned NOT NULL,
  \`content_id\` bigint unsigned NOT NULL,
  \`status\` enum('in_progress','submitted') NOT NULL DEFAULT 'in_progress',
  \`answers\` json NOT NULL,
  \`score\` decimal(5,2) DEFAULT NULL,
  \`submitted_at\` datetime DEFAULT NULL,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`session_id\` (\`session_id\`),
  KEY \`content_id\` (\`content_id\`),
  CONSTRAINT \`practice_attempts_ibfk_1\` FOREIGN KEY (\`session_id\`) REFERENCES \`learning_sessions\` (\`id\`),
  CONSTRAINT \`practice_attempts_ibfk_2\` FOREIGN KEY (\`content_id\`) REFERENCES \`generated_contents\` (\`id\`),
  CONSTRAINT \`practice_attempts_chk_1\` CHECK (((\`score\` is null) or (\`score\` between 0 and 100)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`vocabulary_progress\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`word_id\` bigint unsigned NOT NULL,
  \`mastery\` tinyint unsigned NOT NULL DEFAULT '0',
  \`correct_count\` int unsigned NOT NULL DEFAULT '0',
  \`wrong_count\` int unsigned NOT NULL DEFAULT '0',
  \`last_reviewed_at\` datetime DEFAULT NULL,
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`word_id\` (\`word_id\`),
  CONSTRAINT \`vocabulary_progress_ibfk_1\` FOREIGN KEY (\`word_id\`) REFERENCES \`vocabulary_words\` (\`id\`),
  CONSTRAINT \`vocabulary_progress_chk_1\` CHECK ((\`mastery\` <= 100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);

    await queryRunner.query(`CREATE TABLE \`review_schedules\` (
  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
  \`progress_id\` bigint unsigned NOT NULL,
  \`review_day\` tinyint unsigned NOT NULL,
  \`due_at\` datetime NOT NULL,
  \`completed_at\` datetime DEFAULT NULL,
  \`status\` enum('pending','completed','skipped') NOT NULL DEFAULT 'pending',
  \`created_at\` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  KEY \`status\` (\`status\`,\`due_at\`),
  KEY \`progress_id\` (\`progress_id\`),
  CONSTRAINT \`review_schedules_ibfk_1\` FOREIGN KEY (\`progress_id\`) REFERENCES \`vocabulary_progress\` (\`id\`),
  CONSTRAINT \`review_schedules_chk_1\` CHECK ((\`review_day\` in (1,2,4,7,14)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`);
  }

  down(): Promise<void> {
    throw new Error('Baseline rollback is disabled to preserve existing data.');
  }
}
