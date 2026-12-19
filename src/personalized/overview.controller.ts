import { readCalendar, utc } from './progress/learning-progress';
import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Injectable,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { OnboardingRepository } from './onboarding/onboarding.repository';
import { onboardingSummary } from './onboarding/onboarding';
import { SessionGuard } from '../auth/auth.guards';
import type { AuthRequest } from '../auth/auth.service';
import { activityTypes, type ActivityType } from './sessions/session.types';

export function overviewTimezone(query: Record<string, unknown>) {
  const tz = query.tz ?? 'Asia/Ho_Chi_Minh';
  if (
    Object.keys(query).some((k) => k !== 'tz') ||
    typeof tz !== 'string' ||
    !/^[A-Za-z][A-Za-z0-9_+/-]{0,79}$/.test(tz)
  )
    throw new BadRequestException('Invalid overview query');
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    throw new BadRequestException('Invalid timezone');
  }
}

type Summary = { sets: number; words: number; schedules: number; due: number };
type Active = {
  sessionId: string;
  setId: string;
  title: string;
  currentActivityType: ActivityType;
  lastStudiedAt: string;
};

@Injectable()
export class OverviewRepository {
  constructor(
    private readonly db: DataSource,
    private readonly profiles: OnboardingRepository,
  ) {}
  read(userId: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const now = new Date();
      const { calendar } = await readCalendar(manager, userId, now);
      const [counts] = await manager.query<Summary[]>(
        `
        SELECT COUNT(DISTINCT s.id) sets, COUNT(DISTINCT w.id) words,
          COUNT(r.id) schedules,
          COUNT(DISTINCT CASE WHEN r.status='pending' AND r.due_at <= ? THEN w.id END) due
        FROM vocabulary_sets s LEFT JOIN vocabulary_words w ON w.set_id=s.id
        LEFT JOIN vocabulary_progress p ON p.word_id=w.id
        LEFT JOIN review_schedules r ON r.progress_id=p.id
        WHERE s.user_id=?`,
        [utc(now), userId],
      );
      // Only project public fields. Prefer the selected activity if it is still open.
      const [active] = await manager.query<Active[]>(
        `
        SELECT CAST(l.id AS CHAR) sessionId, CAST(l.set_id AS CHAR) setId,
          COALESCE(l.settings->>'$.title',s.title) title, a.kind currentActivityType,
          l.settings->>'$.lastStudiedAt' lastStudiedAt
        FROM learning_sessions l JOIN vocabulary_sets s ON s.id=l.set_id
        JOIN JSON_TABLE(l.settings, '$.activities[*]' COLUMNS (
          seq FOR ORDINALITY, kind VARCHAR(64) PATH '$.type', state VARCHAR(64) PATH '$.status'
        )) a ON TRUE
        WHERE l.user_id=? AND s.user_id=? AND l.status IN ('draft','ready')
          AND l.settings->>'$.status'='in_progress'
          AND a.kind IN (?) AND a.state IN ('pending','in_progress','needs_review')
          AND l.settings->>'$.lastStudiedAt' REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
        ORDER BY lastStudiedAt DESC, l.id DESC, (a.kind=l.settings->>'$.currentActivityType') DESC, a.seq
        LIMIT 1`,
        [userId, userId, [...activityTypes]],
      );
      const profile = onboardingSummary(
        await this.profiles.read(userId, manager),
      );
      return { calendar, counts, active: active ?? null, profile };
    });
  }
}

@Controller('api/personalized')
@UseGuards(SessionGuard)
export class OverviewController {
  constructor(private readonly repository: OverviewRepository) {}
  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  async overview(
    @Req() req: AuthRequest,
    @Query() query: Record<string, unknown>,
  ) {
    const timezone = overviewTimezone(query);
    const { calendar, counts, active, profile } = await this.repository.read(
      req.userId,
    );
    const reviews = Number(counts.schedules) > 0;
    return {
      timezone,
      hasData: Number(counts.sets) > 0,
      setCount: Number(counts.sets),
      totalWords: Number(counts.words),
      continueLearning: active,
      activeSessionId: active?.sessionId ?? null,
      dueNow: reviews ? Number(counts.due) : null,
      learningGoal: profile.learningGoal,
      onboardingComplete: profile.onboardingComplete,
      lastActivity: null,
      streak: calendar.currentStreak,
      studiedToday: calendar.studiedToday,
      weeklyCalendar: calendar.weeklyCalendar,
      daysStudiedThisWeek: calendar.daysStudiedThisWeek,
      weeklyActivities: calendar.weeklyActivities,
      lastQualifiedStudyDate: calendar.lastQualifiedStudyDate,
      longestStreak: calendar.longestStreak,
      dailyMinutes: null,
      weeklyMinutes: null,
      questionsPracticed: null,
      learnedWords: null,
      dailyTasks: null,
      weeklyTasks: null,
      completedTasks: null,
      xp: null,
      roadmapProgress: null,
      availability: {
        library: true,
        sessions: true,
        reviews,
        ...profile.availability,
        lastActivity: false,
        streaks: true,
        duration: false,
        questions: false,
        learnedWords: false,
        tasks: false,
        xp: false,
        roadmap: false,
      },
    };
  }
}
