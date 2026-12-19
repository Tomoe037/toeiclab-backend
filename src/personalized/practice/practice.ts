import { Inject } from '@nestjs/common';
import { AUDIO_STORAGE } from '../media/audio-storage.service';
import type { AudioStorageProvider } from '../media/media.types';
import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Body,
  Param,
  UseGuards,
  Injectable,
  HttpCode,
  NotFoundException,
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { SessionGuard } from '../../auth/auth.guards';
import type { AuthRequest } from '../../auth/auth.service';
import { isUnsignedBigIntId } from '../unsigned-bigint-id';
import {
  quiz,
  grade,
  blanks,
  comprehension,
  type Word,
  type Question,
  type Mode,
  type Answers,
  type Cue,
} from './engine';
type State = {
  version: 1;
  mode: Mode;
  revision: number;
  questions: Question[];
  answers: Answers;
  submissionId?: string;
  result?: ReturnType<typeof grade>;
  mediaId?: string;
  isMock?: boolean;
  maskPercent?: number;
  parentId?: string;
};
type Row = {
  id: string;
  sessionId: string;
  contentId: string;
  status: string;
  state: State;
};
function fields(raw: unknown, allowed: string[]): Record<string, unknown> {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some((k) => !allowed.includes(k))
  )
    throw new BadRequestException('INVALID_FIELDS');
  return raw as Record<string, unknown>;
}
function id(x: unknown) {
  if (typeof x !== 'string' || !isUnsignedBigIntId(x))
    throw new BadRequestException('INVALID_ID');
  return x;
}
function view(row: Row) {
  const { state, ...base } = row;
  const { questions, submissionId, result, ...rest } = state;
  return {
    ...base,
    ...rest,
    questions: questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: q.options,
      utteranceId: q.utteranceId,
      segmentId: q.segmentId,
      startMs: q.startMs,
      endMs: q.endMs,
    })),
    ...(result ? { result, submissionId } : {}),
  };
}
const ownerSql =
  ' FROM practice_attempts a JOIN learning_sessions s ON s.id=a.session_id JOIN vocabulary_sets v ON v.id=s.set_id JOIN generated_contents c ON c.id=a.content_id AND c.session_id=s.id WHERE s.user_id=? AND v.user_id=? AND a.answers->>"$.version"="1"';
