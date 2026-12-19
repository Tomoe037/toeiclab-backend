// Local integration only. No credentials or target settings inherited from the application.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const mysql = require('mysql2/promise');
const dir = 'D:/ToeicLabTrial01';
const keys = JSON.parse(readFileSync(join(dir, 'runtime.json'), 'utf8'));
if (!keys.app || !keys.csrf || keys.csrf.length < 32)
  throw Error('Invalid trial configuration');
const database = 'toeiclab_migration_test';
const host = '127.0.0.1';
const origin = 'https://localhost:3001';
const config = {
  host,
  port: 3307,
  user: 'trial_app',
  password: keys.app,
  database,
  bigNumberStrings: true,
  supportBigNumbers: true,
};
async function connect() {
  const c = await mysql.createConnection(config);
  const [[v]] = await c.query(
    'SELECT DATABASE() db,@@port port,@@server_uuid uuid,@@bind_address addr,@@datadir dir',
  );
  if (
    v.db !== database ||
    Number(v.port) !== 3307 ||
    v.addr !== host ||
    !keys.uuid ||
    v.uuid !== keys.uuid ||
    v.dir.replaceAll('\\', '/').toLowerCase() !== 'd:/toeiclabtrial01/data/'
  ) {
    await c.end();
    throw Error('Wrong target');
  }
  return c;
}

async function start() {
  const c = await connect();
  await c.end();
  Object.assign(process.env, {
    DB_HOST: host,
    DB_PORT: '3307',
    DB_NAME: database,
    DB_USER: config.user,
    DB_PASSWORD: config.password,
    AUTH_MODE: 'session',
    AUTH_ORIGIN: origin,
    AUTH_CSRF_SECRET: keys.csrf,
    DEV_USER_ID: '',
    NODE_ENV: 'development',
    PORT: process.env.TRIAL_PORT || (process.argv.includes('--exam')
      ? '3107'
      : process.argv.includes('--unified') || process.argv.includes('--practice')
      ? '3106'
      : process.send && process.argv.includes('--plans')
        ? '3104'
        : process.argv.includes('--content')
          ? '3105'
          : '3102'),
    PLAN_ENFORCEMENT:
      process.send && process.argv.includes('--plans') ? 'true' : 'false',
    // Unified dev server and the dedicated exam verifier persist to MySQL (migration ExamAttempts applied).
    EXAM_STORE:
      process.argv.includes('--unified') || process.argv.includes('--exam')
        ? 'mysql'
        : 'fixture',
    CONTENT_STORE: process.argv.includes('--unified') ? 'mysql' : 'static',
    TTS_PROVIDER: 'mock',
    MEDIA_STORAGE_DIR: join(dir, 'media'),
    CONTENT_PROVIDER:
      process.send ||
      process.argv.includes('--unified') ||
      process.argv.includes('--practice') ||
      process.argv.includes('--exam') ||
      process.argv.includes('--content')
        ? 'mock'
        : 'openai',
    OPENAI_API_KEY: '',
    OPENAI_MODEL: '',
  });
  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require((process.env.DIST_DIR || '../../dist') + '/app.module');
  let root = AppModule;
  if (process.send && process.argv.includes('--verify')) {
    // No production admin route exists. Use the real guards in a test-only controller.
    const { Controller, Get, UseGuards, Module } = require('@nestjs/common');
    const { Roles, SessionGuard } = require('../../dist/auth/auth.guards');
    const { AuthModule } = require('../../dist/auth/auth.module');
    class Probe {
      check() {
        return { ok: true };
      }
    }
    Controller('trial-role')(Probe);
    UseGuards(SessionGuard)(Probe);
    Roles('ADMIN')(Probe);
    Get()(
      Probe.prototype,
      'check',
      Object.getOwnPropertyDescriptor(Probe.prototype, 'check'),
    );
    root = class TrialModule {};
    Module({ imports: [AppModule, AuthModule], controllers: [Probe] })(root);
  }
  const app = await NestFactory.create(root, {
    logger: false,
    abortOnError: false,
  });
  app.useBodyParser('json', { limit: '1mb' });
  await app.listen(root === AppModule ? Number(process.env.PORT) : 3103, host);
  if (process.send) {
    process.on('disconnect', () => app.close().finally(() => process.exit(0)));
    process.send('ready');
  } else
    console.log(
      'ToeicLab isolated backend listening on http://127.0.0.1:' +
        process.env.PORT +
        ' | database=127.0.0.1:3307/' +
        database +
        ' | auth=session | contentProvider(AI)=' +
        process.env.CONTENT_PROVIDER +
        ' | contentStore(admin CRUD)=' +
        process.env.CONTENT_STORE +
        ' | tts=mock | exam=' +
        process.env.EXAM_STORE,
    );
}
module.exports = { connect, origin, dir };
if (require.main === module)
  start().catch((e) => {
    console.error(
      'Trial startup failed',
      e.code || e.name,
      e.constructor.name, e.message?.slice(0,300),
      e.stack
        ?.split('\n')
        .filter((line) => line.startsWith('    at '))
        .slice(0, 4),
    );
    process.exit(1);
  });
