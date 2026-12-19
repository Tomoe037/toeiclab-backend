import { SubscriptionService } from '../subscription/subscription.service';
import { DataSource } from 'typeorm';
import { ConflictException, Controller, Get, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DevUserGuard } from '../personalized/dev-user.guard';
import { PersonalizedController } from '../personalized/personalized.controller';
import { VocabularyService } from '../personalized/vocabulary.service';
import { VocabularyRepository } from '../personalized/vocabulary.repository';
import { VocabularySet } from '../personalized/vocabulary.entities';
import { VocabularyAnalysisService } from '../personalized/vocabulary-analysis.service';
import { AuthController } from './auth.controller';
import { AuthLimitGuard, Roles, SessionGuard } from './auth.guards';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';
import type { AuthResponseDto } from './auth.contract';
import type { User } from './auth.entities';

@Controller('test-admin')
@UseGuards(SessionGuard)
@Roles('ADMIN')
class AdminProbe {
  @Get() check() {
    return true;
  }
}

const origin = 'https://localhost:3001';
const email = 'learner@example.test';
const password = randomBytes(24).toString('hex');
const id = '9007199254740993';
const me = '/api/auth/me';
const sets = '/api/personalized/sets';

async function fixture() {
  const config: Record<string, string> = {
    AUTH_MODE: 'session',
    AUTH_ORIGIN: origin,
    AUTH_CSRF_SECRET: randomBytes(32).toString('hex'),
    DEV_USER_ID: '1',
    NODE_ENV: 'development',
  };
  const user: User = Object.assign({} as User, {
    id,
    email,
    role: 'USER' as const,
    status: 'ACTIVE' as const,
    displayName: null,
  });
  let passwordHash = '';
  const repo = {
    register: (address: string, name: string | null, hash: string) => {
      if (passwordHash) throw new ConflictException();
      passwordHash = hash;
      return Object.assign(user, { email: address, displayName: name });
    },
    localIdentity: (address: string) =>
      passwordHash && address === user.email
        ? { user, userId: id, passwordHash }
        : null,
    startSession: (_: string, hash: Buffer, now: Date, expires: Date) => {
      user.sessionHash = hash;
      user.lastSeenAt = now;
      user.sessionExpiresAt = expires;
      return true;
    },
    findSession: (hash: Buffer) =>
      user.sessionHash?.equals(hash) ? user : null,
    logout: () => {
      user.sessionHash = null;
    },
  };
  const module = await Test.createTestingModule({
    controllers: [AuthController, AdminProbe, PersonalizedController],
    providers: [
      SubscriptionService,
      { provide: DataSource, useValue: {} },
      AuthService,
      AuthLimitGuard,
      SessionGuard,
      DevUserGuard,
      VocabularyService,
      VocabularyRepository,
      { provide: VocabularyAnalysisService, useValue: {} },
      {
        provide: getRepositoryToken(VocabularySet),
        useValue: {
          findOneBy: (where: { id: string; user_id: string }) =>
            where.id === '8' && where.user_id === id ? where : null,
        },
      },
      { provide: AuthRepository, useValue: repo },
      {
        provide: ConfigService,
        useValue: { get: (key: string) => config[key] },
      },
    ],
  }).compile();
  const app = module.createNestApplication();
  await app.init();
  const http = request(app.getHttpServer() as App);
  const post = (action: string) =>
    http.post('/api/auth/' + action).set('Origin', origin);
  const register = () => post('register').send({ email, password });
  const login = async () => {
    const res = await post('login').send({ email, password }).expect(200);
    const cookie = String(res.headers['set-cookie'][0]);
    return {
      cookie: cookie.split(';')[0],
      header: cookie,
      body: res.body as AuthResponseDto,
    };
  };
  return {
    app,
    http,
    config,
    user,
    post,
    register,
    login,
    hash: () => passwordHash,
  };
}

