/**
 * Extraction from downloaded files: CSV, Excel and PDF. Tables are read only through an explicit
 * column mapping configured for the source; PDF text yields candidates that always need review.
 * Nothing missing is filled in: a value that cannot be read exactly is left for an administrator.
 */
import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { GeographicLevel, StatisticCategory, StatisticUnit } from '@prisma/client';
import { classify } from './classify.js';

// ---------------------------------------------------------------- CSV

/** RFC 4180 CSV: quoted fields, escaped quotes, newlines inside quotes, optional BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** Rows of objects keyed by header. */
export function csvObjects(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

// ---------------------------------------------------------------- Excel

export async function readExcel(buffer: Buffer, sheetName?: string): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = sheetName ? wb.getWorksheet(sheetName) : wb.worksheets[0];
  if (!sheet) throw new Error(sheetName ? `The workbook has no sheet called “${sheetName}”` : 'The workbook has no sheets');
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (r) => {
    const values: string[] = [];
    for (let c = 1; c <= sheet.columnCount; c++) values.push(r.getCell(c).text.trim());
    rows.push(values);
  });
  return rows;
}

// ---------------------------------------------------------------- Strict numbers

/**
 * A number exactly as printed. Thousands separators and a trailing % are accepted; anything else
 * ("about 30", "<5", "n/a", "30-35") is refused rather than interpreted.
 */
export function strictNumber(raw: string): { value: number; percentSign: boolean } | null {
  const t = raw.trim().replace(/ /g, ' ');
  const m = /^(\d{1,3}(?:[ ,]\d{3})+|\d+)(\.\d+)?\s*(%)?$/.exec(t);
  if (!m) return null;
  const value = Number(`${m[1]!.replace(/[ ,]/g, '')}${m[2] ?? ''}`);
  return Number.isFinite(value) ? { value, percentSign: !!m[3] } : null;
}

/** The last four-digit year in a period such as "2019/20" → 2020, "2016–2017" → 2017, "2021" → 2021. */
export function endYear(period: string): number | null {
  const years = [...period.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => Number(m[0]));
  const short = /\b((?:19|20)\d{2})\s*[/–-]\s*(\d{2})\b/.exec(period);
  if (short) return Number(short[1]!.slice(0, 2) + short[2]!);
  return years.length ? Math.max(...years) : null;
}

// ---------------------------------------------------------------- Table mapping

const column = z.string().trim().min(1);
/** How to read a published table. Every statistic's context comes from here or the table itself. */
export const tableMapping = z.object({
  sheet: z.string().optional(),
  // 1-based row holding the column headings.
  headerRow: z.number().int().min(1).default(1),
  columns: z.object({
    value: column,
    period: column,
    title: column.optional(),
    indicator: column.optional(),
    unit: column.optional(),
    area: column.optional(),
    breakdown: column.optional(),
  }),
  // Unit codes in the unit column → Mirembe units. Unknown codes are not imported.
  unitCodes: z.record(z.string(), z.enum(StatisticUnit)).default({}),
  fixed: z.object({
    title: z.string().min(5).optional(),
    description: z.string().min(10),
    indicatorCode: z.string().regex(/^[A-Z0-9_]{3,80}$/),
    category: z.enum(StatisticCategory),
    unit: z.enum(StatisticUnit).optional(),
    geographicLevel: z.enum(GeographicLevel).default('NATIONAL'),
    geographicArea: z.string().min(2).optional(),
    populationGroup: z.string().min(2),
    ageRange: z.string().optional(),
    breakdownDimension: z.string().optional(),
    methodology: z.string().min(10),
    caveats: z.string().optional(),
    tableReference: z.string().min(2),
  }),
}).strict();
export type TableMapping = z.infer<typeof tableMapping>;

export interface TableRow {
  rowNumber: number;
  cells: Record<string, string>;
}

