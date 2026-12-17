import { Workbook } from 'exceljs';
import { parseVocabularyExcel } from './vocabulary-excel';

async function workbookFile(rows: Array<Array<string | undefined>>) {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('Vocabulary');
  sheet.addRows(rows);
  const bytes = await workbook.xlsx.writeBuffer();
  return { originalname: 'mau-tu-vung.xlsx', buffer: Buffer.from(bytes) };
}

describe('parseVocabularyExcel', () => {
  it('uses US IPA first, preserves both variants and reports actual Excel rows', async () => {
    const file = await workbookFile([
      [
        'Từ vựng',
        'Loại từ',
        'Nghĩa tiếng Việt',
        'Câu ví dụ',
        'IPA Anh–Mỹ',
        'IPA Anh–Anh',
        'Ghi chú',
      ],
      [
        ' receipt ',
        'noun',
        'biên lai',
        'Keep the receipt.',
        '/US/',
        '/UK/',
        'TOEIC',
      ],
      [],
      [undefined, 'noun'],
      ['schedule', 'noun', undefined, undefined, undefined, '/UK/'],
    ]);

    const result = await parseVocabularyExcel(file);
    expect(result.rows).toMatchObject([
      {
        row: 2,
        word: {
          word: 'receipt',
          word_type: 'noun',
          meaning: 'biên lai',
          example: 'Keep the receipt.',
          ipa: '/US/',
        },
        lexical_details: {
          ipa_us: '/US/',
          ipa_uk: '/UK/',
          extra_columns: { 'Ghi chú': 'TOEIC' },
        },
      },
      { row: 5, word: { word: 'schedule', ipa: '/UK/' } },
    ]);
    expect(result.issues).toEqual([
      { row: 4, code: 'invalid', reason: 'word should not be empty' },
    ]);
  });

  it('supports the four-column frontend template', async () => {
    const file = await workbookFile([
      ['Từ', 'Nghĩa', 'Ví dụ', 'Chủ đề'],
      ['receipt', 'biên lai', 'Keep the receipt.', 'Tài chính'],
    ]);
    const { rows, issues } = await parseVocabularyExcel(file);

    expect(issues).toEqual([]);
    expect(rows).toMatchObject([
      {
        row: 2,
        word: { word: 'receipt', ipa: null },
        lexical_details: {
          ipa_us: null,
          ipa_uk: null,
          extra_columns: { 'Chủ đề': 'Tài chính' },
        },
      },
    ]);
  });

  it('rejects a workbook missing the vocabulary header', async () => {
    const file = await workbookFile([['Nghĩa'], ['biên lai']]);
    await expect(parseVocabularyExcel(file)).rejects.toThrow(
      'Excel header row 1 must contain "Từ vựng" or "Từ"',
    );
  });
});
