import { BadRequestException } from '@nestjs/common';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  Matches,
  Max,
  Min,
  ValidateIf,
  validateSync,
} from 'class-validator';
import { activityTypes, type ActivityType } from '../sessions/session.types';

const tracks = ['toeic_lr', 'toeic_sw', 'toeic_4skills'] as const;
const purposes = [
  'graduation',
  'job_search',
  'promotion',
  'study_abroad',
  'self_improvement',
] as const;
const levels = ['beginner', 'unknown', 'has_score'] as const;
const frequency = ['daily', '5_days', '3_days', 'weekend'] as const;
const topics = [
  'Công sở & Cuộc họp',
  'Kinh doanh & Tài chính',
  'Du lịch & Giao thông',
  'Tuyển dụng & Nhân sự',
  'Công nghệ & Sản xuất',
  'Giao tiếp hằng ngày',
] as const;

export class LearningPreferences {
  @IsIn(tracks) declare examTrack?: (typeof tracks)[number];
  @IsInt() @Min(10) @Max(990) declare targetScore?: number;
  @IsBoolean() declare isCustomTarget?: boolean;
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  declare examDate?: string | null;
  @IsBoolean() declare noExamDate?: boolean;
  @IsArray()
  @ArrayUnique()
  @IsIn(purposes, { each: true })
  declare purposes?: (typeof purposes)[number][];
  @IsIn(levels) declare proficiency?: (typeof levels)[number];
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(10)
  @Max(990)
  declare currentScore?: number | null;
  @IsInt() @Min(10) @Max(180) declare dailyMinutes?: number;
  @IsIn(frequency) declare studyFrequency?: (typeof frequency)[number];
  @IsArray()
  @ArrayUnique()
  @IsIn(topics, { each: true })
  declare preferredTopics?: (typeof topics)[number][];
  @IsArray()
  @ArrayUnique()
  @IsIn(activityTypes, { each: true })
  declare preferredActivities?: ActivityType[];
}

export class OnboardingPatch {
  @ValidateIf((_, v) => v !== null)
  @IsDateString({ strict: true })
  declare expectedUpdatedAt?: string | null;
  @IsInt() @Min(1) @Max(6) declare currentStep?: number;
  @IsObject() declare preferences?: LearningPreferences;
  @IsBoolean() declare complete?: boolean;
}

export interface OnboardingRecord {
  status: 'not_started' | 'in_progress' | 'completed';
  currentStep: number;
  completedSteps: number[];
  preferences: LearningPreferences;
  updatedAt: string | null;
  completedAt: string | null;
  persistenceMode: 'server';
  /** Set when the learner skipped onboarding; independent of status. */
  skippedAt?: string | null;
}

function checked<T extends object>(dto: T, input: unknown): T {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.getPrototypeOf(input) !== Object.prototype ||
    Object.keys(input).some((k) => Object.hasOwn(Object.prototype, k))
  )
    throw new BadRequestException('Invalid onboarding payload');
  const value = Object.assign(dto, input);
  const errors = validateSync(value, {
    skipUndefinedProperties: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length)
    throw new BadRequestException(
      errors.map((e) => 'Invalid field: ' + e.property),
    );
  return value;
}

export function parsePatch(input: unknown) {
  const patch = checked(new OnboardingPatch(), input);
  if (patch.preferences !== undefined)
    patch.preferences = checked(new LearningPreferences(), patch.preferences);
  if (
    !patch.complete &&
    !patch.currentStep &&
    !Object.keys(patch.preferences ?? {}).length
  )
    throw new BadRequestException('Empty onboarding patch');
  return patch;
}
