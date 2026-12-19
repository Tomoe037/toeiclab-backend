import {
  HttpCode,
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { SessionGuard } from '../../auth/auth.guards';
import type { AuthRequest } from '../../auth/auth.service';
import { ratings, type Rating } from './scheduler';
import { ReviewService, reviewId } from './review.service';
import { ReviewReads } from './review.reads';

class Submission {
  @IsString() @Matches(/^[a-zA-Z0-9_.:-]{1,128}$/) declare submissionId: string;
}
class Single extends Submission {
  @IsIn(ratings) declare rating: Rating;
  @IsInt() @Min(0) @Max(4294967294) declare expectedRevision: number;
}
class Item {
  @IsString() declare wordId: string;
  @IsIn(ratings) declare rating: Rating;
  @IsInt() @Min(0) @Max(4294967294) declare expectedRevision: number;
}
class Batch extends Submission {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => Item)
  declare items: Item[];
}
class Start extends Submission {
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(200)
  declare title?: string;
  @IsIn(['flashcard', 'quiz']) declare mode: string;
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  declare wordIds: string[];
}
@Controller('api/personalized')
@UseGuards(SessionGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  }),
)
export class ReviewController {
  constructor(
    private readonly service: ReviewService,
    private readonly reads: ReviewReads,
  ) {}
  @Patch('words/:id/progress')
  grade(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: Single,
  ) {
    return this.service.submit(req.userId, body.submissionId, {
      kind: 'grade',
      items: [
        {
          wordId: reviewId(id),
          rating: body.rating,
          expectedRevision: body.expectedRevision,
        },
      ],
    });
  }
  @Post('reviews/sessions')
  start(@Req() req: AuthRequest, @Body() body: Start) {
    return this.service.submit(req.userId, body.submissionId, {
      kind: 'start',
      mode: body.mode,
      title: body.title?.trim() || null,
      wordIds: body.wordIds.map(reviewId),
    });
  }
  @Get('reviews/sessions/:id')
  session(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.session(req.userId, reviewId(id));
  }
  @Post('reviews/:id/complete')
  @HttpCode(200)
  complete(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: Batch,
  ) {
    if (
      new Set(body.items.map((i) => reviewId(i.wordId))).size !==
      body.items.length
    )
      throw new BadRequestException();
    return this.service.submit(req.userId, body.submissionId, {
      kind: 'complete',
      sessionId: reviewId(id),
      items: body.items
        .map((i) => ({
          wordId: i.wordId,
          rating: i.rating,
          expectedRevision: i.expectedRevision,
        }))
        .sort((a, b) => a.wordId.localeCompare(b.wordId)),
    });
  }
  @Get('reviews/due')
  due(@Req() req: AuthRequest, @Query() query: Record<string, string>) {
    return this.reads.due(req.userId, query);
  }
  @Get('progress')
  progress(@Req() req: AuthRequest, @Query() query: Record<string, string>) {
    return this.reads.history(req.userId, query);
  }
  @Get('sets/:id/progress')
  set(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Query() query: Record<string, string>,
  ) {
    return this.reads.set(req.userId, reviewId(id), query);
  }
}