export function tableRows(rows: string[][], headerRow: number): TableRow[] {
  const header = rows[headerRow - 1];
  if (!header) throw new Error(`Row ${headerRow} (the heading row) does not exist`);
  return rows.slice(headerRow).map((r, i) => ({
    rowNumber: headerRow + i + 1,
    cells: Object.fromEntries(header.map((h, j) => [h.trim(), (r[j] ?? '').trim()])),
  }));
}

/** Header names the mapping refers to that the table lacks: such a table is never guessed at. */
export function missingColumns(rows: TableRow[], mapping: TableMapping): string[] {
  const present = new Set(Object.keys(rows[0]?.cells ?? {}));
  return Object.values(mapping.columns).filter((c): c is string => !!c && !present.has(c));
}

// ---------------------------------------------------------------- PDF

export interface PdfCandidate {
  rawValue: string;
  value: number | null;
  unit: StatisticUnit | null;
  evidence: string;
  sourceLocation: string;
  suggestedCategory: StatisticCategory | null;
  yearsMentioned: number[];
}

const PATTERNS: { re: RegExp; unit: StatisticUnit | null }[] = [
  { re: /(\d{1,3}(?:\.\d+)?)\s?(?:%|per ?cent\b)/gi, unit: 'PERCENT' },
  { re: /(\d+(?:\.\d+)?)\s+(?:[a-z]+\s+){0,3}per\s+100,?000\b/gi, unit: 'RATE_PER_100000' },
  { re: /(\d+(?:\.\d+)?)\s+(?:[a-z]+\s+){0,3}per\s+1,?000\b/gi, unit: 'RATE_PER_1000' },
  { re: /\b(\d{1,3}(?:,\d{3})+|\d{5,})\s+(?:children|people|persons|households|pupils|learners|girls|boys|women|men|youths?|cases|individuals)\b/gi, unit: 'COUNT' },
];

/** Splits page text into sentences short enough to quote as evidence. */
function sentences(text: string): string[] {
  return text.replace(/\s+/g, ' ').split(/(?<=[.;!?])\s+(?=[A-Z(])/).map((s) => s.trim()).filter((s) => s.length >= 30 && s.length <= 700);
}

/**
 * Figures in a PDF's text that sit in a sentence about a social-statistics topic. Each keeps the
 * page number and the sentence verbatim. Tables flattened into text are not interpreted.
 */
export async function extractPdfCandidates(buffer: Buffer, maxCandidates = 40, now = new Date()): Promise<{ pages: number; candidates: PdfCandidate[] }> {
  const { getDocumentProxy, extractText } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [text];
  const out: PdfCandidate[] = [];
  const seen = new Set<string>();
  for (let p = 0; p < pages.length && out.length < maxCandidates; p++) {
    for (const sentence of sentences(pages[p] ?? '')) {
      const topics = classify(sentence);
      if (!topics.length) continue;
      const years = [...new Set([...sentence.matchAll(/\b(19[5-9]\d|20\d{2})\b/g)].map((m) => Number(m[1])).filter((y) => y <= now.getFullYear()))];
      for (const { re, unit } of PATTERNS) {
        for (const m of sentence.matchAll(re)) {
          const rawValue = m[0].trim();
          const n = Number(m[1]!.replace(/,/g, ''));
          if (unit === 'PERCENT' && n > 100) continue;
          const key = `${p}|${rawValue}|${sentence.slice(0, 80)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({
            rawValue,
            value: Number.isFinite(n) ? n : null,
            unit,
            evidence: sentence,
            sourceLocation: `Page ${p + 1}`,
            suggestedCategory: topics[0] ?? null,
            yearsMentioned: years,
          });
          if (out.length >= maxCandidates) break;
        }
        if (out.length >= maxCandidates) break;
      }
      if (out.length >= maxCandidates) break;
    }
  }
  return { pages: totalPages, candidates: out };
}

export const fingerprint = (...parts: (string | number | null | undefined)[]) =>
  createHash('sha256').update(parts.map((p) => String(p ?? '')).join('␟')).digest('hex');