describe('Authentication HTTP with isolated repositories', () => {
  let f: Awaited<ReturnType<typeof fixture>>;
  beforeEach(async () => {
    f = await fixture();
  });
  afterEach(async () => {
    await f.app.close();
  });

  it('normalizes email, hashes passwords and registers only USER', async () => {
    const res = await f
      .post('register')
      .send({
        email: '  LEARNER@example.test ',
        password,
        displayName: '  An ',
      })
      .expect(201);
    expect(res.body).toEqual({ email, displayName: 'An', role: 'USER', id });
    expect(f.hash()).toMatch(/^scrypt-v1/);
    expect(f.hash()).not.toContain(password);
    await f.register().expect(409);
  });

  it.each([
    { role: 'ADMIN' },
    { user_id: '1' },
    { email: 'bad' },
    { password: 'short' },
    { password: 'x'.repeat(129) },
    { displayName: '  ' },
  ])('rejects invalid or privileged fields %#', async (extra) => {
    await f
      .post('register')
      .send({ email, password, ...extra })
      .expect(400);
    expect(f.hash()).toBe('');
  });

  it('uses one generic response for bad password, missing email and disabled user', async () => {
    await f.register();
    const invalid = await f
      .post('login')
      .send({ email, password: password + '!' })
      .expect(401);
    const unknown = await f
      .post('login')
      .send({ email: 'unknown@example.test', password })
      .expect(401);
    f.user.status = 'DISABLED';
    const disabled = await f
      .post('login')
      .send({ email, password })
      .expect(401);
    expect(unknown.body).toEqual(invalid.body);
    expect(disabled.body).toEqual(invalid.body);
  });

  it('protects cookie, profile, role and personalized ownership', async () => {
    await f.register();
    const { cookie, header, body } = await f.login();
    for (const flag of [
      '__Host-toeiclab=',
      'Secure',
      'HttpOnly',
      'SameSite=Lax',
      'Path=/',
    ])
      expect(header).toContain(flag);
    expect(body.user).toEqual({ email, id, role: 'USER', displayName: null });
    expect(Object.keys(body).sort()).toEqual(['csrfToken', 'user']);
    await f.http
      .get(me)
      .set('Cookie', cookie)
      .expect('Cache-Control', 'no-store')
      .expect(200, body);
    await f.http.get('/test-admin').set('Cookie', cookie).expect(403);
    await f.http
      .get(sets + '/8')
      .set('Cookie', cookie)
      .set('X-User-Id', '1')
      .expect(200, { id: '8', user_id: id });
    await f.http
      .get(sets + '/9')
      .set('Cookie', cookie)
      .expect(404);
    await f.http
      .post(sets)
      .set('Cookie', cookie)
      .set('Origin', origin)
      .send({ title: 'x' })
      .expect(403);
    f.user.role = 'ADMIN';
    await f.http.get('/test-admin').set('Cookie', cookie).expect(200);
  });

  it('rejects missing identity and never falls back in session mode or production', async () => {
    await f.http.get(me).expect(401);
    await f.http
      .get(sets + '/8')
      .set('X-User-Id', id)
      .expect(401);
    f.config.AUTH_MODE = 'development';
    f.config.NODE_ENV = 'production';
    await f.http.get(sets + '/8').expect(401);
    f.config.NODE_ENV = 'development';
    f.config.DEV_USER_ID = id;
    await f.http.get(sets + '/8').expect(200);
  });

  it('rejects expired, idle and disabled sessions', async () => {
    await f.register();
    const { cookie } = await f.login();
    f.user.sessionExpiresAt = new Date(0);
    await f.http.get(me).set('Cookie', cookie).expect(401);
    f.user.sessionExpiresAt = new Date(Date.now() + 60000);
    f.user.lastSeenAt = new Date(0);
    await f.http.get(me).set('Cookie', cookie).expect(401);
    f.user.lastSeenAt = new Date();
    f.user.status = 'DISABLED';
    await f.http.get(me).set('Cookie', cookie).expect(401);
  });

  it('rotates sessions and requires origin and CSRF before revoking the cookie', async () => {
    await f.register();
    const old = await f.login();
    const next = await f.login();
    await f.http.get(me).set('Cookie', old.cookie).expect(401);
    const logout = () => f.post('logout').set('Cookie', next.cookie);
    await logout().expect(403);
    await logout().set('X-CSRF-Token', old.body.csrfToken).expect(403);
    await logout()
      .set('Origin', 'https://other.example')
      .set('X-CSRF-Token', next.body.csrfToken)
      .expect(403);
    await logout().set('X-CSRF-Token', next.body.csrfToken).expect(204);
    await f.http.get(me).set('Cookie', next.cookie).expect(401);
  });

  it('rate limits before password work and rejects an untrusted origin', async () => {
    await f.http
      .post('/api/auth/register')
      .send({ email, password })
      .expect(403);
    for (let i = 0; i < 8; i++)
      await f.post('login').send({ email }).expect(400);
    await f.post('login').send({ email }).expect(429);
  });

  it('fails closed without configuration', async () => {
    f.config.AUTH_CSRF_SECRET = '';
    await f.register().expect(503);
  });
});
