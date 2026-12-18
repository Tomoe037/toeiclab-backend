import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { DevUserGuard } from '../dev-user.guard';
import type { PersonalizedRequest } from '../dev-user.guard';
import { MediaService } from './media.service';

@Controller('api/personalized')
@UseGuards(DevUserGuard)
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('contents/:id/audio')
  @HttpCode(HttpStatus.CREATED)
  generateAudio(@Req() req: PersonalizedRequest, @Param('id') id: string) {
    return this.media.generateAudio(req.userId, id);
  }

  @Get('contents/:id/media')
  listMedia(@Req() req: PersonalizedRequest, @Param('id') id: string) {
    return this.media.listMedia(req.userId, id);
  }

  @Get('media/:mediaId/stream')
  async streamMedia(
    @Req() req: PersonalizedRequest,
    @Param('mediaId') mediaId: string,
    @Res() res: Response,
  ) {
    const file = await this.media.getMediaStream(req.userId, mediaId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.data.length));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(file.data);
  }
}
