import { Res } from '@nestjs/common';
import type { Response } from 'express';
import { byteRange } from '../media/media.controller';
import { buildSilentWav } from '../media/tts.provider';
import {
  Controller,
  UseGuards,
  Get,
  Post,
  Patch,
  Param,
  Req,
  Body,
  NotFoundException,
  ConflictException,
  BadRequestException,
  HttpCode,
  Header,
} from '@nestjs/common';
import { SessionGuard } from '../../auth/auth.guards';
import type { AuthRequest } from '../../auth/auth.service';
import { ContentCatalog } from '../../admin/content/catalog.service';
import { SubscriptionService } from '../../subscription/subscription.service';
import { ExamStore } from './store';
import { grammar, type Exam } from './bank';
import { start, change, retry, player, strict, type Start } from './engine';

const access = { plans: ['FREE', 'PRO'], aiUnits: 0 };
function summary(e: Exam) {
  const questions = e.groups.flatMap((g) => g.questions);
  return {
    id: e.id,
    collection: e.collection,
    title: e.title,
    source: e.source,
    difficulty: e.difficulty,
    version: e.version,
    full: !!e.full,
    timing: e.timing,
    access,
    count: questions.length,
    parts: [...new Set(e.groups.map((g) => g.part))],
    topics: [...new Set(questions.map((q) => q.topic))],
    types: [...new Set(questions.map((q) => q.kind))],
    official: false,
    provenance: e.provenance ?? null,
    listening: e.groups.some((g) => g.audio === 'script-only')
      ? 'script-only'
      : e.groups.some((g) => g.audio === 'silent')
        ? 'fixture-silent'
        : 'none',
  };
}
export function partInfo(exams: Exam[]) {
  return Array.from({ length: 7 }, (_, i) => {
    const part = i + 1;
    const counts = exams.map((e) => ({
      examId: e.id,
      count: e.groups
        .filter((g) => g.part === part)
        .reduce((n, g) => n + g.questions.length, 0),
    }));
    const best = counts.sort((a, b) => b.count - a.count)[0];
    return {
      part,
      access,
      examId: best?.count ? best.examId : null,
      count: best?.count ?? 0,
      listening: part <= 4 ? 'script-only' : null,
    };
  });
}
@Controller('api/exams')
@UseGuards(SessionGuard)
export class ExamController {
  constructor(
    private store: ExamStore,
    private plans: SubscriptionService,
    private catalog: ContentCatalog,
  ) {}
  private available() {
    return this.catalog.exams(this.store.backend === 'fixture');
  }
  private async exam(key: string) {
    const e = (await this.available()).find((x) => x.id === key);
    if (!e) throw new NotFoundException();
    return e;
  }
  @Get() async catalogue(@Req() r: AuthRequest) {
    const storage = this.store.backend;
    const exams = await this.available();
    return {
      storage,
      plan: (await this.plans.snapshot(r.userId)).plan,
      exams: exams.map(summary),
      parts: partInfo(exams),
      grammar: grammar.map((topic) => ({
        topic,
        access,
        count: exams
          .flatMap((e) => e.groups)
          .flatMap((g) => g.questions)
          .filter((q) => q.topic === topic && q.kind === 'grammar').length,
      })),
    };
  }
  @Get('attempts') async history(@Req() r: AuthRequest) {
    return (await this.store.list(r.userId)).map(({ id, snapshot: s }) => ({
      id,
      examId: s.exam.id,
      title: s.exam.title,
      version: s.exam.version,
      status: s.status,
      mode: s.mode,
      startedAt: new Date(s.startedAt).toISOString(),
      submittedAt: s.submittedAt ? new Date(s.submittedAt).toISOString() : null,
      accuracy: s.result?.accuracy ?? null,
      total: s.result?.total ?? null,
      correct: s.result?.correct ?? null,
      incorrect: s.result?.incorrect ?? null,
      unanswered: s.result?.unanswered ?? null,
      scaledScore: null,
    }));
  }
  @Get('attempts/:id')
  @Header('Cache-Control', 'private, no-store')
  async resume(@Req() r: AuthRequest, @Param('id') id: string) {
    const s = await this.store.access(r.userId, id, () => {});
    return player(id, s, Date.now());
  }
  @Get('attempts/:id/results')
  @Header('Cache-Control', 'private, no-store')
  async results(@Req() r: AuthRequest, @Param('id') id: string) {
    const view = await this.resume(r, id);
    if (!view.result) throw new ConflictException('NOT_FINISHED');
    return view;
  }
  @Get('attempts/:id/media/:group')
  async media(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Param('group') group: string,
    @Res() res: Response,
  ) {
    const view = await this.resume(r, id);
    const active = view.groups.find((g) => g.id === group);
    if (view.source !== 'fixture' || active?.audio !== 'silent')
      throw new NotFoundException();
    const data = buildSilentWav(2);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = r.headers.range;
    if (range !== undefined) {
      const span = byteRange(range, data.length);
      if (!span) {
        res.status(416).setHeader('Content-Range', 'bytes */' + data.length);
        res.end();
        return;
      }
      const [a, b] = span;
      res
        .status(206)
        .setHeader('Content-Range', 'bytes ' + a + '-' + b + '/' + data.length);
      res.setHeader('Content-Length', b - a + 1);
      res.end(data.subarray(a, b + 1));
      return;
    }
    res.setHeader('Content-Length', data.length);
    res.end(data);
  }
  @Get(':key') async detail(@Param('key') key: string) {
    return summary(await this.exam(key));
  }
  @Post(':key/attempts') async create(
    @Req() r: AuthRequest,
    @Param('key') key: string,
    @Body() body: unknown,
  ) {
    const selection = strict(body, ['mode', 'part', 'topic', 'kind']) as Start;
    if (selection.mode === 'retry') throw new BadRequestException('USE_RETRY');
    const s = start(await this.exam(key), selection, Date.now());
    return player(await this.store.create(r.userId, s), s, Date.now());
  }
  @Patch('attempts/:id/progress') async save(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.store.access(r.userId, id, (state, now) =>
      change(state, body, false, now),
    );
    return player(id, s, Date.now());
  }
  @Post('attempts/:id/submit')
  @HttpCode(200)
  async submit(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const s = await this.store.access(r.userId, id, (state, now) =>
      change(state, body, true, now),
    );
    return player(id, s, Date.now());
  }
  @Post('attempts/:id/retry') async mistakes(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    strict(body ?? {}, []);
    const previous = await this.store.access(r.userId, id, () => {});
    await this.exam(previous.exam.id);
    const s = retry(previous, Date.now());
    return player(await this.store.create(r.userId, s), s, Date.now());
  }
}
