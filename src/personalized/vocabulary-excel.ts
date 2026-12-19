import { extraKey } from './lexical';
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
  ['word', 'word'],
  ['loai tu', 'word_type'],
  ['word type', 'word_type'],
  ['nghia', 'meaning'],
  ['nghia tieng viet', 'meaning'],
  ['meaning', 'meaning'],
  ['vi du', 'example'],
  ['cau vi du', 'example'],
  ['example', 'example'],
]);

type ExcelRow = {
  number: number;
  cells: Map<number, string>;
  errors: string[];
};

export function decodeText(buffer: Buffer) {
  try {
    const value = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    if (value.includes('\0')) throw Error();
    return value.replace(/^\uFEFF/u, '');
  } catch {
    throw new BadRequestException('INVALID_UTF8');
  }
}
function csv(buffer: Buffer) {
  const value = decodeText(buffer);
  const delimiter = csvDelimiter(value);
  const rows: ExcelRow[] = [];
  let cells: string[] = [];
  let cell = '';
  let line = 1;
  let rowLine = 1;
  let quoted = false;
  const pushCell = () => {
    cells.push(cell);
    cell = '';
  };
  const pushRow = () => {
    pushCell();
    if (cells.length > 128) throw Error('too many columns');
    const mapped = new Map<number, string>();
    cells.forEach((value, index) => {
      if (value.trim()) mapped.set(index + 1, value.trim());
    });
    if (mapped.size) rows.push({ number: rowLine, cells: mapped, errors: [] });
    if (rows.length > MAX_DATA_ROWS + 1) throw Error('too many rows');
    cells = [];
    rowLine = line;
  };
  try {
    for (let i = 0; i < value.length; i += 1) {
      const current = value[i];
      if (quoted) {
        if (current === '"' && value[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else if (current === '"') quoted = false;
        else {
          cell += current;
          if (current === '\n') line += 1;
        }
        continue;
      }
      if (current === '"' && cell.length === 0) {
        quoted = true;
        continue;
      }
      if (current === delimiter) {
        pushCell();
        continue;
      }
      if (current === '\r' && value[i + 1] === '\n') {
        line += 1;
        pushRow();
        i += 1;
        continue;
      }
      if (current === '\n') {
        line += 1;
        pushRow();
        continue;
      }
      cell += current;
    }
    if (quoted) throw Error('unterminated quote');
    if (cell.length || cells.length) pushRow();
  } catch {
    throw new BadRequestException('INVALID_CSV_OR_LIMIT');
  }
  return rows;
}
function csvDelimiter(value: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (const current of value) {
    if (current === '"') quoted = !quoted;
    else if (!quoted && current === ',') commas += 1;
    else if (!quoted && current === ';') semicolons += 1;
    else if (!quoted && current === '\n') break;
  }
  return semicolons > commas ? ';' : ',';
}
export async function table(file?: VocabularyExcelFile) {
  if (!file?.buffer.length || file.buffer.length > VOCABULARY_EXCEL_MAX_BYTES)
    throw new BadRequestException('INVALID_FILE');
  if (/\.csv$/i.test(file.originalname)) return csv(file.buffer);
  if (!/\.xlsx$/i.test(file.originalname))
    throw new BadRequestException('EXPECTED_XLSX_OR_CSV');
  return readRows(await loadFirstWorksheet(file.buffer));
}
export async function parseVocabularyExcel(file?: VocabularyExcelFile) {
  const [header, ...data] = await table(file);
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
      ...(word.word && !word.meaning ? ['meaning is required'] : []),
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
        const key = extraKey(label);
        if (key) {
          if ([...value].length > 4000) errors.push('Lexical field too long');
          word[key] = value;
        }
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

    if (ipaUs) word.ipa_us = ipaUs;
    if (ipaUk) word.ipa_uk = ipaUk;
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
      if (/vbaProject|macrosheets/i.test(entry.fileName))
        throw new BadRequestException('MACROS_NOT_ALLOWED');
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
  if (!fields.has('meaning'))
    throw new BadRequestException('Missing meaning header');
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
