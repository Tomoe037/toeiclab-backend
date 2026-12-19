import type { GeneratedContent } from './content.entity';

export function contentResponse(row: GeneratedContent, setId: string) {
  const reading = row.type === 'reading';
  const body = row.body;
  return {
    id: row.id,
    quality: row.validation ?? null,
    setId,
    sessionId: row.session_id,
    activityType: reading ? ('reading' as const) : ('listening' as const),
    title: row.title,
    genre: reading ? body.genre : undefined,
    listeningKind: reading ? undefined : ('dialogue' as const),
    topic: body.topic,
    difficulty: body.difficulty,
    passage: reading ? body.passage : undefined,
    translation: reading ? body.translation : undefined,
    transcriptLines: reading
      ? undefined
      : body.transcriptLines?.map((line, index) => ({
          id: `${row.id}-line-${index + 1}`,
          order: index + 1,
          speakerId:
            row.id +
            '-speaker-' +
            (1 +
              body.transcriptLines!.findIndex(
                (l) => l.speaker === line.speaker,
              )),
          speaker: line.speaker,
          text: line.text,
          translation: line.translation,
        })),
    hasVerifiedTimestamps: reading ? undefined : false,
    questions: [],
    media: [],
    targetParts: body.targetParts ?? (row.part === null ? [] : [row.part]),
    references: body.references ?? [],
    coverageWords: body.coverageWords ?? [],
    isMockContent: body.isMockContent,
    createdAt: row.created_at.toISOString(),
  };
}

export function completedContentJob(
  sessionId: string,
  contents: GeneratedContent[],
) {
  const first = contents[0];
  const last = contents[contents.length - 1];
  return {
    id: `gen-${sessionId}-${first.id}`,
    sessionId,
    status: 'completed' as const,
    stage: 'completed' as const,
    createdAt: first.created_at.toISOString(),
    updatedAt: last.created_at.toISOString(),
  };
}
