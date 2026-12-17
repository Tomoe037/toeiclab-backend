import { Injectable } from '@nestjs/common';
import {
  normalizeReferenceTerm,
  RetrievalService,
} from '../retrieval/retrieval.service';
import type { ToeicPart } from '../retrieval/toeic-references';
import type {
  VocabularyPartMapping,
  VocabularySet,
  VocabularyWord,
} from './vocabulary.entities';

export type PartAssessment = Pick<
  VocabularyPartMapping,
  'part' | 'relevance_score' | 'priority' | 'question_types' | 'reason'
>;

type PartAnalysisBucket = {
  part: ToeicPart;
  wordCount: number;
  averageScore: number;
  questionTypes: string[];
  sampleTerms: string[];
};

type SetAnalysisResult = {
  setId: string;
  status: 'analyzed' | 'stale' | 'failed';
  mainTopic: string;
  recommendedParts: ToeicPart[];
  partBuckets: PartAnalysisBucket[];
  knowledgeFocus: string[];
  summary: string;
  isStale: boolean;
  isDemoProposal: boolean;
  analyzedAt: string;
};

type WordEnrichSuggestion = {
  wordId: string;
  status: 'completed' | 'unsupported';
  supported: boolean;
  message?: string;
  phonetic?: string;
  meaning?: string;
  partOfSpeech?: string;
  example?: string;
  exampleTranslation?: string;
  topic?: string;
};

type BucketEvidence = {
  terms: string[];
  totalScore: number;
  primaryHits: number;
  questionTypes: Set<string>;
  examples: Map<VocabularyPartMapping['priority'], VocabularyPartMapping>;
};

const MIN_PART_SCORE = 74;
const MAX_SECONDARY_GAP = 18;

@Injectable()
export class VocabularyAnalysisService {
  constructor(private readonly retrieval: RetrievalService) {}

  assess(term: string): PartAssessment[] {
    const evidence = this.retrieval
      .search({ keywords: [term] })
      .filter(
        (match) => match.exactKeywords.length && match.score >= MIN_PART_SCORE,
      );
    const strongest = evidence[0];
    if (!strongest) {
      return [];
    }

    const assessments: PartAssessment[] = [];
    const partsUsed = new Set<ToeicPart>();
    for (const match of evidence) {
      const { reference, score } = match;
      if (
        strongest.score - score > MAX_SECONDARY_GAP ||
        partsUsed.has(reference.part)
      ) {
        continue;
      }

      assessments.push({
        part: reference.part,
        relevance_score: score,
        priority: assessments.length === 0 ? 'primary' : 'secondary',
        question_types: [...reference.questionTypes],
        reason: `“${term}” khớp ngữ cảnh ${reference.topic.toLowerCase()}. ${reference.excerpt} [${reference.id}]`,
      });
      partsUsed.add(reference.part);
    }
    return assessments;
  }

