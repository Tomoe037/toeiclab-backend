import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import type { AccountRole } from './auth.contract';
import { AuthService, type AuthRequest } from './auth.service';

export const Roles = (...roles: AccountRole[]) =>
  SetMetadata('authRoles', roles);

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    await this.auth.authenticate(req);
    const required = this.reflector.getAllAndOverride<AccountRole[]>(
      'authRoles',
      [ctx.getHandler(), ctx.getClass()],
    );
    if (required && !required.includes(req.account.role))
      throw new ForbiddenException();
    return true;
  }
}

@Injectable()
export class AuthLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number>();
  private until = 0;
  constructor(private readonly auth: AuthService) {}
  private limit(key: string, max: number) {
    const hits = (this.hits.get(key) ?? 0) + 1;
    if (hits > max || (!this.hits.has(key) && this.hits.size >= 10000))
      throw new HttpException('Quá nhiều yêu cầu.', 429);
    this.hits.set(key, hits);
  }
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    const now = Date.now();
    if (now >= this.until) {
      this.hits.clear();
      this.until = now + 60000;
    }
    const action = ctx.getHandler().name;
    this.limit(action + ':ip:' + req.ip, action === 'me' ? 120 : 20);
    if (req.method === 'POST') this.auth.checkOrigin(req);
    const body = req.body as { email?: unknown } | undefined;
    if (typeof body?.email === 'string') {
      const key = createHash('sha256')
        .update(body.email.trim().toLowerCase())
        .digest('hex');
      this.limit(action + ':email:' + key, 8);
    }
    return true;
  }
}
