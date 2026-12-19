import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { GeneratedContent } from '../personalized/contents/content.entity';
import {
  LearningSession,
  LearningSessionWord,
} from '../personalized/sessions/session.entities';
import {
  VocabularySet,
  VocabularyWord,
  VocabularyPartMapping,
} from '../personalized/vocabulary.entities';

// CLI only. Require explicit target confirmation from the invoking process.
const target = process.env.MIGRATION_TARGET;
const liveApproval = process.env.MIGRATION_ALLOW_TOEIC_DB;
if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const host = required('DB_HOST');
const port = Number(required('DB_PORT'));
const database = required('DB_NAME');
if (
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535 ||
  target !== `${host}:${port}/${database}`
) {
  throw new Error(
    'Verify DB settings and explicitly set MIGRATION_TARGET=host:port/database.',
  );
}
if (database.toLowerCase() === 'toeic_db' && liveApproval !== 'approved') {
  throw new Error(
    'Existing toeic_db requires separate approval after restore verification.',
  );
}

function dbSsl() {
  if (process.env.DB_SSL !== 'true') return undefined;
  const ca = process.env.DB_SSL_CA?.replace(/\\n/g, '\n');
  return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
}

export default new DataSource({
  type: 'mysql',
  ssl: dbSsl(),
  host,
  port,
  database,
  username: required('DB_USER'),
  password: required('DB_PASSWORD'),
  supportBigNumbers: true,
  bigNumberStrings: true,
  synchronize: false,
  migrationsRun: false,
  dropSchema: false,
  migrationsTransactionMode: 'none',
  migrationsTableName: 'toeiclab_migrations',
  migrations: [
    join(__dirname, 'migrations', __filename.endsWith('.ts') ? '*.ts' : '*.js'),
  ],
  entities: [
    VocabularySet,
    VocabularyWord,
    VocabularyPartMapping,
    LearningSession,
    LearningSessionWord,
    GeneratedContent,
  ],
});
