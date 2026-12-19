import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { isUnsignedBigIntId } from '../unsigned-bigint-id';
import { scheduleReview, type Rating, type ReviewState } from './scheduler';

export function reviewId(id: unknown) {
  if (!isUnsignedBigIntId(id)) throw new BadRequestException('Invalid ID');
  return id;
}
type Item = { wordId: string; rating: Rating; expectedRevision: number };
type RequestData =
  | { kind: 'start'; wordIds: string[]; title: string | null; mode: string }
  | { kind: 'grade'; items: Item[] }
  | { kind: 'complete'; sessionId: string; items: Item[] };
type Word = {
  wordId: string;
  word: string;
  revision: number;
  progressId: string | null;
  nextReviewAt: string | null;
  state: ReviewState | null;
};
type Outcome = ReviewState & {
  wordId: string;
  revision: number;
  rating: Rating;
};
const stamp = (iso: string) => iso.slice(0, 23).replace('T', ' ');
async function insert(m: EntityManager, sql: string, args: unknown[]) {
  await m.query(sql, args);
  return (
    await m.query<{ id: string }[]>('SELECT CAST(LAST_INSERT_ID() AS CHAR) id')
  )[0].id;
}

@Injectable()
export class ReviewService {
  constructor(private readonly db: DataSource) {}
  async session(owner: string, id: string, m = this.db.manager) {
    const [session] = await m.query<
      {
        id: string;
        mode: string;
        title: string | null;
        status: string;
        outcomes: Outcome[] | null;
      }[]
    >(
      `SELECT CAST(s.id AS CHAR) id,s.title,s.mode,IF(s.completed_at IS NULL,'in_progress','completed') status,
 e.result->'$.outcomes' outcomes FROM review_sessions s LEFT JOIN review_events e ON e.session_id=s.id AND e.user_id=s.user_id AND JSON_CONTAINS_PATH(e.result,'one','$.outcomes')
 WHERE s.id=? AND s.user_id=?`,
      [id, owner],
    );
    if (!session) throw new NotFoundException();
    const items = await m.query<
      {
        wordId: string;
        revision: number;
        word: string;
        meaning: string | null;
        owned: number;
      }[]
    >(
      `SELECT CAST(w.id AS CHAR) wordId,w.word,w.meaning,i.revision,s.user_id=? owned
 FROM review_session_words i JOIN vocabulary_words w ON w.id=i.word_id JOIN vocabulary_sets s ON s.id=w.set_id
 WHERE i.session_id=? ORDER BY i.position_index`,
      [owner, id],
    );
    if (items.some((i) => !Number(i.owned))) throw new NotFoundException();
    return {
      ...session,
      items: items.map(({ wordId, word, meaning, revision }) => ({
        wordId,
        word,
        meaning,
        revision,
      })),
    };
  }
  submit(owner: string, key: string, input: RequestData) {
    const hash = createHash('sha256')
      .update(JSON.stringify(input))
      .digest('hex');
    return this.db.transaction(async (m) => {
      // Serialize submissions for this account, including retries after a lost response.
      await m.query('SELECT id FROM users WHERE id=? FOR UPDATE', [owner]);
      const [old] = await m.query<{ request_hash: string; result: object }[]>(
        'SELECT request_hash,result FROM review_events WHERE user_id=? AND submission_id=?',
        [owner, key],
      );
      if (old && hash !== old.request_hash)
        throw new ConflictException('Submission ID reused');
      const ids =
        input.kind === 'start'
          ? input.wordIds
          : input.items.map((x) => x.wordId);
      const words = await m.query<Word[]>(
        `SELECT CAST(w.id AS CHAR) wordId,w.word,CAST(COALESCE(p.revision,0) AS DOUBLE) revision,CAST(p.id AS CHAR) progressId,
 DATE_FORMAT(r.due_at,'%Y-%m-%dT%H:%i:%s.000Z') nextReviewAt,
 CAST(IF(r.algorithm_version='fixed-v1',JSON_OBJECT('version',r.algorithm_version,'stage',r.review_day,
 'anchorDay',DATEDIFF(r.anchor_date,'1970-01-01'),'lastReviewedAt',DATE_FORMAT(p.last_reviewed_at,'%Y-%m-%dT%H:%i:%s.000Z'),
 'nextReviewAt',DATE_FORMAT(r.due_at,'%Y-%m-%dT%H:%i:%s.000Z'),'correct',p.correct_count,'incorrect',p.wrong_count),NULL) AS JSON) state
 FROM vocabulary_words w JOIN vocabulary_sets s ON s.id=w.set_id
 LEFT JOIN vocabulary_progress p ON p.word_id=w.id LEFT JOIN review_schedules r ON r.pending_progress=p.id
 WHERE s.user_id=? AND w.id IN (?) ORDER BY w.id FOR UPDATE`,
        [owner, ids],
      );
      if (words.length !== ids.length) throw new NotFoundException();
      if (old) return old.result;
      const now = new Date(Math.floor(Date.now() / 1000) * 1000);
      const at = stamp(now.toISOString());
      let sessionId: string | null = null;
      let result: object;
      const outcomes: Outcome[] = [];
      if (input.kind === 'start') {
        if (
          words.some(
            (w) =>
              !w.nextReviewAt || Date.parse(w.nextReviewAt) > +now || !w.state,
          )
        )
          throw new ConflictException('Word not due');
        sessionId = await insert(
          m,
          'INSERT INTO review_sessions(user_id,title,mode,created_at) VALUES(?,?,?,?)',
          [owner, input.title, input.mode, at],
        );
        await m.query(
          'INSERT INTO review_session_words(session_id,word_id,revision,position_index) VALUES ?',
          [
            words.map((w) => [
              sessionId,
              w.wordId,
              w.revision,
              ids.indexOf(w.wordId),
            ]),
          ],
        );
        result = await this.session(owner, sessionId, m);
      } else {
        if (input.kind === 'complete') {
          sessionId = input.sessionId;
          const session = await this.session(owner, sessionId, m);
          if (
            session.status !== 'in_progress' ||
            session.items.length !== ids.length ||
            session.items.some(
              (i) =>
                !input.items.some(
                  (x) =>
                    x.wordId === i.wordId && x.expectedRevision === i.revision,
                ),
            )
          )
            throw new ConflictException('Invalid session snapshot');
        }
        for (const w of words) {
          const item = input.items.find((x) => x.wordId === w.wordId)!;
          if (
            item.expectedRevision !== w.revision ||
            (!w.state && w.progressId)
          )
            throw new ConflictException('Stale or legacy progress');
          let next: ReviewState;
          try {
            next = scheduleReview(w.state, item.rating, now);
          } catch {
            throw new ConflictException('Not due or invalid schedule');
          }
          const revision = w.revision + 1;
          if (!w.progressId)
            w.progressId = await insert(
              m,
              'INSERT INTO vocabulary_progress(word_id) VALUES(?)',
              [w.wordId],
            );
          await m.query(
            "UPDATE review_schedules SET status='completed',completed_at=? WHERE pending_progress=?",
            [at, w.progressId],
          );
          await m.query(
            'UPDATE vocabulary_progress SET revision=?,correct_count=?,wrong_count=?,last_reviewed_at=? WHERE id=?',
            [revision, next.correct, next.incorrect, at, w.progressId],
          );
          await m.query(
            'INSERT INTO review_schedules(progress_id,review_day,due_at,anchor_date,algorithm_version) VALUES(?,?,?,?,?)',
            [
              w.progressId,
              next.stage,
              stamp(next.nextReviewAt),
              new Date(next.anchorDay * 86400000).toISOString().slice(0, 10),
              next.version,
            ],
          );
          outcomes.push({
            ...next,
            revision,
            wordId: w.wordId,
            rating: item.rating,
          });
        }
        if (sessionId)
          await m.query(
            'UPDATE review_sessions SET completed_at=? WHERE id=?',
            [at, sessionId],
          );
        result = sessionId
          ? { id: sessionId, status: 'completed', outcomes }
          : outcomes[0];
      }
      const event = await insert(
        m,
        'INSERT INTO review_events(user_id,submission_id,request_hash,result,session_id,created_at) VALUES(?,?,?,?,?,?)',
        [owner, key, hash, JSON.stringify(result), sessionId, at],
      );
      if (outcomes.length)
        await m.query(
          'INSERT INTO review_event_words(event_id,progress_id,revision,rating,outcome) VALUES ?',
          [
            outcomes.map((o, i) => [
              event,
              words[i].progressId,
              o.revision,
              o.rating,
              JSON.stringify(o),
            ]),
          ],
        );
      return result;
    });
  }
}
