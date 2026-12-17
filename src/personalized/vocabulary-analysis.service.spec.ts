import { RetrievalService } from '../retrieval/retrieval.service';
import { VocabularyAnalysisService } from './vocabulary-analysis.service';

describe('VocabularyAnalysisService', () => {
  const analysis = new VocabularyAnalysisService(new RetrievalService());

  it('assigns Parts only from the references used', () => {
    const placements = analysis.assess('reschedule');
    expect(placements).toMatchObject([
      { part: 3, priority: 'primary', relevance_score: 94 },
      { part: 7, priority: 'secondary', relevance_score: 82 },
    ]);
    expect(placements[0].reason).toContain('[toeic-p3-appointment-changes-v1]');
    expect(placements[1].reason).toContain('[toeic-p7-schedule-updates-v1]');
    expect(analysis.assess('please reschedule the meeting')).toEqual([]);
  });

  it('offers an enrichment only when the selected reference has a glossary entry', () => {
    const suggestion = analysis.suggest('2', 'receipt');
    expect(suggestion).toMatchObject({
      status: 'completed',
      supported: true,
    });
    expect(suggestion.message).toContain('[toeic-p7-purchase-documents-v1]');
    expect(analysis.suggest('3', 'unknown vocabulary sample')).toMatchObject({
      status: 'unsupported',
      supported: false,
    });
  });
});