  summarize(set: VocabularySet): SetAnalysisResult | null {
    const buckets = new Map<ToeicPart, BucketEvidence>();
    let analyzedAt = '';
    let hasAnalysis = false;
    let hasCompleted = false;
    let withoutEvidence = 0;
    for (const word of set.words) {
      if (word.analysis_status !== 'pending' || word.part_mappings.length) {
        hasAnalysis = true;
      }
      if (word.analysis_status === 'ready') {
        hasCompleted = true;
        if (!word.part_mappings.some((mapping) => mapping.priority !== 'low')) {
          withoutEvidence++;
        }
      }
      for (const mapping of word.part_mappings) {
        const timestamp = mapping.created_at.toISOString();
        if (timestamp > analyzedAt) {
          analyzedAt = timestamp;
        }
        if (mapping.priority !== 'low') {
          this.addEvidence(buckets, word, mapping);
        }
      }
    }
    if (!hasAnalysis) {
      return null;
    }

    const ranked = [...buckets].map(([part, evidence]) => ({
      part,
      averageScore: Math.round(evidence.totalScore / evidence.terms.length),
      evidence,
    }));
    ranked.sort(
      (a, b) =>
        b.evidence.primaryHits - a.evidence.primaryHits ||
        b.averageScore - a.averageScore ||
        a.part - b.part,
    );

    const partBuckets = ranked.map(({ part, averageScore, evidence }) => ({
      part,
      averageScore,
      wordCount: evidence.terms.length,
      questionTypes: [...evidence.questionTypes].slice(0, 4),
      sampleTerms: evidence.terms.slice(0, 5),
    }));
    const isStale = set.words.some(
      (word) => word.analysis_status === 'pending',
    );
    const status = isStale
      ? 'stale'
      : hasCompleted || partBuckets.length
        ? 'analyzed'
        : 'failed';
    const mainTopic = set.topic?.trim() || 'Từ vựng TOEIC cá nhân';
    const reasons = ranked.flatMap(({ part, evidence }) =>
      (['primary', 'secondary'] as const).flatMap((priority) => {
        const example = evidence.examples.get(priority);
        if (!example) {
          return [];
        }
        const label = priority === 'primary' ? 'chính' : 'bổ trợ';
        return [
          `Part ${part} (${label}, ${example.relevance_score}/100)${example.reason ? `: ${example.reason}` : '.'}`,
        ];
      }),
    );
    if (withoutEvidence) {
      reasons.push(`${withoutEvidence} từ chưa đủ căn cứ để gán Part.`);
    }
    const summary = reasons.length
      ? reasons.join(' ')
      : 'Chưa có đủ căn cứ trong kho tham chiếu để đề xuất Part cho bộ từ.';

    return {
      setId: set.id,
      status,
      mainTopic,
      recommendedParts: partBuckets.slice(0, 3).map((bucket) => bucket.part),
      partBuckets,
      knowledgeFocus: [
        ...new Set(partBuckets.flatMap((bucket) => bucket.questionTypes)),
      ].slice(0, 6),
      summary,
      isStale,
      isDemoProposal: true,
      analyzedAt,
    };
  }

  suggest(wordId: string, term: string): WordEnrichSuggestion {
    const keyword = normalizeReferenceTerm(term);
    for (const { reference, exactKeywords } of this.retrieval.search({
      keywords: [term],
    })) {
      const glossary = reference.glossary;
      if (
        exactKeywords.length &&
        glossary &&
        Object.hasOwn(glossary, keyword)
      ) {
        const { sourceUrl, ...suggestion } = glossary[keyword];
        return {
          wordId,
          status: 'completed',
          supported: true,
          topic: reference.topic,
          message: `Nguồn [${reference.id}]: ${sourceUrl}`,
          ...suggestion,
        };
      }
    }
    return {
      wordId,
      status: 'unsupported',
      supported: false,
      message:
        'Kho tham chiếu chưa đủ căn cứ để đề xuất thông tin bổ sung cho từ này.',
    };
  }

  private addEvidence(
    buckets: Map<ToeicPart, BucketEvidence>,
    word: VocabularyWord,
    mapping: VocabularyPartMapping,
  ) {
    const bucket = buckets.get(mapping.part) ?? {
      terms: [],
      totalScore: 0,
      primaryHits: 0,
      questionTypes: new Set<string>(),
      examples: new Map<
        VocabularyPartMapping['priority'],
        VocabularyPartMapping
      >(),
    };
    bucket.terms.push(word.word);
    bucket.totalScore += mapping.relevance_score;
    if (mapping.priority === 'primary') {
      bucket.primaryHits++;
    }
    for (const questionType of mapping.question_types ?? []) {
      bucket.questionTypes.add(questionType);
    }
    const example = bucket.examples.get(mapping.priority);
    if (!example || mapping.relevance_score > example.relevance_score) {
      bucket.examples.set(mapping.priority, mapping);
    }
    buckets.set(mapping.part, bucket);
  }
}
