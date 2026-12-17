import { RetrievalService } from './retrieval.service';

describe('RetrievalService', () => {
  const retrieval = new RetrievalService();

  it('ranks keyword evidence and can restrict both Part and topic', () => {
    expect(
      retrieval
        .search({ keywords: [' RESCHEDULE '] })
        .map((hit) => hit.reference.part),
    ).toEqual([3, 7]);
    expect(
      retrieval
        .search({ keywords: ['reschedule'], parts: [7], topic: 'Lịch hẹn' })
        .map((hit) => hit.reference.id),
    ).toEqual(['toeic-p7-schedule-updates-v1']);
    expect(
      retrieval.search({
        keywords: ['reschedule'],
        parts: [7],
        topic: 'Tài chính',
      }),
    ).toEqual([]);
  });

  it('distinguishes a contextual phrase match from direct vocabulary evidence', () => {
    const [context] = retrieval.search({
      keywords: ['please reschedule the meeting'],
    });
    expect(context.matchedKeywords).toEqual(['reschedule']);
    expect(context.exactKeywords).toEqual([]);
    expect(retrieval.search({ keywords: ['invoicedocument'] })).toEqual([]);
  });
});
