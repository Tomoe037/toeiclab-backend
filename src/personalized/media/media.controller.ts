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
    const file = await this.media.getMediaStream(
      req.userId,
      mediaId,
      req.query.format === 'vtt',
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-store');
    const size = file.data.length;
    const range = req.headers.range;
    if (range !== undefined) {
      const span = byteRange(range, size);
      if (!span) {
        res.status(416).setHeader('Content-Range', 'bytes */' + size);
        res.end();
        return;
      }
      const [start, end] = span;
      res
        .status(206)
        .setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
      res.setHeader('Content-Length', end - start + 1);
      res.end(file.data.subarray(start, end + 1));
      return;
    }
    res.setHeader('Content-Length', String(file.data.length));

    res.send(file.data);
  }
}

export function byteRange(value: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  const a = Number(match[1]),
    b = Number(match[2]);
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return null;
  const start = match[1] ? a : Math.max(0, size - b),
    end = match[1] && match[2] ? Math.min(size - 1, b) : size - 1;
  return start <= end ? [start, end] : null;
}
