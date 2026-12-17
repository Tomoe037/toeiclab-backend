import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import {
  activityStatuses,
  activityTypes,
  difficulties,
  levels,
  sessionModes,
  sessionStatuses,
  toeicParts,
} from './session.types';
import type { ToeicPart } from '../../retrieval/toeic-references';
import type {
  ActivityStatus,
  ActivityType,
  Difficulty,
  LearningPlanProposal,
  Level,
  PartAllocation,
  SessionMode,
  SessionStatus,
} from './session.types';

function IfSent(): PropertyDecorator {
  return ValidateIf((_, value: unknown) => value !== undefined);
}

function IntegerRange(min: number, max: number): PropertyDecorator {
  return applyDecorators(IsInt(), Min(min), Max(max));
}

function NonBlankTitle(): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value,
    ),
    IsString(),
    Matches(/\S/, { message: 'title must not be blank' }),
    MaxLength(200),
  );
}

@ValidatorConstraint({ name: 'partCounts' })
class PartCountsConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.entries(value).every(
        ([part, count]: [string, unknown]) =>
          /^[1-7]$/.test(part) &&
          typeof count === 'number' &&
          Number.isInteger(count) &&
          count >= 0 &&
          count <= 30,
      )
    );
  }

  defaultMessage(): string {
    return 'customPartCounts must map Parts 1–7 to integer counts from 0 to 30.';
  }
}

export class LearningPlanConfigDto {
  @IsIn(levels)
  declare currentLevel: Level;

  @IntegerRange(1, 990)
  declare targetToeic: number;

  @IntegerRange(1, 180)
  declare dailyMinutes: number;

  @IsIn(difficulties)
  declare difficulty: Difficulty;

  @IntegerRange(1, 40)
  declare totalQuestions: number;

  @IntegerRange(0, 5)
  declare passageCount: number;

  @IntegerRange(0, 5)
  declare dialogCount: number;

  @IntegerRange(0, 100)
  declare targetWordCoveragePercent: number;

  @IntegerRange(1, 30)
  declare maxNewWords: number;

  @IsBoolean()
  declare includeReviewFromPreviousSessions: boolean;

  @IsIn(sessionModes)
  declare mode: SessionMode;

  @IfSent()
  @IsObject()
  @Validate(PartCountsConstraint)
  declare customPartCounts?: Partial<Record<ToeicPart, number>>;

  @IfSent()
  @IsArray()
  @ArrayMaxSize(7)
  @IsIn(activityTypes, { each: true })
  declare selectedActivities?: ActivityType[];
}

class PartAllocationDto implements PartAllocation {
  @IsIn(toeicParts)
  declare part: ToeicPart;

  @IntegerRange(0, 210)
  declare questionCount: number;

  @IfSent()
  @IntegerRange(1, 210)
  declare groupCount?: number;

  @IfSent()
  @IntegerRange(1, 210)
  declare groupSize?: number;

  @IntegerRange(0, 100)
  declare vocabularyRelevance: number;

  @IntegerRange(0, 100)
  declare weaknessScore: number;

  @IntegerRange(0, 100)
  declare goalScore: number;

  @IntegerRange(0, 100)
  declare priorityScore: number;

  @IsBoolean()
  declare selected: boolean;

  @IfSent()
  @IsString()
  declare warning?: string;

  @IfSent()
  @IsString()
  declare adjustmentNote?: string;
}

class LearningPlanProposalDto implements LearningPlanProposal {
  @IsString()
  declare setId: string;

  @IsIn(sessionModes)
  declare mode: SessionMode;

  @IsArray()
  @ArrayMaxSize(7)
  @IsIn(toeicParts, { each: true })
  declare recommendedParts: ToeicPart[];

  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => PartAllocationDto)
  declare allocations: PartAllocationDto[];

  @IntegerRange(0, 300)
  declare totalQuestions: number;

  @IsBoolean()
  declare totalQuestionsAdjusted: boolean;

  @IsArray()
  @IsString({ each: true })
  declare adjustmentNotes: string[];

  @IntegerRange(0, 1440)
  declare estimatedMinutes: number;

  @IsArray()
  @ArrayMaxSize(7)
  @IsIn(activityTypes, { each: true })
  declare selectedActivities: ActivityType[];

  @IsArray()
  @IsString({ each: true })
  declare warnings: string[];

  @IsBoolean()
  declare usedHistory: boolean;

  @Equals(true)
  declare isExperimentalHeuristic: true;
}

export class CreateSessionDto {
  @IsString()
  declare setId: string;

  @IfSent()
  @NonBlankTitle()
  declare title?: string;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => LearningPlanConfigDto)
  declare config: LearningPlanConfigDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => LearningPlanProposalDto)
  declare proposal: LearningPlanProposalDto;

  @IfSent()
  @IsArray()
  @IsString({ each: true })
  declare reviewWordIds?: string[];
}

class ActivityUpdateDto {
  @IsIn(activityTypes)
  declare type: ActivityType;

  @IsIn(activityStatuses)
  declare status: ActivityStatus;
}

export class UpdateSessionDto {
  @IfSent()
  @NonBlankTitle()
  declare title?: string;

  @IfSent()
  @IsIn(activityTypes)
  declare currentActivityType?: ActivityType;

  @IfSent()
  @IsIn(sessionStatuses)
  declare status?: SessionStatus;

  @IfSent()
  @IsObject()
  @ValidateNested()
  @Type(() => ActivityUpdateDto)
  declare activityUpdate?: ActivityUpdateDto;
}
