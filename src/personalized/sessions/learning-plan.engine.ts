import { Injectable } from '@nestjs/common';
import type { ToeicPart } from '../../retrieval/toeic-references';
import type { VocabularyAnalysisService } from '../vocabulary-analysis.service';
import type { LearningPlanConfigDto } from './session.dto';
import { activityTypes, toeicParts } from './session.types';
import type {
  ActivityType,
  LearningPlanProposal,
  PartAllocation,
  PlannedActivity,
} from './session.types';

type Analysis = ReturnType<VocabularyAnalysisService['summarize']>;

const groupSizes: Partial<Record<ToeicPart, number>> = {
  3: 3,
  4: 3,
  6: 4,
  7: 3,
};
const defaultMinutes: Record<ActivityType, number> = {
  flashcard: 5,
  quiz: 6,
  reading: 7,
  listening: 6,
  shadowing: 5,
  'toeic-practice': 8,
  review: 4,
};

@Injectable()
export class LearningPlanEngine {
  build(
    setId: string,
    wordCount: number,
    analysis: Analysis,
    config: LearningPlanConfigDto,
    reviewCount: number,
  ): { proposal: LearningPlanProposal; activities: PlannedActivity[] } {
    const warnings: string[] = [];
    const adjustmentNotes: string[] = [];
    const buckets = new Map(
      (analysis?.status === 'analyzed' ? analysis.partBuckets : []).map(
        (bucket) => [bucket.part, bucket],
      ),
    );
    const allocations: PartAllocation[] = toeicParts.map((part) => {
      const bucket = buckets.get(part);
      const coverage = Math.min(
        1,
        (bucket?.wordCount ?? 0) / Math.max(1, wordCount),
      );
      const relevance = Math.round(
        (bucket?.averageScore ?? 0) * (0.65 + 0.35 * coverage),
      );
      return {
        part,
        questionCount: 0,
        groupSize: groupSizes[part],
        vocabularyRelevance: relevance,
        weaknessScore: 0,
        goalScore: this.previewGoalScore(part, config.targetToeic),
        priorityScore: relevance,
        selected: false,
      };
    });
    const recommended = new Set(analysis?.recommendedParts ?? []);
    const suitable = allocations
      .filter(
        (entry) =>
          entry.vocabularyRelevance >= 45 &&
          (!recommended.size || recommended.has(entry.part)),
      )
      .sort((a, b) => b.priorityScore - a.priorityScore || a.part - b.part);

    if (!analysis) {
      warnings.push('Bộ từ chưa được phân tích Part TOEIC.');
    } else if (analysis.status === 'stale') {
      warnings.push(
        'Phân tích bộ từ đã cũ. Hãy phân tích lại trước khi phân bổ Part.',
      );
    } else if (analysis.status === 'failed') {
      warnings.push('Phân tích bộ từ thất bại. Hãy thử phân tích lại.');
    } else if (!suitable.length) {
      warnings.push(
        'Bộ từ đã được phân tích nhưng chưa có Part TOEIC phù hợp.',
      );
    }

    const isCustom = config.mode === 'custom';
    const requestedCounts = config.customPartCounts ?? {};
    const eligibleParts = new Set(suitable.map((entry) => entry.part));
    if (isCustom) {
      for (const entry of allocations) {
        if (
          (requestedCounts[entry.part] ?? 0) > 0 &&
          !eligibleParts.has(entry.part)
        ) {
          entry.warning = `Part ${entry.part} không đủ căn cứ phù hợp với bộ từ.`;
          warnings.push(entry.warning);
        }
      }
    }

    const requestedActivities = [
      ...new Set(
        config.selectedActivities?.length
          ? config.selectedActivities
          : activityTypes,
      ),
    ].filter((type) => type !== 'review' || reviewCount > 0);
    const candidates = isCustom
      ? suitable.filter((entry) => (requestedCounts[entry.part] ?? 0) > 0)
      : suitable.slice(0, 3);
    const canPractice =
      requestedActivities.includes('toeic-practice') && candidates.length > 0;
    const otherActivities = requestedActivities
      .filter((type) => type !== 'toeic-practice')
      .slice(0, config.dailyMinutes - (canPractice ? 1 : 0));
    const questionSeconds =
      (config.currentLevel === 'Foundation' ||
      config.currentLevel === 'Elementary'
        ? 60
        : 48) + (config.difficulty === 'hard' ? 12 : 0);
    const requestedTotal = isCustom
      ? Object.values(requestedCounts).reduce((sum, count) => sum + count, 0)
      : config.totalQuestions;
    const questionLimit = canPractice
      ? Math.min(
          requestedTotal,
          Math.floor(
            ((config.dailyMinutes - otherActivities.length) * 60) /
              questionSeconds,
          ),
        )
      : 0;

    this.allocate(candidates, questionLimit, config);
    const selected = candidates.filter((entry) => entry.questionCount > 0);
    for (const entry of candidates) {
      entry.selected = entry.questionCount > 0;
      if (entry.selected && entry.groupSize) {
        entry.groupCount = entry.questionCount / entry.groupSize;
      }
      const preferredGroups =
        entry.part === 3
          ? config.dialogCount
          : entry.part === 7
            ? config.passageCount
            : 0;
      const requested = isCustom ? requestedCounts[entry.part] : undefined;
      if (
        (requested !== undefined && requested !== entry.questionCount) ||
        (preferredGroups > 0 && (entry.groupCount ?? 0) < preferredGroups)
      ) {
        entry.adjustmentNote = `Part ${entry.part}: phân bổ ${entry.questionCount} câu theo nhóm và thời lượng đã chọn.`;
        adjustmentNotes.push(entry.adjustmentNote);
      }
    }
    const totalQuestions = selected.reduce(
      (sum, entry) => sum + entry.questionCount,
      0,
    );
    if (totalQuestions !== requestedTotal) {
      adjustmentNotes.push(
        `Phân bổ ${totalQuestions}/${requestedTotal} câu theo độ phù hợp, nhóm câu và thời lượng đã chọn.`,
      );
    }
    warnings.push(
      'Ưu tiên độ phù hợp từ vựng. Chưa áp dụng trọng số lịch sử theo Part.',
    );

    const recommendedParts = selected.map((entry) => entry.part);
    const chosenActivities = requestedActivities.filter((type) =>
      type === 'toeic-practice'
        ? totalQuestions > 0
        : otherActivities.includes(type),
    );
    if (!chosenActivities.length) {
      chosenActivities.push('flashcard');
      adjustmentNotes.push(
        'Chọn Flashcard vì chưa có hoạt động yêu cầu nào đủ điều kiện.',
      );
    }
    const activities: PlannedActivity[] = chosenActivities.map(
      (type, index) => ({
        type,
        status: index === 0 ? 'in_progress' : 'pending',
        estimatedMinutes:
          type === 'toeic-practice'
            ? Math.ceil((totalQuestions * questionSeconds) / 60)
            : 1,
        targetParts:
          type === 'toeic-practice'
            ? recommendedParts
            : type === 'reading'
              ? recommendedParts.filter((part) => part >= 5)
              : type === 'listening'
                ? recommendedParts.filter((part) => part <= 4)
                : undefined,
      }),
    );
    let spareMinutes =
      config.dailyMinutes -
      activities.reduce((sum, a) => sum + a.estimatedMinutes, 0);
    for (const activity of activities) {
      if (activity.type !== 'toeic-practice') {
        const extra = Math.min(spareMinutes, defaultMinutes[activity.type] - 1);
        activity.estimatedMinutes += extra;
        spareMinutes -= extra;
      }
    }

    return {
      proposal: {
        setId,
        mode: config.mode,
        recommendedParts,
        allocations,
        totalQuestions,
        totalQuestionsAdjusted: totalQuestions !== requestedTotal,
        adjustmentNotes,
        estimatedMinutes: config.dailyMinutes - spareMinutes,
        selectedActivities: chosenActivities,
        warnings,
        usedHistory: false,
        isExperimentalHeuristic: true,
      },
      activities,
    };
  }

