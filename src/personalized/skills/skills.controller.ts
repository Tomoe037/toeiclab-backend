import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ContentCatalog } from '../../admin/content/catalog.service';
import { SessionGuard } from '../../auth/auth.guards';
import type { AuthRequest } from '../../auth/auth.service';
import { strict } from '../exam/engine';
import {
  ASSESSMENT_PROVIDER,
  assess,
  speakingCriteria,
  unavailable,
  writingCriteria,
  type AssessmentProvider,
} from './assessment';
import {
  provenance,
  speakingTasks,
  writingTasks,
  type SpeakingTask,
  type WritingTask,
} from './data';
import { begin, completeSpeaking, saveDraft, submitWriting } from './engine';
import { SkillStore, type SkillState } from './store';

const access = { plans: ['FREE', 'PRO'], aiUnits: 0 };
const iso = (v: number | null) =>
  v === null ? null : new Date(v).toISOString();
const common = { official: false, provenance, access };
const writingSummary = (t: WritingTask) => ({
  id: t.id,
  type: t.type,
  title: t.title,
  difficulty: t.difficulty,
  timeLimitSeconds: t.timeLimitSeconds,
  minWords: t.minWords,
  maxWords: t.maxWords,
  keywords: t.keywords ?? null,
  ...common,
});
const writingDetail = (t: WritingTask) => ({
  ...writingSummary(t),
  instructions: t.instructions,
  prompt: t.prompt,
  picture: t.picture ?? null,
  tips: t.tips,
  timer: 'advisory',
});
const speakingSummary = (t: SpeakingTask) => ({
  id: t.id,
  type: t.type,
  etsQuestion: t.etsQuestion,
  title: t.title,
  difficulty: t.difficulty,
  prepSeconds: t.prepSeconds,
  readSeconds: t.readSeconds,
  responseSeconds: t.responseSeconds,
  ...common,
});
const recordingContract = {
  mode: 'client-local',
  serverStoresAudio: false,
  uploadAccepted: false,
  note: 'Ghi âm và nghe lại ngay trên trình duyệt (MediaRecorder). Backend không nhận file âm thanh; gửi complete kèm metadata durationMs.',
  maxDurationMs: 300000,
};
const speakingDetail = (t: SpeakingTask) => ({
  ...speakingSummary(t),
  instructions: t.instructions,
  text: t.text ?? null,
  picture: t.picture ?? null,
  script: t.script ?? null,
  information: t.information ?? null,
  tips: t.tips,
  recording: recordingContract,
});
const find = <T extends { id: string }>(list: T[], id: string) => {
  const t = list.find((x) => x.id === id);
  if (!t) throw new NotFoundException();
  return t;
};

@Controller('api/writing')
@UseGuards(SessionGuard)
export class WritingController {
  constructor(
    private catalog: ContentCatalog,
    private store: SkillStore,
    @Inject(ASSESSMENT_PROVIDER) private ai: AssessmentProvider,
  ) {}
  private async taskOf(s: SkillState): Promise<WritingTask> {
    return (
      (s.task as WritingTask | undefined) ??
      find([...(await this.catalog.writing()), ...writingTasks], s.taskId)
    );
  }
  private async view(id: string, s: SkillState) {
    const task = await this.taskOf(s);
    const done = s.status === 'submitted';
    return {
      id,
      kind: 'writing',
      taskId: s.taskId,
      status: s.status,
      revision: s.revision,
      startedAt: iso(s.startedAt),
      submittedAt: iso(s.submittedAt),
      text: s.text,
      wordCount: s.wordCount,
      meetsMinimum: s.wordCount >= task.minWords,
      task: writingDetail(task),
      assessment: done
        ? await assess(this.ai, 'writing', {
            taskId: task.id,
            type: task.type,
            prompt: task.prompt,
            text: s.text,
          })
        : null,
      reference: done ? task.reference : null,
    };
  }
  @Get() @Header('Cache-Control', 'private, no-store') async catalogue() {
    void this.store.backend;
    return {
      storage: this.store.backend,
      assessment: { ...unavailable('writing'), criteria: [...writingCriteria] },
      groups: [
        {
          type: 'picture-sentence',
          etsQuestion: 'Q1–5',
          timeLimitSeconds: 480,
        },
        { type: 'email-response', etsQuestion: 'Q6–7', timeLimitSeconds: 600 },
        { type: 'opinion-essay', etsQuestion: 'Q8', timeLimitSeconds: 1800 },
      ],
      tasks: (await this.catalog.writing()).map(writingSummary),
    };
  }
  @Get('attempts') async history(@Req() r: AuthRequest) {
    return Promise.all(
      (await this.store.list(r.userId, 'writing')).map(
        async ({ id, snapshot: s }) => {
          const t = await this.taskOf(s);
          return {
            id,
            taskId: s.taskId,
            type: t.type,
            title: t.title,
            status: s.status,
            revision: s.revision,
            startedAt: iso(s.startedAt),
            submittedAt: iso(s.submittedAt),
            wordCount: s.wordCount,
            graded: false,
            assessmentStatus: 'assessmentUnavailable',
          };
        },
      ),
    );
  }
  @Get('attempts/:id')
  @Header('Cache-Control', 'private, no-store')
  async resume(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.view(
      id,
      await this.store.access(r.userId, id, 'writing', () => {}),
    );
  }
  @Get('attempts/:id/review')
  @Header('Cache-Control', 'private, no-store')
  async review(@Req() r: AuthRequest, @Param('id') id: string) {
    const v = await this.resume(r, id);
    if (v.status !== 'submitted') throw new ConflictException('NOT_SUBMITTED');
    return v;
  }
  @Patch('attempts/:id/draft') async draft(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.view(
      id,
      await this.store.access(r.userId, id, 'writing', (s) =>
        saveDraft(s, body),
      ),
    );
  }
  @Post('attempts/:id/submit') @HttpCode(200) async submit(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.view(
      id,
      await this.store.access(r.userId, id, 'writing', (s) =>
        submitWriting(s, body, Date.now()),
      ),
    );
  }
  @Get(':taskId') async detail(@Param('taskId') taskId: string) {
    return writingDetail(find(await this.catalog.writing(), taskId));
  }
  @Post(':taskId/attempts') async start(
    @Req() r: AuthRequest,
    @Param('taskId') taskId: string,
    @Body() body: unknown,
  ) {
    strict(body ?? {}, []);
    const task = find(await this.catalog.writing(), taskId);
    const s = begin('writing', task.id, Date.now());
    s.task = task;
    return this.view(await this.store.create(r.userId, s), s);
  }
}

