import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  ServiceUnavailableException,
  HttpException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import type { Request } from 'express';
import { AuthRepository } from './auth.repository';
import type { CurrentUserDto, LoginDto, RegisterDto } from './auth.contract';

const COOKIE = '__Host-toeiclab';
export const cookieName = COOKIE;
export const lifetime = 7 * 86400000;
const idle = 30 * 60000;
const digest = (token: string) => createHash('sha256').update(token).digest();
function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}
function profile({
  id,
  email,
  role,
  displayName,
}: CurrentUserDto): CurrentUserDto {
  return { id, email, role, displayName };
}
export type AuthRequest = Request & {
  userId: string;
  account: CurrentUserDto;
  csrfToken: string;
  sessionDigest: Buffer;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly config: ConfigService,
  ) {}

  private secret() {
    const secret = this.config.get<string>('AUTH_CSRF_SECRET');
    if (
      this.config.get('AUTH_MODE') !== 'session' ||
      !secret ||
      secret.trim().length < 32
    )
      throw new ServiceUnavailableException('Authentication unavailable');
    return secret;
  }

  checkOrigin(req: Request) {
    this.secret();
    const origin = this.config.get<string>('AUTH_ORIGIN');
    if (
      !origin ||
      !/^https:\/\/[^/]+$/.test(origin) ||
      req.get('origin') !== origin
    )
      throw new ForbiddenException();
  }

  private csrf(token: string) {
    return createHmac('sha256', this.secret())
      .update(token)
      .digest('base64url');
  }

  // Database exceptions may contain SQL parameters. Never forward them to Nest logs.
  private async database<T>(operation: () => Promise<T>) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Authentication unavailable');
    }
  }

  async register(input: RegisterDto) {
    this.secret();
    const salt = randomBytes(16);
    const hash = await derive(input.password, salt);
    const encoded = [
      'scrypt-v1',
      salt.toString('hex'),
      hash.toString('hex'),
    ].join('$');
    return profile(
      await this.database(() =>
        this.repo.register(input.email, input.displayName ?? null, encoded),
      ),
    );
  }

  async login(input: LoginDto) {
    this.secret();
    const identity = await this.database(() =>
      this.repo.localIdentity(input.email),
    );
    const [version, salt, hash] = identity?.passwordHash?.split('$') ?? [];
    const actual = await derive(
      input.password,
      salt ? Buffer.from(salt, 'hex') : randomBytes(16),
    );
    const expected = Buffer.from(hash ?? '', 'hex');
    const valid =
      actual.length === expected.length && timingSafeEqual(actual, expected);
    const error = new UnauthorizedException(
      'Email hoặc mật khẩu không hợp lệ.',
    );
    if (
      !identity ||
      identity.user.status !== 'ACTIVE' ||
      version !== 'scrypt-v1' ||
      !valid
    )
      throw error;
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    if (
      !(await this.database(() =>
        this.repo.startSession(
          identity.userId,
          digest(token),
          now,
          new Date(now.getTime() + lifetime),
        ),
      ))
    )
      throw error;
    return {
      token,
      response: { user: profile(identity.user), csrfToken: this.csrf(token) },
    };
  }

  async authenticate(req: AuthRequest) {
    const token = req.headers.cookie
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith(COOKIE + '='))
      ?.slice(COOKIE.length + 1);
    if (!token || !/^[\w-]{43}$/.test(token)) throw new UnauthorizedException();
    this.secret();
    const sessionDigest = digest(token);
    const user = await this.database(() =>
      this.repo.findSession(sessionDigest),
    );
    const now = new Date();
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      !user.sessionExpiresAt ||
      !(user.sessionExpiresAt > now) ||
      !user.lastSeenAt ||
      !(user.lastSeenAt.getTime() > now.getTime() - idle)
    )
      throw new UnauthorizedException();
    const csrfToken = this.csrf(token);
    if (!['GET', 'HEAD'].includes(req.method)) {
      this.checkOrigin(req);
      const header = Buffer.from(req.get('X-CSRF-Token') ?? '');
      if (
        header.length !== csrfToken.length ||
        !timingSafeEqual(header, Buffer.from(csrfToken))
      )
        throw new ForbiddenException();
    }
    if (
      now.getTime() - user.lastSeenAt.getTime() >= 60000 &&
      !(await this.database(() => this.repo.touch(user.id, sessionDigest, now)))
    )
      throw new UnauthorizedException();
    req.account = profile(user);
    req.userId = user.id;
    req.sessionDigest = sessionDigest;
    req.csrfToken = csrfToken;
  }

  logout(req: AuthRequest) {
    return this.database(() => this.repo.logout(req.userId, req.sessionDigest));
  }
}
