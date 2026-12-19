import type { ToeicPart } from '../../retrieval/toeic-references';
import type {
  Difficulty,
  Level,
  SessionWordRole,
} from '../sessions/session.types';

export const contentActivities = ['reading', 'listening'] as const;
export type ContentActivity = (typeof contentActivities)[number];
export const readingGenres = [
  'email',
  'notice',
  'advertisement',
  'message',
  'article',
  'descriptive',
] as const;

export type RagReference = {
  reference_id: string;
  title: string;
  source_type: 'toeic_pattern';
  topic: string;
  part: ToeicPart;
  excerpt: string;
  source_url: string;
  is_demo_illustration: true;
};

export type GenerationInput = {
  activityType: ContentActivity;
  count: number;
  topic: string;
  currentLevel: Level;
  difficulty: Difficulty;
  targetToeic?: number;
  minCoveragePercent?: number;
  targetParts: ToeicPart[];
  context?: {
    dailyMinutes?: number;
    examTrack?: string;
    proficiency?: string;
    topics: string[];
    activities: string[];
  };
  words: {
    priorities?: string[];
    id: string;
    term: string;
    meaning: string | null;
    role: SessionWordRole;
  }[];
  sources: { reference: RagReference; keywords: string[] }[];
};

export type TranscriptText = {
  speaker: string;
  text: string;
  translation: string;
};

export type GeneratedBody = {
  topic: string;
  difficulty: Difficulty;
  genre?: (typeof readingGenres)[number];
  passage?: string;
  translation?: string;
  transcriptLines?: TranscriptText[];
  targetParts: ToeicPart[];
  references: RagReference[];
  coverageWords: string[];
  isMockContent: boolean;
};

export type ValidatedContent = {
  type: 'reading' | 'dialogue';
  part: ToeicPart | null;
  title: string;
  body: GeneratedBody;
  validation: {
    generation?: {
      version: string;
      provider: string;
      retrieval: string;
      coveredReviewWordIds: string[];
      usage?: { inputTokens: number; outputTokens: number };
    };
    targetWordCount: number;
    coveredTargetWordIds: string[];
    coveragePercent: number | null;
    minCoveragePercent: number | null;
    sourceUses: { referenceId: string; evidence: string }[];
  };
};

// Draft for Practice only. The generation endpoints still return questions: [].
export type ReadingQuestionDraft = {
  prompt: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  passageEvidence: string;
};
