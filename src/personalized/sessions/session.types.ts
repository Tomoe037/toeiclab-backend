import type { ToeicPart } from '../../retrieval/toeic-references';

export const activityTypes = [
  'flashcard',
  'quiz',
  'reading',
  'listening',
  'shadowing',
  'toeic-practice',
  'review',
] as const;
export const activityStatuses = [
  'pending',
  'in_progress',
  'completed',
  'needs_review',
] as const;
export const sessionStatuses = [
  'not_started',
  'in_progress',
  'completed',
] as const;
export const sessionModes = ['smart', 'custom'] as const;
export const levels = [
  'Foundation',
  'Elementary',
  'Intermediate',
  'Upper Intermediate',
  'Advanced',
] as const;
export const difficulties = ['easy', 'medium', 'hard'] as const;
export const toeicParts = [1, 2, 3, 4, 5, 6, 7] as const;

export type ActivityType = (typeof activityTypes)[number];
export type ActivityStatus = (typeof activityStatuses)[number];
export type SessionStatus = (typeof sessionStatuses)[number];
export type SessionMode = (typeof sessionModes)[number];
export type Level = (typeof levels)[number];
export type Difficulty = (typeof difficulties)[number];

export type PartAllocation = {
  part: ToeicPart;
  questionCount: number;
  groupCount?: number;
  groupSize?: number;
  vocabularyRelevance: number;
  weaknessScore: number;
  goalScore: number;
  priorityScore: number;
  selected: boolean;
  warning?: string;
  adjustmentNote?: string;
};

export type LearningPlanProposal = {
  setId: string;
  mode: SessionMode;
  recommendedParts: ToeicPart[];
  allocations: PartAllocation[];
  totalQuestions: number;
  totalQuestionsAdjusted: boolean;
  adjustmentNotes: string[];
  estimatedMinutes: number;
  selectedActivities: ActivityType[];
  warnings: string[];
  usedHistory: boolean;
  isExperimentalHeuristic: true;
};

export type PlannedActivity = {
  type: ActivityType;
  estimatedMinutes: number;
  targetParts?: ToeicPart[];
  status: ActivityStatus;
};

export type SessionWordRole = 'target' | 'review';
