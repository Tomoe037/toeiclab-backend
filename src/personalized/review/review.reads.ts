import { SubscriptionService } from '../../subscription/subscription.service';
import { learningProgress, utc } from '../progress/learning-progress';
import { studyWindow, type StudyPeriod } from '../progress/study-calendar';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { reviewId } from './review.service';
const join =
  ' FROM vocabulary_words w JOIN vocabulary_sets s ON s.id=w.set_id LEFT JOIN vocabulary_progress p ON p.word_id=w.id LEFT JOIN review_schedules r ON r.pending_progress=p.id ';
const due = 'r.due_at<=UTC_TIMESTAMP()';
const overdue =
  'r.due_at<DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR)-INTERVAL 7 HOUR';
type Query = Record<string, string>;
function page(q: Query, extra: string[]) {
  for (const [key, val] of Object.entries(q))
    if (
      !['limit', 'cursor', 'tz', ...extra].includes(key) ||
      typeof val !== 'string' ||
      !val
    )
      throw new BadRequestException();
  if (q.tz && q.tz !== 'Asia/Ho_Chi_Minh') throw new BadRequestException();
  const limit = Number(q.limit ?? 20),
    offset = Number(q.cursor ?? 0);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw new BadRequestException();
  return { limit, offset };
}
@Injectable()
export class ReviewReads {
  constructor(
    private readonly db: DataSource,
    private readonly plans: SubscriptionService,
  ) {}
  private async list(
    sql: string,
    args: unknown[],
    paging: { limit: number; offset: number },
    manager = this.db.manager,
  ) {
    const { limit, offset } = paging;
    const rows = await manager.query<object[]>(sql + ' LIMIT ? OFFSET ?', [
      ...args,
      limit + 1,
      offset,
    ]);
    return {
      items: rows.slice(0, limit),
      nextCursor: rows.length > limit ? String(offset + limit) : null,
    };
  }
  private async owns(owner: string, id: string, word = false) {
    const rows = await this.db.query<object[]>(
      word
        ? 'SELECT w.id FROM vocabulary_words w JOIN vocabulary_sets s ON s.id=w.set_id WHERE s.user_id=? AND w.id=?'
        : 'SELECT id FROM vocabulary_sets WHERE user_id=? AND id=?',
      [owner, reviewId(id)],
    );
    if (!rows.length) throw new NotFoundException();
  }
  async due(owner: string, q: Query) {
    const paging = page(q, ['setId', 'topic', 'part', 'mastery', 'dueStatus']);
    let where = join + 'WHERE s.user_id=? AND ' + due;
    const args = [owner];
    if (q.setId) {
      await this.owns(owner, q.setId);
      where += ' AND s.id=?';
      args.push(q.setId);
    }
    if (q.topic) {
      where += ' AND s.topic=?';
      args.push(q.topic);
    }
    if (q.part) {
      if (!/^[1-7]$/.test(q.part)) throw new BadRequestException();
      where +=
        ' AND EXISTS(SELECT 1 FROM vocabulary_part_mappings v WHERE v.word_id=w.id AND v.part=?)';
      args.push(q.part);
    }
    if (q.mastery) {
      if (!/^(100|[0-9]{1,2})$/.test(q.mastery))
        throw new BadRequestException();
      where += ' AND p.mastery=?';
      args.push(q.mastery);
    }
    if (q.dueStatus) {
      if (!['overdue', 'due_today'].includes(q.dueStatus))
        throw new BadRequestException();
      where +=
        ' AND ' +
        (q.dueStatus === 'overdue' ? '' : 'NOT ') +
        '(' +
        overdue +
        ')';
    }
    const [summary] = await this.db.query<object[]>(
      'SELECT CAST(COUNT(*) AS DOUBLE) dueNow, CAST(COALESCE(SUM(' +
        overdue +
        '),0) AS DOUBLE) overdue' +
        where,
      args,
    );
    return {
      ...(await this.list(
        "SELECT CAST(w.id AS CHAR) wordId,CAST(s.id AS CHAR) setId,w.word,w.meaning,p.revision,r.review_day stage,DATE_FORMAT(r.due_at,'%Y-%m-%dT%H:%i:%s.000Z') nextReviewAt" +
          where +
          ' ORDER BY r.due_at,w.id',
        args,
        paging,
      )),
      summary,
    };
  }
  async history(owner: string, q: Query) {
    const paging = page(
      q,
      q.include === 'metrics' ? ['include', 'range', 'from', 'to'] : ['wordId'],
    );
    const sql =
      'SELECT CAST(e.id AS CHAR) eventId,i.outcome FROM review_events e JOIN review_event_words i ON i.event_id=e.id JOIN vocabulary_progress p ON p.id=i.progress_id JOIN vocabulary_words w ON w.id=p.word_id JOIN vocabulary_sets s ON s.id=w.set_id WHERE e.user_id=? AND s.user_id=?';
    const order = ' ORDER BY e.created_at DESC,e.id DESC,w.id';
    if (q.include === 'metrics') {
      const now = new Date();
      let period: StudyPeriod;
      const range = q.range ?? 'all';
      if (range === 'custom' && q.from && q.to)
        period = { from: q.from, to: q.to };
      else if (
        !q.from &&
        !q.to &&
        (range === 'all' ||
          range === 'today' ||
          range === '7d' ||
          range === '30d')
      )
        period = range;
      else throw new BadRequestException('Invalid range');
      let window: ReturnType<typeof studyWindow>;
      try {
        window = studyWindow(period, now);
      } catch {
        throw new BadRequestException('Invalid dates');
      }
      const { start, end } = window;
      await this.plans.history(
        owner,
        start ? (+studyWindow('today', now).end - +start) / 86400000 : Infinity,
      );
      return this.db.transaction('REPEATABLE READ', async (manager) => {
        const history = await this.list(
          sql +
            ' AND e.created_at<=? AND e.created_at<?' +
            (start ? ' AND e.created_at>=?' : '') +
            order,
          [owner, owner, utc(now), utc(end), ...(start ? [utc(start)] : [])],
          paging,
          manager,
        );
        return {
          ...history,
          metrics: await learningProgress(manager, owner, now, period),
        };
      });
    }
    if (q.wordId) await this.owns(owner, q.wordId, true);
    return this.list(
      sql + (q.wordId ? ' AND w.id=?' : '') + order,
      q.wordId ? [owner, owner, q.wordId] : [owner, owner],
      paging,
    );
  }
  async set(owner: string, id: string, q: Query) {
    const paging = page(q, []);
    await this.owns(owner, id);
    const filter = join + ' WHERE s.user_id=? AND s.id=?';
    const args = [owner, id];
    const [summary] = await this.db.query<object[]>(
      'SELECT CAST(COUNT(*) AS DOUBLE) totalWords,CAST(COUNT(p.id) AS DOUBLE) reviewedWords,CAST(COALESCE(SUM(' +
        due +
        '),0) AS DOUBLE) dueNow' +
        filter,
      args,
    );
    return {
      ...(await this.list(
        "SELECT CAST(w.id AS CHAR) wordId,CAST(COALESCE(p.revision,0) AS DOUBLE) revision,p.correct_count correct,p.wrong_count incorrect,r.review_day stage,DATE_FORMAT(r.due_at,'%Y-%m-%dT%H:%i:%s.000Z') nextReviewAt" +
          filter +
          ' ORDER BY w.id',
        args,
        paging,
      )),
      summary,
    };
  }
}
