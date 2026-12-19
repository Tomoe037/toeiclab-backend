import { normalize } from '../practice/engine';
export const grammar = [
  'nouns',
  'pronouns',
  'adjectives',
  'adverbs',
  'verbs',
  'tenses',
  'subject-verb-agreement',
  'passive-voice',
  'infinitives',
  'gerunds',
  'participles',
  'prepositions',
  'conjunctions',
  'relative-clauses',
  'conditionals',
  'comparisons',
  'word-forms',
];
/** Extra grammar topics delivered only as managed content (DB). Core `grammar` keeps static lessons and drills. */
export const grammarExtra = [
  'articles',
  'quantifiers',
  'modal-verbs',
  'reported-speech',
  'causative-verbs',
  'subjunctive',
  'conjunctive-adverbs',
  'noun-clauses',
  'parallel-structure',
  'phrasal-verbs',
];
export const allGrammar: string[] = [...grammar, ...grammarExtra];
export const formats = [
  'email',
  'notice',
  'advertisement',
  'message',
  'form',
  'schedule',
  'article',
  'business-document',
];
export type Question = {
  id: string;
  prompt: string;
  options: string[];
  key: string;
  explanation: string;
  topic: string;
  kind: string;
  difficulty?: 'easy' | 'medium' | 'hard';
};
export type Group = {
  id: string;
  part: number;
  transcript?: string;
  /** Text stimulus for listening parts when no audio exists (audio='script-only'). */
  script?: string;
  audio?: string;
  image?: string;
  passages?: { format: string; text: string }[];
  questions: Question[];
};
export type Exam = {
  full?: boolean;
  collection: string;
  id: string;
  version: number;
  title: string;
  status: 'draft' | 'published' | 'retired';
  source: 'manual' | 'reviewed' | 'ai' | 'licensed' | 'fixture';
  difficulty: string;
  groups: Group[];
  provenance?: string;
  timing?: { listening: number; reading: number };
};
const q = (
  id: string,
  prompt: string,
  choices: string,
  key: string,
  explanation: string,
  topic = 'office',
  kind = 'detail',
): Question => ({
  id,
  prompt,
  options: choices.split('|'),
  key,
  explanation,
  topic,
  kind,
});
export const sample: Exam = {
  collection: 'toeiclab-lab',
  id: 'demo',
  title: 'Office day · technical fixture',
  status: 'published',
  source: 'fixture',
  difficulty: 'basic',
  version: 1,
  timing: { listening: 180, reading: 300 },
  groups: [
    {
      id: 'photo',
      part: 1,
      image: 'placeholder',
      audio: 'silent',
      transcript:
        'A. A desk is empty. B. A chair is broken. C. A door is opening. D. A man is sitting.',
      questions: [
        q(
          'p1',
          'Choose the description.',
          'A|B|C|D',
          'A',
          'Fixture depicts an empty desk.',
          'office',
          'photo',
        ),
      ],
    },
    {
      id: 'response',
      part: 2,
      audio: 'silent',
      transcript: 'When does the shop close? A. A shop. B. At six. C. On foot.',
      questions: [
        q(
          'p2',
          'Choose the best response.',
          'A|B|C',
          'B',
          'At six gives a time.',
          'shopping',
          'response',
        ),
      ],
    },
    {
      id: 'conversation',
      part: 3,
      audio: 'silent',
      transcript: 'Sam: Can we meet at noon? Kim: Yes, in the lobby.',
      questions: [
        q(
          'p3a',
          'Where will they meet?',
          'Kitchen|Lobby|Garage|Park',
          'B',
          'Kim selects the lobby.',
        ),
        q(
          'p3b',
          'When?',
          'Noon|Midnight|Dawn|Evening',
          'A',
          'Sam suggests noon.',
        ),
      ],
    },
    {
      id: 'talk',
      part: 4,
      audio: 'silent',
      transcript: 'The train for York leaves platform five in ten minutes.',
      questions: [
        q(
          'p4a',
          'Where is the train going?',
          'Leeds|Bath|York|Hull',
          'C',
          'York is the destination.',
          'travel',
        ),
        q(
          'p4b',
          'Which platform?',
          '1|3|4|5',
          'D',
          'The announcement says five.',
          'travel',
        ),
      ],
    },
    {
      id: 'sentence',
      part: 5,
      questions: [
        q(
          'p5a',
          'Each order ___ a label.',
          'need|needs|needing|have',
          'B',
          'Each takes a singular verb.',
          'subject-verb-agreement',
          'grammar',
        ),
        q(
          'p5b',
          'Please reply ___.',
          'prompt|promptness|promptly|prompts',
          'C',
          'The adverb modifies reply.',
          'adverbs',
          'grammar',
        ),
        q(
          'p5c',
          'Please pay the ___ before its due date.',
          'invoice|pencil|airport|chair',
          'A',
          'An invoice requests payment.',
          'purchasing',
          'vocabulary',
        ),
      ],
    },
    {
      id: 'memo',
      part: 6,
      passages: [
        {
          format: 'notice',
          text: 'The store will close [1] Monday. Please order early [2] deliveries will pause.',
        },
      ],
      questions: [
        q(
          'p6a',
          '[1]',
          'in|at|on|under',
          'C',
          'Use on with days.',
          'prepositions',
          'grammar',
        ),
        q(
          'p6b',
          '[2]',
          'because|despite|during|unless',
          'A',
          'Because introduces the reason.',
          'conjunctions',
          'grammar',
        ),
      ],
    },
    {
      id: 'single',
      part: 7,
      passages: [
        { format: 'email', text: 'Please send the budget to Ana by Friday.' },
      ],
      questions: [
        q(
          'p7a',
          'Who needs the budget?',
          'Ben|Ana|May|Tim',
          'B',
          'Ana is the recipient.',
        ),
      ],
    },
    {
      id: 'double',
      part: 7,
      passages: [
        { format: 'message', text: 'We will take the first bus after noon.' },
        { format: 'schedule', text: 'Departures 11:00, 13:00, 15:00.' },
      ],
      questions: [
        q(
          'p7b',
          'Which bus will they take?',
          '11:00|12:00|13:00|15:00',
          'C',
          '13:00 is first after noon.',
          'travel',
          'inference',
        ),
        q(
          'p7c',
          'How many departures are listed?',
          'One|Two|Three|Four',
          'C',
          'The schedule lists three.',
          'travel',
        ),
      ],
    },
  ],
};
export function validateBank(e: Exam) {
  const ids = new Set<string>();
  const check = (ok: unknown) => {
    if (!ok) throw Error('Invalid exam bank');
  };
  check(
    ['draft', 'published', 'retired'].includes(e.status) &&
      ['manual', 'reviewed', 'ai', 'licensed', 'fixture'].includes(e.source) &&
      Number.isSafeInteger(e.version) &&
      e.version > 0 &&
      e.groups.length &&
      e.title.trim() &&
      e.collection.trim(),
  );
  const unique = (id: string) => {
    check(
      /^[a-zA-Z0-9-]+$/.test(id) &&
        !ids.has(id) &&
        !Object.hasOwn(Object.prototype, id),
    );
    ids.add(id);
  };
  unique(e.id);
  if (e.timing)
    for (const n of [e.timing.listening, e.timing.reading])
      check(Number.isInteger(n) && n > 0 && n <= 86400);
  for (const g of e.groups) {
    unique(g.id);
    const p = g.part;
    check(Number.isInteger(p) && p >= 1 && p <= 7 && g.questions.length);
    if (p <= 4)
      check(
        g.audio === 'script-only'
          ? g.script?.trim() && !g.transcript
          : g.audio && g.transcript?.trim() && (p !== 1 || g.image),
      );
    if (g.audio === 'script-only') check(e.source !== 'fixture');
    if (p === 3 || p === 4 || p === 6) check(g.questions.length >= 2);
    if (p >= 6)
      check(
        g.passages?.length &&
          g.passages.length <= (p === 6 ? 1 : 3) &&
          g.passages.every((t) => formats.includes(t.format) && t.text.trim()),
      );
    for (const item of g.questions) {
      unique(item.id);
      check(
        item.prompt.trim() &&
          item.explanation.trim() &&
          item.topic.trim() &&
          item.kind.trim(),
      );
      if (e.source !== 'fixture')
        check(
          item.difficulty &&
            ['easy', 'medium', 'hard'].includes(item.difficulty) &&
            /[\u00C0-\u1EF9]/.test(item.explanation) &&
            e.provenance?.trim(),
        );
      if (p === 5) check(item.prompt.includes('___'));
      if (p === 6) check(g.passages?.[0].text.includes(item.prompt));
      if (item.kind === 'grammar') check(allGrammar.includes(item.topic));
      check(
        item.options.length === (p === 2 ? 3 : 4) &&
          item.options.every((o) => o.trim()) &&
          new Set(item.options.map(normalize)).size === item.options.length &&
          'ABCD'.slice(0, item.options.length).split('').includes(item.key),
      );
    }
  }
  return e;
}
import { labExams } from './bank-data';
export const bank = [sample, ...labExams].map(validateBank);
