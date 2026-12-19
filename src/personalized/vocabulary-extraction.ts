import {
  BadRequestException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { fromBufferPromise } from 'yauzl';
import { SaxesParser } from 'saxes';
import { buffer } from 'node:stream/consumers';
import {
  decodeText,
  table,
  type VocabularyExcelFile,
} from './vocabulary-excel';
async function paragraphs(data: Buffer) {
  const zip = await fromBufferPromise(data);
  try {
    let size = 0,
      count = 0,
      xml = '';
    for await (const entry of zip.eachEntry()) {
      size += entry.uncompressedSize;
      if (
        ++count > 512 ||
        size > 16000000 ||
        /vbaProject|embeddings/i.test(entry.fileName)
      )
        throw Error();
      if (entry.fileName === 'word/document.xml') {
        if (xml || entry.uncompressedSize > 3000000) throw Error();
        xml = decodeText(await buffer(await zip.openReadStreamPromise(entry)));
      }
    }
    if (!xml) throw Error();
    const parser = new SaxesParser({ xmlns: true });
    const result: string[] = [];
    let value = '',
      inside = false;
    parser.on('doctype', () => {
      throw Error();
    });
    parser.on('opentag', (tag) => {
      inside = tag.local === 't';
    });
    parser.on('text', (t) => {
      if (inside) value += t;
    });
    parser.on('closetag', (tag) => {
      inside = false;
      if (tag.local === 'p') {
        if (value.trim()) result.push(value.trim());
        value = '';
      }
    });
    parser.write(xml).close();
    return result;
  } finally {
    zip.close();
  }
}
export async function extractTerms(file?: VocabularyExcelFile) {
  if (!file?.buffer.length || file.buffer.length > 3000000)
    throw new BadRequestException('INVALID_FILE');
  if (/\.txt$/i.test(file.originalname))
    return decodeText(file.buffer)
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  if (/\.docx$/i.test(file.originalname)) {
    try {
      return await paragraphs(file.buffer);
    } catch {
      throw new BadRequestException('INVALID_DOCX');
    }
  }
  if (!/\.(xlsx|csv)$/i.test(file.originalname))
    throw new UnsupportedMediaTypeException('OCR_OR_PDF_UNAVAILABLE');
  const rows = await table(file);
  const head = rows[0];
  if (!head || rows.some((row) => row.errors.length))
    throw new BadRequestException('INVALID_TABLE');
  const column = [...head.cells].find(([, label]) =>
    /^(từ vựng|từ|word)$/iu.test(label),
  );
  return rows.slice(column ? 1 : 0).flatMap((row) => {
    const word = row.cells.get(column?.[0] ?? 1);
    return word ? [word] : [];
  });
}
