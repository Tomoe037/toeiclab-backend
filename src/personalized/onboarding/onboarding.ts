import { BadRequestException, ConflictException } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import {
  parsePatch,
  type LearningPreferences,
  type OnboardingRecord,
} from './onboarding.dto';

export function initialOnboarding(): OnboardingRecord {
  return {
    status: 'not_started',
    currentStep: 1,
    completedSteps: [],
    preferences: {},
    updatedAt: null,
    completedAt: null,
    persistenceMode: 'server',
  };
}

function validSteps(p: LearningPreferences) {
  if (
    p.examTrack === 'toeic_sw' &&
    ((p.currentScore ?? 0) > 400 || (p.targetScore ?? 0) > 400)
  )
    throw new BadRequestException('Speaking and Writing score exceeds 400');
  if (p.noExamDate && p.examDate)
    throw new BadRequestException('Conflicting exam date');
  if (p.proficiency && p.proficiency !== 'has_score' && p.currentScore != null)
    throw new BadRequestException('Unexpected current score');
  const ready = [
    !!p.examTrack,
    !!p.targetScore &&
      !!p.purposes?.length &&
      (p.noExamDate === true || (p.noExamDate === false && !!p.examDate)),
    !!p.proficiency &&
      (p.proficiency !== 'has_score' || p.currentScore != null),
    !!p.dailyMinutes && !!p.studyFrequency,
    !!p.preferredActivities?.length,
  ];
  const first = ready.indexOf(false);
  return [1, 2, 3, 4, 5].slice(0, first < 0 ? 5 : first);
}

// The caller supplies the locked account snapshot.
export function applyOnboarding(
  current: OnboardingRecord,
  body: unknown,
  now: Date,
): OnboardingRecord {
  const patch = parsePatch(body);
  const stale =
    patch.expectedUpdatedAt !== undefined &&
    patch.expectedUpdatedAt !== current.updatedAt;
  const conflict = () =>
    new ConflictException('Hồ sơ đã thay đổi. Vui lòng tải lại trước khi lưu.');
  if (stale && !(patch.complete && current.status === 'completed'))
    throw conflict();
  const preferences = {
    ...current.preferences,
    ...structuredClone(patch.preferences),
  };
  const steps = validSteps(preferences);
  const same = isDeepStrictEqual(current.preferences, preferences);
  if (current.status === 'completed') {
    if (patch.complete && !same) throw conflict();
    if (
      patch.currentStep !== undefined &&
      (!patch.complete || patch.currentStep !== 6)
    )
      throw conflict();
    if (same) return current;
  }
  const finished = !!patch.complete || current.status === 'completed';
  if (
    finished &&
    (steps.length !== 5 ||
      (patch.currentStep !== undefined && patch.currentStep !== 6))
  )
    throw new BadRequestException('Incomplete onboarding');
  const currentStep = finished ? 6 : (patch.currentStep ?? current.currentStep);
  if (currentStep > steps.length + 1)
    throw new BadRequestException('Complete earlier steps first');
  if (
    !finished &&
    same &&
    currentStep === current.currentStep &&
    current.status === 'in_progress'
  )
    return current;
  const updatedAt = new Date(
    Math.max(
      now.getTime(),
      current.updatedAt ? Date.parse(current.updatedAt) + 1 : 0,
    ),
  ).toISOString();
  return {
    preferences,
    currentStep,
    status: finished ? 'completed' : 'in_progress',
    completedSteps: finished ? [...steps, 6] : steps,
    updatedAt,
    completedAt: finished ? (current.completedAt ?? updatedAt) : null,
    persistenceMode: 'server',
  };
}

export function onboardingSummary(record: OnboardingRecord) {
  const completed = record.status === 'completed';
  const { examTrack, targetScore, dailyMinutes } = record.preferences;
  return {
    onboardingComplete: completed,
    onboardingSkipped: !completed && !!record.skippedAt,
    learningGoal: completed ? { examTrack, targetScore, dailyMinutes } : null,
    availability: { onboarding: true, goal: completed },
  };
}
