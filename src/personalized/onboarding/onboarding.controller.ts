import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../../auth/auth.guards';
import type { AuthRequest } from '../../auth/auth.service';
import { OnboardingService } from './onboarding.service';

@Controller('api/personalized/onboarding')
@UseGuards(SessionGuard)
export class OnboardingController {
  constructor(private readonly service: OnboardingService) {}
  private owner(req: AuthRequest) {
    if (Object.keys(req.query).length)
      throw new BadRequestException('Unexpected query');
    return req.userId;
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  get(@Req() req: AuthRequest) {
    return this.service.get(this.owner(req));
  }
  @Patch()
  @Header('Cache-Control', 'private, no-store')
  patch(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.patch(this.owner(req), body);
  }
}
