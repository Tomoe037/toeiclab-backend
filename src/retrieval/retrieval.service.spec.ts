import { toeicReferences } from './toeic-references';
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

it('finds a normalized collocation once', () => {
  const service = new RetrievalService();
  const result = service.search({
    keywords: ['Issue an INVOICE', 'issue-an-invoice'],
    parts: [7],
  });
  expect(result).toHaveLength(1);
  expect(result[0].exactKeywords).toContain('issue an invoice');
  expect(service.search({ keywords: ['xyzmissing'] })).toEqual([]);
});

it('resolves curated evidence for Parts 1 through 7', () => {
  const service = new RetrievalService();
  expect(new Set(toeicReferences.map((r) => r.part))).toEqual(
    new Set([1, 2, 3, 4, 5, 6, 7]),
  );
  for (const ref of toeicReferences) {
    expect(
      service
        .search({ keywords: Object.keys(ref.keywords), parts: [ref.part] })
        .map((m) => m.reference.id),
    ).toContain(ref.id);
  }
});