  private allocate(
    candidates: PartAllocation[],
    limit: number,
    config: LearningPlanConfigDto,
  ) {
    const unit = (entry: PartAllocation) => entry.groupSize ?? 1;
    const cap = (entry: PartAllocation) =>
      config.mode === 'custom'
        ? (config.customPartCounts?.[entry.part] ?? 0)
        : limit;
    let remaining = limit;
    while (remaining > 0) {
      const fitting = candidates.filter(
        (entry) =>
          unit(entry) <= remaining &&
          entry.questionCount + unit(entry) <= cap(entry),
      );
      const next = fitting.sort((a, b) => {
        const need = (entry: PartAllocation) => {
          const requestedGroups =
            entry.part === 3
              ? config.dialogCount
              : entry.part === 7
                ? config.passageCount
                : 1;
          return entry.questionCount <
            Math.max(1, requestedGroups) * unit(entry)
            ? 1
            : 0;
        };
        return (
          need(b) - need(a) ||
          a.questionCount / a.priorityScore - b.questionCount / b.priorityScore
        );
      })[0];
      if (!next) {
        break;
      }
      next.questionCount += unit(next);
      remaining -= unit(next);
    }
  }

  private previewGoalScore(part: ToeicPart, targetToeic: number): number {
    if (targetToeic >= 800 && (part === 3 || part === 4 || part === 7)) {
      return 90;
    }
    if (targetToeic <= 500 && (part === 1 || part === 2 || part === 5)) {
      return 88;
    }
    return 75;
  }
}
