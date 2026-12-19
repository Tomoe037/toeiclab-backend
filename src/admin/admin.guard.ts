import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthRequest } from '../auth/auth.service';

// Runs after SessionGuard (authentication, session, CSRF). Role comes from the DB-backed session, never from the client.
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthRequest>();
    if (req.account?.role !== 'ADMIN') throw new ForbiddenException();
    return true;
  }
}
