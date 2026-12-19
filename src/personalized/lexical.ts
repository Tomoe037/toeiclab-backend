import type { UpdateVocabularyWordDto } from './vocabulary.dto';
import type {
  VocabularyWord,
  VocabularyLexicalDetails,
} from './vocabulary.entities';
export const labels = {
  collocations: 'Cụm từ thường gặp (Collocation)',
  synonyms: 'Từ đồng nghĩa',
  antonyms: 'Từ trái nghĩa',
  word_family: 'Họ từ (Word family)',
  example_translation: 'Nghĩa câu ví dụ',
  toeic_tip: 'Mẹo TOEIC',
};
export const extraKeys = Object.keys(labels) as (keyof typeof labels)[];
export const lexicalKeys = ['ipa_us', 'ipa_uk', ...extraKeys] as const;
export const fields = [
  'word_type',
  'meaning',
  'example',
  ...lexicalKeys,
] as const;
export const template = [
  'Từ vựng',
  'Loại từ',
  'Phiên âm (Anh-Anh)',
  'Phiên âm (Anh-Mỹ)',
  'Nghĩa tiếng Việt',
  labels.collocations,
  labels.synonyms,
  labels.antonyms,
  labels.word_family,
  'Câu ví dụ',
  labels.example_translation,
  labels.toeic_tip,
];
const canonical = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gu, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();
export function extraKey(label: string) {
  const key = canonical(label);
  return (
    extraKeys.find((k) => canonical(labels[k]) === key || k === key) ||
    (
      {
        collocation: 'collocations',
        collocations: 'collocations',
        synonym: 'synonyms',
        synonyms: 'synonyms',
        antonym: 'antonyms',
        antonyms: 'antonyms',
        'word family': 'word_family',
        'example translation': 'example_translation',
        'toeic tip': 'toeic_tip',
      } as Record<string, (typeof extraKeys)[number]>
    )[key]
  );
}
export function details(
  old: Record<string, unknown> | null,
  dto: UpdateVocabularyWordDto,
  incoming?: VocabularyLexicalDetails,
) {
  const extras = {
    ...(old?.extra_columns as Record<string, string> | undefined),
    ...incoming?.extra_columns,
  };
  const next: Record<string, unknown> = {
    ipa_us: null,
    ipa_uk: null,
    ...old,
    extra_columns: extras,
  };
  for (const k of lexicalKeys) {
    const v = dto[k];
    if (v === undefined) continue;
    next[k] = v;
    if (k === 'ipa_us' || k === 'ipa_uk') continue;
    for (const label of Object.keys(extras))
      if (extraKey(label) === k) {
        if (v === null) delete extras[label];
        else extras[label] = v;
      }
    if (v !== null) extras[labels[k]] = v;
  }
  return next;
}
export function mergeWord(
  w: VocabularyWord,
  dto: UpdateVocabularyWordDto,
  incoming?: VocabularyLexicalDetails,
  fill = false,
) {
  const patch = { ...dto };
  if (fill) {
    for (const k of fields) {
      const before =
        k === 'word_type' || k === 'meaning' || k === 'example'
          ? w[k]
          : w.lexical_details?.[k];
      if (
        before ||
        Object.keys(w.lexical_details?.extra_columns ?? {}).some(
          (label) => extraKey(label) === k,
        )
      )
        delete patch[k];
    }
  }
  for (const k of ['word', 'meaning', 'word_type', 'example', 'ipa'] as const) {
    if (patch[k] !== undefined) Object.assign(w, { [k]: patch[k] });
  }
  if (incoming || lexicalKeys.some((k) => patch[k] !== undefined)) {
    const d = details(w.lexical_details, patch, incoming);
    w.lexical_details = d;
    if (
      (patch.ipa_uk !== undefined || patch.ipa_us !== undefined) &&
      (!fill || !w.ipa)
    )
      w.ipa = (d.ipa_us ?? d.ipa_uk ?? null) as string | null;
  }
  return w;
}
