import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../auth/auth.guards';
import type { AuthRequest } from '../auth/auth.service';
import { bank, validateBank, type Exam } from '../personalized/exam/bank';
import { strict } from '../personalized/exam/engine';
import { AdminGuard } from './admin.guard';
import { AdminService, pageQuery } from './admin.service';
import { AuditService } from './audit.service';
import { AdminContentService } from './content/content.service';
import { AdminSchema } from './content/schema.service';

const NOSTORE = () => Header('Cache-Control', 'private, no-store');
@Controller('api/admin')
@UseGuards(SessionGuard, AdminGuard)
export class AdminController {
  constructor(
    private admin: AdminService,
    private content: AdminContentService,
    private audit: AuditService,
    private schema: AdminSchema,
  ) {}
  @NOSTORE() @Get('dashboard') dashboard() {
    return this.admin.dashboard();
  }
  @NOSTORE() @Get('users') users(@Query() q: Record<string, unknown>) {
    return this.admin.users(q);
  }
  @NOSTORE() @Get('users/:id') user(@Param('id') id: string) {
    return this.admin.user(id);
  }
  @NOSTORE()
  @Post('users/:id/subscription/grant')
  @HttpCode(200)
  async grant(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const b = strict(body, ['days', 'reason', 'requestId']);
    const out = await this.admin.grant(
      r.userId,
      id,
      b.days,
      b.reason,
      b.requestId,
    );
    await this.audit.record(r.userId, 'subscription.grant', 'user', id, b);
    return out;
  }
  @NOSTORE()
  @Post('users/:id/subscription/revoke')
  @HttpCode(200)
  async revoke(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const b = strict(body, ['reason', 'requestId']);
    const out = await this.admin.revoke(r.userId, id, b.reason, b.requestId);
    await this.audit.record(r.userId, 'subscription.revoke', 'user', id, b);
    return out;
  }
  @NOSTORE()
  @Post('users/:id/status')
  @HttpCode(200)
  async status(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const b = strict(body, ['status']);
    const out = await this.admin.setStatus(r.userId, id, b.status);
    await this.audit.record(
      r.userId,
      b.status === 'DISABLED' ? 'user.disable' : 'user.enable',
      'user',
      id,
      b,
    );
    return out;
  }
  @NOSTORE() @Get('audit') async auditLog(
    @Query() raw: Record<string, unknown>,
  ) {
    if (!(await this.schema.has('admin_audit_log')))
      throw new ServiceUnavailableException('AUDIT_UNAVAILABLE');
    const { page, pageSize } = pageQuery(raw, ['page', 'pageSize', 'action']);
    const action =
      typeof raw.action === 'string' && /^[a-z.]{1,48}$/.test(raw.action)
        ? raw.action
        : undefined;
    return this.audit.list(page, pageSize, action);
  }
  @NOSTORE() @Get('content') catalogue() {
    return this.content.catalogue();
  }
  @NOSTORE()
  @Post('content/exams/validate')
  @HttpCode(200)
  validate(@Body() body: unknown) {
    const b = strict(body, ['exam']);
    try {
      const e = validateBank(structuredClone(b.exam) as Exam);
      return {
        valid: true,
        persisted: false,
        idConflict: bank.some((x) => x.id === e.id),
        summary: {
          id: e.id,
          version: e.version,
          groups: e.groups.length,
          questions: e.groups.reduce((n, g) => n + g.questions.length, 0),
          parts: [...new Set(e.groups.map((g) => g.part))].sort(),
        },
      };
    } catch (e) {
      return {
        valid: false,
        persisted: false,
        error: e instanceof Error ? e.message : 'Invalid exam bank',
      };
    }
  }
  @NOSTORE() @Get('content/vocabulary-sets') vocabularySets(
    @Query() raw: Record<string, unknown>,
  ) {
    return this.admin.vocabularySets(raw);
  }
  @NOSTORE()
  @Post('content/:type/import/preview')
  @HttpCode(200)
  preview(@Param('type') type: string, @Body() body: unknown) {
    return this.content.importPreview(type, body);
  }
  @NOSTORE()
  @Post('content/:type/import/confirm')
  @HttpCode(200)
  confirm(
    @Req() r: AuthRequest,
    @Param('type') type: string,
    @Body() body: unknown,
  ) {
    return this.content.importConfirm(r.userId, type, body);
  }
  @NOSTORE() @Get('content/:type') list(
    @Param('type') type: string,
    @Query() raw: Record<string, unknown>,
  ) {
    return this.content.list(type, raw);
  }
  @NOSTORE() @Post('content/:type') create(
    @Req() r: AuthRequest,
    @Param('type') type: string,
    @Body() body: unknown,
  ) {
    return this.content.create(r.userId, type, body);
  }
  @NOSTORE() @Get('content/:type/:id') item(
    @Param('type') type: string,
    @Param('id') id: string,
  ) {
    return this.content.detail(type, id);
  }
  @NOSTORE() @Patch('content/:type/:id') update(
    @Req() r: AuthRequest,
    @Param('type') type: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.content.update(r.userId, type, id, body);
  }
  @NOSTORE()
  @Post('content/:type/:id/status')
  @HttpCode(200)
  setStatus(
    @Req() r: AuthRequest,
    @Param('type') type: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.content.setStatus(r.userId, type, id, body);
  }
}