@Controller('api/speaking')
@UseGuards(SessionGuard)
export class SpeakingController {
  constructor(
    private catalog: ContentCatalog,
    private store: SkillStore,
    @Inject(ASSESSMENT_PROVIDER) private ai: AssessmentProvider,
  ) {}
  private async taskOf(s: SkillState): Promise<SpeakingTask> {
    return (
      (s.task as SpeakingTask | undefined) ??
      find([...(await this.catalog.speaking()), ...speakingTasks], s.taskId)
    );
  }
  private async view(id: string, s: SkillState) {
    const task = await this.taskOf(s);
    const done = s.status === 'submitted';
    return {
      id,
      kind: 'speaking',
      taskId: s.taskId,
      status: s.status,
      revision: s.revision,
      startedAt: iso(s.startedAt),
      completedAt: iso(s.submittedAt),
      task: speakingDetail(task),
      recording: s.recording ?? null,
      audioStored: false,
      pronunciationVerified: false,
      assessment: done
        ? await assess(this.ai, 'speaking', {
            taskId: task.id,
            type: task.type,
          } as never)
        : null,
      sample: done ? task.sample : null,
    };
  }
  @Get() @Header('Cache-Control', 'private, no-store') async catalogue() {
    return {
      storage: this.store.backend,
      recording: recordingContract,
      assessment: {
        ...unavailable('speaking'),
        criteria: [...speakingCriteria],
      },
      groups: [
        {
          type: 'read-aloud',
          etsQuestion: 'Q1–2',
          prepSeconds: 45,
          responseSeconds: 45,
        },
        {
          type: 'describe-picture',
          etsQuestion: 'Q3–4',
          prepSeconds: 45,
          responseSeconds: 30,
        },
        {
          type: 'respond-questions',
          etsQuestion: 'Q5–7',
          prepSeconds: 3,
          responseSeconds: [15, 15, 30],
        },
        {
          type: 'respond-information',
          etsQuestion: 'Q8–10',
          readSeconds: 45,
          prepSeconds: 3,
          responseSeconds: [15, 15, 30],
        },
        {
          type: 'express-opinion',
          etsQuestion: 'Q11',
          prepSeconds: 45,
          responseSeconds: 60,
        },
      ],
      tasks: (await this.catalog.speaking()).map(speakingSummary),
    };
  }
  @Get('attempts') async history(@Req() r: AuthRequest) {
    return Promise.all(
      (await this.store.list(r.userId, 'speaking')).map(
        async ({ id, snapshot: s }) => {
          const t = await this.taskOf(s);
          return {
            id,
            taskId: s.taskId,
            type: t.type,
            title: t.title,
            status: s.status,
            revision: s.revision,
            startedAt: iso(s.startedAt),
            completedAt: iso(s.submittedAt),
            recordedLocally: s.recording?.mode === 'client-local',
            graded: false,
            assessmentStatus: 'assessmentUnavailable',
          };
        },
      ),
    );
  }
  @Get('attempts/:id')
  @Header('Cache-Control', 'private, no-store')
  async resume(@Req() r: AuthRequest, @Param('id') id: string) {
    return this.view(
      id,
      await this.store.access(r.userId, id, 'speaking', () => {}),
    );
  }
  @Get('attempts/:id/review')
  @Header('Cache-Control', 'private, no-store')
  async review(@Req() r: AuthRequest, @Param('id') id: string) {
    const v = await this.resume(r, id);
    if (v.status !== 'submitted') throw new ConflictException('NOT_COMPLETED');
    return v;
  }
  @Post('attempts/:id/complete') @HttpCode(200) async complete(
    @Req() r: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.view(
      id,
      await this.store.access(r.userId, id, 'speaking', (s) =>
        completeSpeaking(s, body, Date.now()),
      ),
    );
  }
  @Get(':taskId') async detail(@Param('taskId') taskId: string) {
    return speakingDetail(find(await this.catalog.speaking(), taskId));
  }
  @Post(':taskId/attempts') async start(
    @Req() r: AuthRequest,
    @Param('taskId') taskId: string,
    @Body() body: unknown,
  ) {
    strict(body ?? {}, []);
    const task = find(await this.catalog.speaking(), taskId);
    const s = begin('speaking', task.id, Date.now());
    s.task = task;
    return this.view(await this.store.create(r.userId, s), s);
  }
}
