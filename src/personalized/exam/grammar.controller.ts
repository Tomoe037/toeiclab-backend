import {
  Controller,
  UseGuards,
  Get,
  Post,
  Param,
  Req,
  NotFoundException,
  Header,
} from '@nestjs/common';
import { ContentCatalog } from '../../admin/content/catalog.service';
import { SessionGuard } from '../../auth/auth.guards';
import type { AuthRequest } from '../../auth/auth.service';
import { ExamStore } from './store';
import { allGrammar, type Exam } from './bank';
import { start, player } from './engine';

const access = { plans: ['FREE', 'PRO'], aiUnits: 0 };
@Controller('api/grammar')
@UseGuards(SessionGuard)
export class GrammarController {
  constructor(
    private store: ExamStore,
    private catalog: ContentCatalog,
  ) {}
  private exams() {
    return this.catalog.exams(this.store.backend === 'fixture');
  }
  private practice(exams: Exam[], topic: string) {
    const counts = exams.map((e: Exam) => ({
      examId: e.id,
      count: e.groups
        .flatMap((g) => g.questions)
        .filter((q) => q.topic === topic).length,
    }));
    const best = counts.sort((a, b) => b.count - a.count)[0];
    return best?.count
      ? {
          examId: best.examId,
          mode: 'topic' as const,
          topic,
          count: best.count,
        }
      : null;
  }
  private async lesson(topic: string) {
    const item = (await this.catalog.lessons()).find((l) => l.topic === topic);
    if (!item || !allGrammar.includes(topic)) throw new NotFoundException();
    return item;
  }
  @Get() @Header('Cache-Control', 'private, no-store') async catalogue() {
    void this.store.backend;
    const exams = await this.exams();
    return {
      source: 'ToeicLab original',
      topics: (await this.catalog.lessons()).map((l) => ({
        topic: l.topic,
        title: l.title,
        titleVi: l.titleVi,
        priority: l.priority,
        summary: l.summary,
        access,
        practice: this.practice(exams, l.topic),
      })),
    };
  }
  @Get(':topic') async detail(@Param('topic') topic: string) {
    const l = await this.lesson(topic);
    return { ...l, access, practice: this.practice(await this.exams(), topic) };
  }
  @Post(':topic/practice') async begin(
    @Req() r: AuthRequest,
    @Param('topic') topic: string,
  ) {
    await this.lesson(topic);
    const exams = await this.exams();
    const p = this.practice(exams, topic);
    const exam = exams.find((e) => e.id === p?.examId);
    if (!p || !exam) throw new NotFoundException();
    const s = start(exam, { mode: 'topic', topic }, Date.now());
    return player(await this.store.create(r.userId, s), s, Date.now());
  }
}
