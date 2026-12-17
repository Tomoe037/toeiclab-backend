import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ValueType, Workbook, Worksheet } from 'exceljs';
import { finished } from 'node:stream/promises';
import { text } from 'node:stream/consumers';
import { fromBufferPromise } from 'yauzl';
import { CreateVocabularyWordDto } from './vocabulary.dto';
import type { VocabularyLexicalDetails } from './vocabulary.entities';

export const VOCABULARY_EXCEL_MAX_BYTES = 3_000_000;
const MAX_DATA_ROWS = 500;
const MAX_ARCHIVE_ENTRIES = 512;
const MAX_EXPANDED_BYTES = 16_000_000;
const XLSX_WORKBOOK_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml';

export type VocabularyExcelFile = { originalname: string; buffer: Buffer };

export type VocabularyImportRow = {
  row: number;
  word: CreateVocabularyWordDto;
  lexical_details: VocabularyLexicalDetails;
};

type ImportIssue = {
  row: number;
  code: 'invalid' | 'duplicate';
  reason: string;
};

type ImportColumn =
  'word' | 'word_type' | 'meaning' | 'example' | 'ipa_us' | 'ipa_uk';

const columnAliases = new Map<string, ImportColumn>([
  ['tu', 'word'],
  ['tu vung', 'word'],
  ['loai tu', 'word_type'],
  ['nghia', 'meaning'],
  ['nghia tieng viet', 'meaning'],
  ['vi du', 'example'],
  ['cau vi du', 'example'],
]);

type ExcelRow = {
  number: number;
  cells: Map<number, string>;
  errors: string[];
};

export async function parseVocabularyExcel(file?: VocabularyExcelFile) {
  if (
    !file?.originalname.toLowerCase().endsWith('.xlsx') ||
    !file.buffer.length
  ) {
    throw new BadRequestException(
      'Upload a non-empty .xlsx file in the file field',
    );
  }

  const worksheet = await loadFirstWorksheet(file.buffer);
  const [header, ...data] = readRows(worksheet);
  if (!header || header.errors.length) {
    throw new BadRequestException('Excel file has no valid header row');
  }

  const { fields, extras } = readHeader(header);
  if (!data.length) {
    throw new BadRequestException('Excel file contains no vocabulary rows');
  }

  const rows: VocabularyImportRow[] = [];
  const issues: ImportIssue[] = [];
  for (const row of data) {
    const get = (field: ImportColumn) => row.cells.get(fields.get(field) ?? 0);
    const ipaUs = get('ipa_us') ?? null;
    const ipaUk = get('ipa_uk') ?? null;
    const word = plainToInstance(CreateVocabularyWordDto, {
      word: get('word') ?? '',
      word_type: get('word_type'),
      meaning: get('meaning'),
      example: get('example'),
      ipa: ipaUs ?? ipaUk,
    });

    const errors = [
      ...row.errors,
      ...validateSync(word).flatMap((error) =>
        Object.values(error.constraints ?? {}),
      ),
    ];
    const extraColumns: Array<[string, string]> = [];
    for (const [column, value] of row.cells) {
      if (!header.cells.has(column)) {
        errors.push(`Column ${column} has no header`);
      }
      const label = extras.get(column);
      if (label) {
        extraColumns.push([label, value]);
      }
    }

    if (errors.length) {
      issues.push({
        row: row.number,
        code: 'invalid',
        reason: errors.join('. '),
      });
      continue;
    }

    rows.push({
      row: row.number,
      word,
      lexical_details: {
        ipa_us: ipaUs,
        ipa_uk: ipaUk,
        extra_columns: Object.fromEntries(extraColumns),
      },
    });
  }

  return { rows, issues };
}

async function loadFirstWorksheet(buffer: Buffer): Promise<Worksheet> {
  const workbook = new Workbook();
  try {
    await validateArchive(buffer);
    await workbook.xlsx.load(Uint8Array.from(buffer).buffer);
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException('Invalid or unreadable .xlsx workbook');
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new BadRequestException('Excel file has no worksheet');
  }
  return worksheet;
}

async function validateArchive(buffer: Buffer): Promise<void> {
  const zip = await fromBufferPromise(buffer);
  const names = new Set<string>();
  let expanded = 0;
  let contentTypes = '';
  try {
    for await (const entry of zip.eachEntry()) {
      expanded += entry.uncompressedSize;
      if (expanded > MAX_EXPANDED_BYTES || names.size >= MAX_ARCHIVE_ENTRIES) {
        throw new BadRequestException(
          'Excel workbook exceeds the expanded size limit',
        );
      }
      if (names.has(entry.fileName)) {
        throw new BadRequestException(
          'Excel workbook contains duplicate archive entries',
        );
      }
      names.add(entry.fileName);

      // Verify the real expanded size before passing the archive to ExcelJS.
      const stream = await zip.openReadStreamPromise(entry);
      if (entry.fileName === '[Content_Types].xml') {
        contentTypes = await text(stream);
      } else {
        await finished(stream.resume(), { cleanup: true });
      }
    }
  } finally {
    zip.close();
  }

  if (
    !names.has('xl/workbook.xml') ||
    !contentTypes.includes(XLSX_WORKBOOK_CONTENT_TYPE)
  ) {
    throw new BadRequestException('Invalid or unreadable .xlsx workbook');
  }
}

function readRows(worksheet: Worksheet): ExcelRow[] {
  const rows: ExcelRow[] = [];
  worksheet.eachRow((row) => {
    const cells = new Map<number, string>();
    const errors: string[] = [];
    row.eachCell((cell, column) => {
      if (cell.type === ValueType.Merge) {
        return;
      }
      if (
        cell.effectiveType === ValueType.Error ||
        (cell.type === ValueType.Formula && cell.result === undefined)
      ) {
        errors.push(`Cell ${cell.address} has no usable value`);
        return;
      }
      const value = cell.text.trim();
      if (value) {
        cells.set(column, value);
      }
    });

    if (cells.size || errors.length) {
      rows.push({ number: row.number, cells, errors });
    }
    if (rows.length > MAX_DATA_ROWS + 1) {
      throw new BadRequestException(
        `Excel file may contain at most ${MAX_DATA_ROWS} data rows`,
      );
    }
  });
  return rows;
}

function readHeader(header: ExcelRow) {
  const fields = new Map<ImportColumn, number>();
  const extras = new Map<number, string>();
  const extraLabels = new Set<string>();
  for (const [column, label] of header.cells) {
    const field = matchHeader(label);
    if (field) {
      if (fields.has(field)) {
        throw new BadRequestException(
          `Excel header row ${header.number} has duplicate column: ${label}`,
        );
      }
      fields.set(field, column);
    } else {
      const key = label.normalize('NFC');
      if (extraLabels.has(key)) {
        throw new BadRequestException(
          `Excel header row ${header.number} has duplicate column: ${label}`,
        );
      }
      extraLabels.add(key);
      extras.set(column, key);
    }
  }

  if (!fields.has('word')) {
    throw new BadRequestException(
      `Excel header row ${header.number} must contain "Từ vựng" or "Từ"`,
    );
  }
  return { fields, extras };
}

function matchHeader(label: string): ImportColumn | undefined {
  const key = label
    .normalize('NFD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (/^(?:(?:ipa|phien am) )?(?:anh my(?: us)?|us)$/.test(key)) {
    return 'ipa_us';
  }
  if (/^(?:(?:ipa|phien am) )?(?:anh anh(?: uk)?|uk)$/.test(key)) {
    return 'ipa_uk';
  }
  return columnAliases.get(key);
}
