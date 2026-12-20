import {
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { applyOnboarding, initialOnboarding } from './onboarding';
import type { OnboardingRecord } from './onboarding.dto';

function decode(raw: string | null) {
  if (raw === null) return initialOnboarding();
  try {
    const stored = JSON.parse(raw) as OnboardingRecord;
    const completed = stored.status === 'completed';
    if (
      !stored.updatedAt ||
      (!completed && stored.status !== 'in_progress') ||
      (completed
        ? !stored.completedAt ||
          new Date(stored.completedAt).toISOString() !== stored.completedAt
        : stored.completedAt !== null)
    )
      throw Error();
    // Rebuild only public fields from the validated snapshot.
    const record = applyOnboarding(
      initialOnboarding(),
      {
        preferences: stored.preferences,
        currentStep: stored.currentStep,
        complete: completed,
      },
      new Date(stored.updatedAt),
    );
    return { ...record, completedAt: stored.completedAt };
  } catch {
    throw new InternalServerErrorException('Invalid stored onboarding profile');
  }
}

@Injectable()
export class OnboardingRepository {
  constructor(private readonly db: DataSource) {}
  async read(
    id: string,
    manager: EntityManager = this.db.manager,
    lock = false,
  ) {
    const [row] = await manager.query<
      { kind: string | null; profile: string | null; skipped: string | null }[]
    >(
      `SELECT JSON_TYPE(preferences) kind, CAST(JSON_EXTRACT(preferences,'$.onboardingV1') AS CHAR CHARACTER SET utf8mb4) profile,
 CAST(JSON_UNQUOTE(JSON_EXTRACT(preferences,'$.onboardingSkippedAt')) AS CHAR CHARACTER SET utf8mb4) skipped
 FROM users WHERE id=? AND status='ACTIVE'${lock ? ' FOR UPDATE' : ''}`,
      [id],
    );
    if (!row) throw new UnauthorizedException();
    if (row.kind !== null && row.kind !== 'OBJECT')
      throw new InternalServerErrorException('Invalid account preferences');
    const skipped =
      row.skipped && !Number.isNaN(Date.parse(row.skipped))
        ? row.skipped
        : null;
    return {
      ...decode(row.profile),
      ...(skipped ? { skippedAt: skipped } : {}),
    };
  }
  /** Remember that the learner chose to skip onboarding (kept apart from the onboarding state machine). */
  skip(id: string) {
    return this.db.transaction(async (manager) => {
      const current = await this.read(id, manager, true);
      if (current.status === 'completed' || current.skippedAt) return current;
      const at = new Date().toISOString();
      await manager.query(
        "UPDATE users SET preferences=JSON_SET(COALESCE(preferences,JSON_OBJECT()),'$.onboardingSkippedAt',?) WHERE id=?",
        [at, id],
      );
      return { ...current, skippedAt: at };
    });
  }
  update(
    id: string,
    transition: (record: OnboardingRecord) => OnboardingRecord,
  ) {
    return this.db.transaction(async (manager) => {
      const current = await this.read(id, manager, true);
      const next = transition(current);
      if (next !== current)
        await manager.query(
          "UPDATE users SET preferences=JSON_SET(COALESCE(preferences,JSON_OBJECT()),'$.onboardingV1',CAST(? AS JSON)) WHERE id=?",
          [JSON.stringify(next), id],
        );
      return next;
    });
  }
}
