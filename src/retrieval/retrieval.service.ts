import { Injectable } from '@nestjs/common';
import { toeicReferences } from './toeic-references';
import type { ToeicPart, ToeicReference } from './toeic-references';

type RetrievalQuery = {
  keywords: readonly string[];
  parts?: readonly ToeicPart[];
  topic?: string;
};

export type RetrievalMatch = {
  reference: ToeicReference;
  matchedKeywords: string[];
  exactKeywords: string[];
  score: number;
};

export function normalizeReferenceTerm(value: string): string {
  return value
    .normalize('NFD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

@Injectable()
export class RetrievalService {
  search(query: RetrievalQuery): RetrievalMatch[] {
    const keywords = new Set(
      query.keywords.map(normalizeReferenceTerm).filter(Boolean),
    );
    const topic = normalizeReferenceTerm(query.topic ?? '');
    const results: RetrievalMatch[] = [];

    for (const reference of toeicReferences) {
      if (query.parts && !query.parts.includes(reference.part)) {
        continue;
      }
      if (
        topic &&
        ![reference.topic, ...reference.topicAliases]
          .map(normalizeReferenceTerm)
          .includes(topic)
      ) {
        continue;
      }

      const matchedKeywords: string[] = [];
      const exactKeywords: string[] = [];
      let score = 0;
      for (const [keyword, relevance] of Object.entries(reference.keywords)) {
        const term = normalizeReferenceTerm(keyword);
        if (keywords.has(term)) {
          exactKeywords.push(keyword);
          matchedKeywords.push(keyword);
          score = Math.max(score, relevance);
        } else if (
          [...keywords].some((queryTerm) =>
            ` ${queryTerm} `.includes(` ${term} `),
          )
        ) {
          matchedKeywords.push(keyword);
          score = Math.max(score, Math.round(relevance * 0.65));
        }
      }

      if (matchedKeywords.length) {
        results.push({
          reference,
          matchedKeywords,
          exactKeywords,
          score: Math.min(100, score + 2 * (matchedKeywords.length - 1)),
        });
      }
    }

    return results.sort(
      (first, second) =>
        second.score - first.score ||
        first.reference.id.localeCompare(second.reference.id),
    );
  }
}
