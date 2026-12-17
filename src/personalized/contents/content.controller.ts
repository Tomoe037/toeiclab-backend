import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DevUserGuard } from '../dev-user.guard';
import type { PersonalizedRequest } from '../dev-user.guard';
import { ContentService } from './content.service';

@Controller('api/personalized')
@UseGuards(DevUserGuard)
export class ContentController {
  constructor(private readonly contents: ContentService) {}

  @Post('sessions/:id/generate')
  @HttpCode(HttpStatus.OK)
  generate(@Req() req: PersonalizedRequest, @Param('id') id: string) {
    return this.contents.generate(req.userId, id);
  }

  @Get('sessions/:id/contents')
  list(
    @Req() req: PersonalizedRequest,
    @Param('id') id: string,
    @Query('activityType') activityType?: string,
  ) {
    if (
      activityType !== undefined &&
      activityType !== 'reading' &&
      activityType !== 'listening'
    ) {
      throw new BadRequestException(
        'activityType phải là reading hoặc listening.',
      );
    }
    return this.contents.list(req.userId, id, activityType);
  }

  @Get('contents/:id')
  get(@Req() req: PersonalizedRequest, @Param('id') id: string) {
    return this.contents.get(req.userId, id);
  }
}