@Injectable()
export class PracticeService {
  constructor(
    private db: DataSource,
    @Inject(AUDIO_STORAGE) private storage: AudioStorageProvider,
  ) {}
  private async load(
    m: EntityManager,
    user: string,
    key: string,
    lock = false,
  ) {
    const [r] = await m.query<Row[]>(
      'SELECT CAST(a.id AS CHAR) id,CAST(s.id AS CHAR) sessionId,CAST(c.id AS CHAR) contentId,a.status,a.answers AS state' +
        ownerSql +
        ' AND a.id=?' +
        (lock ? ' FOR UPDATE' : ''),
      [user, user, id(key)],
    );
    if (!r) throw new NotFoundException();
    return r;
  }
  private async insert(
    m: EntityManager,
    user: string,
    session: string,
    content: string,
    state: State,
  ) {
    await m.query(
      'INSERT INTO practice_attempts(session_id,content_id,answers,created_at) VALUES(?,?,?,UTC_TIMESTAMP())',
      [session, content, JSON.stringify(state)],
    );
    const [r] = await m.query<{ id: string }[]>(
      'SELECT CAST(LAST_INSERT_ID() AS CHAR) id',
    );
    return view(await this.load(m, user, r.id));
  }
  create(user: string, raw: unknown) {
    const body = fields(raw, [
      'sessionId',
      'mode',
      'contentId',
      'mediaId',
      'maskPercent',
      'utteranceId',
      'activityId',
      'activityType',
    ]);
    const session = id(body.sessionId),
      mode = body.mode as Mode;
    if (
      ![
        'meaning',
        'english',
        'context',
        'typing',
        'dictation',
        'fill',
        'comprehension',
      ].includes(mode)
    )
      throw new BadRequestException('INVALID_MODE');
    return this.db.transaction(async (m) => {
      const [s] = await m.query<
        { settings: { activities: { type: string }[] } }[]
      >(
        'SELECT s.settings FROM learning_sessions s JOIN vocabulary_sets v ON v.id=s.set_id WHERE s.id=? AND s.user_id=? AND v.user_id=? FOR UPDATE',
        [session, user, user],
      );
      if (!s) throw new NotFoundException();
      if (
        !['dictation', 'fill'].includes(mode) &&
        ['mediaId', 'maskPercent', 'utteranceId'].some((k) =>
          Object.hasOwn(body, k),
        )
      )
        throw new BadRequestException('INVALID_FIELDS');
      if (
        !['dictation', 'fill', 'comprehension'].includes(mode) &&
        body.contentId !== undefined
      )
        throw new BadRequestException('INVALID_FIELDS');
      const state: State = {
        mode,
        revision: 0,
        answers: {},
        questions: [],
        version: 1,
      };
      let content: string;
      let activity = 'quiz';
      if (['dictation', 'fill', 'comprehension'].includes(mode)) {
        content = id(body.contentId);
        const [c] = await m.query<
          { type: string; body: { questions?: unknown } }[]
        >(
          'SELECT type,body FROM generated_contents WHERE id=? AND session_id=? AND type IN ("reading","dialogue")',
          [content, session],
        );
        if (!c) throw new NotFoundException();
        activity = c.type === 'reading' ? 'reading' : 'listening';
        if (mode === 'comprehension') {
          const authored = await m.query<unknown[]>(
            'SELECT prompt,options,correct_answer->"$.correctIndex" AS correctIndex,explanation FROM generated_questions WHERE content_id=? AND question_type="comprehension-v1" ORDER BY order_index,id',
            [content],
          );
          state.questions = comprehension(
            authored.length ? authored : c.body.questions,
          );
        } else {
          if (c.type !== 'dialogue')
            throw new BadRequestException('NOT_DIALOGUE');
          state.mediaId = id(body.mediaId);
          const [media] = await m.query<
            {
              metadata: {
                storageKey: string;
                isMock: boolean;
                subtitles: Cue[];
                hasVerifiedTimestamps: boolean;
              };
            }[]
          >(
            'SELECT metadata FROM generated_media WHERE id=? AND content_id=? AND type="audio" AND role="dialogue_audio"',
            [state.mediaId, content],
          );
          if (!media) throw new NotFoundException();
          const meta = media.metadata;
          if (
            !Array.isArray(meta?.subtitles) ||
            !meta.storageKey ||
            !(await this.storage.exists(meta.storageKey)) ||
            (!meta.isMock && !meta.hasVerifiedTimestamps)
          )
            throw new UnprocessableEntityException('NO_AUDIO');
          state.isMock = meta.isMock;
          state.maskPercent = (
            body.maskPercent === undefined
              ? mode === 'fill'
                ? 50
                : 100
              : body.maskPercent
          ) as number;
          state.questions = blanks(
            meta.subtitles.filter(
              (l) =>
                body.utteranceId === undefined ||
                body.utteranceId === l.utteranceId,
            ),
            state.maskPercent,
          );
        }
      } else {
        const words = await m.query<Word[]>(
          'SELECT CAST(w.id AS CHAR) id,w.word,w.meaning,w.example FROM learning_session_words l JOIN learning_sessions s ON s.id=l.session_id JOIN vocabulary_words w ON w.id=l.word_id AND w.set_id=s.set_id WHERE s.id=? ORDER BY l.role="review" DESC,l.id',
          [session],
        );
        state.questions = quiz(words, mode);
        await m.query(
          'INSERT INTO generated_contents(session_id,type,title,body) VALUES(?,"exercise","Vocabulary practice",JSON_OBJECT("version",1))',
          [session],
        );
        content = (
          await m.query<{ id: string }[]>(
            'SELECT CAST(LAST_INSERT_ID() AS CHAR) id',
          )
        )[0].id;
      }
      if (body.activityType !== undefined || body.activityId !== undefined) {
        if (
          body.activityType !== activity ||
          body.activityId !== 'act-' + session + '-' + activity ||
          !s.settings.activities.some((a) => a.type === activity)
        )
          throw new BadRequestException('INVALID_ACTIVITY');
      }
      return this.insert(m, user, session, content, state);
    });
  }
  async get(user: string, key: string, results = false) {
    const row = await this.load(this.db.manager, user, key);
    if (results && !row.state.result)
      throw new ConflictException('NOT_SUBMITTED');
    return view(row);
  }
  update(user: string, key: string, raw: unknown, submit = false) {
    const body = fields(
      raw,
      submit
        ? ['answers', 'revision', 'submissionId']
        : ['answers', 'revision'],
    );
    return this.db.transaction(async (m) => {
      const row = await this.load(m, user, key, true),
        state = row.state;
      const input = fields(
        body.answers,
        state.questions.map((q) => q.id),
      );
      const answers: Answers = {};
      for (const q of state.questions) {
        const a = input[q.id];
        if (a === undefined) continue;
        if (
          typeof a !== 'string' ||
          a.length > 2000 ||
          (a && q.options && !q.options.includes(a))
        )
          throw new BadRequestException('INVALID_ANSWER');
        if (a.trim()) answers[q.id] = a;
      }
      if (
        submit &&
        (typeof body.submissionId !== 'string' ||
          !/^[a-zA-Z0-9_-]{1,80}$/.test(body.submissionId))
      )
        throw new BadRequestException('INVALID_SUBMISSION');
      if (state.result) {
        if (
          submit &&
          body.submissionId === state.submissionId &&
          state.questions.every((q) => state.answers[q.id] === answers[q.id])
        )
          return view(row);
        throw new ConflictException('ALREADY_SUBMITTED');
      }
      if (body.revision !== state.revision)
        throw new ConflictException('STALE_REVISION');
      if (submit && !Object.keys(answers).length)
        throw new BadRequestException('EMPTY_SUBMISSION');
      state.revision++;
      state.answers = answers;
      if (submit) {
        state.submissionId = body.submissionId as string;
        state.result = grade(state.questions, answers);
        row.status = 'submitted';
      }
      await m.query(
        'UPDATE practice_attempts SET answers=?,status=?,score=?,submitted_at=IF(?=1,UTC_TIMESTAMP(),NULL) WHERE id=?',
        [
          JSON.stringify(state),
          row.status,
          state.result?.accuracy ?? null,
          Number(submit),
          row.id,
        ],
      );
      return view(row);
    });
  }
  retry(user: string, key: string) {
    return this.db.transaction(async (m) => {
      const r = await this.load(m, user, key, true),
        s = r.state;
      const questions = s.questions.filter((q) =>
        s.result?.items.some((i) => i.id === q.id && i.status !== 'correct'),
      );
      if (!questions.length) throw new ConflictException('NO_MISTAKES');
      return this.insert(m, user, r.sessionId, r.contentId, {
        ...s,
        parentId: r.id,
        questions,
        answers: {},
        revision: 0,
        result: undefined,
        submissionId: undefined,
      });
    });
  }
  history(user: string) {
    return this.db.query<unknown[]>(
      'SELECT CAST(a.id AS CHAR) id,CAST(s.id AS CHAR) sessionId,CAST(v.id AS CHAR) setId,a.status,a.answers->>"$.mode" mode,CAST(a.score AS DOUBLE) accuracy,CAST(a.answers->>"$.result.total" AS UNSIGNED) total,CAST(a.answers->>"$.result.correct" AS UNSIGNED) correct,DATE_FORMAT(a.submitted_at+INTERVAL 7 HOUR,"%Y-%m-%d") studyDate' +
        ownerSql +
        ' ORDER BY a.id DESC LIMIT 100',
      [user, user],
    );
  }
}
@Controller('api/personalized/attempts')
@UseGuards(SessionGuard)
export class PracticeController {
  constructor(private service: PracticeService) {}
  @Post() create(@Req() r: AuthRequest, @Body() body: unknown) {
    return this.service.create(r.userId, body);
  }
  @Get() history(@Req() r: AuthRequest) {
    return this.service.history(r.userId);
  }
  @Get(':id') get(@Req() r: AuthRequest, @Param('id') key: string) {
    return this.service.get(r.userId, key);
  }
  @Get(':id/results') results(@Req() r: AuthRequest, @Param('id') key: string) {
    return this.service.get(r.userId, key, true);
  }
  @Patch(':id/progress') save(
    @Req() r: AuthRequest,
    @Param('id') key: string,
    @Body() body: unknown,
  ) {
    return this.service.update(r.userId, key, body);
  }
  @Post(':id/submit') @HttpCode(200) submit(
    @Req() r: AuthRequest,
    @Param('id') key: string,
    @Body() body: unknown,
  ) {
    return this.service.update(r.userId, key, body, true);
  }
  @Post(':id/retry') retry(
    @Req() r: AuthRequest,
    @Param('id') key: string,
    @Body() body: unknown,
  ) {
    fields(body ?? {}, []);
    return this.service.retry(r.userId, key);
  }
}
