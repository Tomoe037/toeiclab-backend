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
import { SessionGuard } from '../../auth/auth.guards';
import type { AuthRequest } from '../../auth/auth.service';
import { ExamStore } from './store';
import { bank, grammar, type Exam } from './bank';
import { lessons } from './grammar-data';
import { start, player } from './engine';

const access = { plans: ['FREE', 'PRO'], aiUnits: 0 };
@Controller('api/grammar')
@UseGuards(SessionGuard)
export class GrammarController {
  constructor(private store: ExamStore) {}
  private exams() {
    return bank.filter(
      (e) =>
        e.status === 'published' &&
        (e.source !== 'fixture' || this.store.backend === 'fixture'),
    );
  }
  private practice(topic: string) {
    const counts = this.exams().map((e: Exam) => ({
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
  private lesson(topic: string) {
    const item = lessons.find((l) => l.topic === topic);
    if (!item || !grammar.includes(topic)) throw new NotFoundException();
    return item;
  }
  @Get() @Header('Cache-Control', 'private, no-store') catalogue() {
    void this.store.backend;
    return {
      source: 'ToeicLab original',
      topics: lessons.map((l) => ({
        topic: l.topic,
        title: l.title,
        titleVi: l.titleVi,
        priority: l.priority,
        summary: l.summary,
        access,
        practice: this.practice(l.topic),
      })),
    };
  }
  @Get(':topic') detail(@Param('topic') topic: string) {
    const l = this.lesson(topic);
    return { ...l, access, practice: this.practice(topic) };
  }
  @Post(':topic/practice') async begin(
    @Req() r: AuthRequest,
    @Param('topic') topic: string,
  ) {
    this.lesson(topic);
    const p = this.practice(topic);
    const exam = this.exams().find((e) => e.id === p?.examId);
    if (!p || !exam) throw new NotFoundException();
    const s = start(exam, { mode: 'topic', topic }, Date.now());
    return player(await this.store.create(r.userId, s), s, Date.now());
  }
}
