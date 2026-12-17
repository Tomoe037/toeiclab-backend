import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { isUnsignedBigIntId } from './unsigned-bigint-id';

const LOOPBACK_ADDRESSES = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

export type PersonalizedRequest = Request & { userId: string };

@Injectable()
export class DevUserGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<PersonalizedRequest>();
    const userId = this.config.get<string>('DEV_USER_ID')?.trim();

    if (
      this.config.get<string>('NODE_ENV') !== 'development' ||
      !LOOPBACK_ADDRESSES.includes(request.socket.remoteAddress ?? '') ||
      !isUnsignedBigIntId(userId)
    ) {
      throw new UnauthorizedException();
    }

    request.userId = userId;
    return true;
  }
}
