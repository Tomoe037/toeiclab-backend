import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { DevUserGuard } from '../dev-user.guard';
import type { PersonalizedRequest } from '../dev-user.guard';
import { CreateSessionDto, UpdateSessionDto } from './session.dto';
import { SessionService } from './session.service';

@Controller('api/personalized/sessions')
@UseGuards(DevUserGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  }),
)
export class SessionController {
  constructor(private readonly sessions: SessionService) {}

  @Post()
  create(@Req() req: PersonalizedRequest, @Body() input: CreateSessionDto) {
    return this.sessions.create(req.userId, input);
  }

  @Get()
  list(@Req() req: PersonalizedRequest) {
    return this.sessions.list(req.userId);
  }

  @Get(':id')
  detail(@Req() req: PersonalizedRequest, @Param('id') id: string) {
    return this.sessions.detail(req.userId, id);
  }

  @Patch(':id')
  update(
    @Req() req: PersonalizedRequest,
    @Param('id') id: string,
    @Body() patch: UpdateSessionDto,
  ) {
    return this.sessions.update(req.userId, id, patch);
  }
}
