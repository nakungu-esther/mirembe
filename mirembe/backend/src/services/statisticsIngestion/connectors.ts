/**
 * Source connectors. Each discovers publications from one kind of catalogue or API and, where it
 * can do so reliably, extracts statistics (structured) or candidates (for review).
 *
 *  SDMX_API          documented SDMX REST API, e.g. UNICEF Data Warehouse        → statistics
 *  KNOEMA_CATALOGUE  Open Data for Africa catalogue API (UBOS open data portal)   → publications for review
 *  WORDPRESS_MEDIA   WordPress REST media listing of PDFs (UBOS, ministries)      → PDF candidates
 *  CKAN_API          CKAN catalogue API                                           → mapped tables / PDF candidates
 *  CSV_FILE, EXCEL_FILE  one published table with a configured column mapping   → statistics
 *  PDF_FILE          one published PDF                                            → PDF candidates
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { StatisticCategory, type StatisticConnector, type StatisticUnit, type TrustedStatisticSource, type PublicationFileType } from '@prisma/client';
import { relevance } from './classify.js';
import { csvObjects, endYear, extractPdfCandidates, missingColumns, parseCsv, readExcel, strictNumber, tableMapping, tableRows, type PdfCandidate, type TableMapping } from './extract.js';
import { assertAllowedUrl, readJson, SourceFetchError, type FetchedResource, type Fetcher } from './http.js';
import type { ImportRecord } from './validate.js';

export interface DiscoveredPublication {
  externalId: string;
  title: string;
  organization: string;
  url: string;
  fileType: PublicationFileType;
  publishedAt: Date | null;
  publicationYear: number | null;
  // Changes whenever the publisher updates or replaces the publication.
  contentVersion: string;
  relevance: string[];
  note?: string;
  // Data already downloaded during discovery, reused by extraction.
  payload?: unknown;
}

export interface Extraction {
  records: ImportRecord[];
  candidates: (PdfCandidate & { extractionMethod: string; reason: string })[];
  // Set when nothing can be extracted automatically and a person must look at it.
  needsReview?: string;
  notes: string[];
}

export interface ConnectorContext {
  source: TrustedStatisticSource;
  fetch: Fetcher;
  robotsAllow: (url: string) => Promise<boolean>;
  since: Date | null;
  now: Date;
  warn: (message: string, details?: Record<string, unknown>) => Promise<void>;
}

export interface Connector<C> {
  label: string;
  structured: boolean;
  config: z.ZodType<C>;
  discover(ctx: ConnectorContext, config: C): Promise<DiscoveredPublication[]>;
  extract(ctx: ConnectorContext, config: C, pub: DiscoveredPublication): Promise<Extraction>;
}

const hash = (b: Buffer | string) => createHash('sha256').update(b).digest('hex').slice(0, 32);
const yearOf = (d: Date | null) => (d && !Number.isNaN(d.getTime()) ? d.getUTCFullYear() : null);
const decodeEntities = (s: string) =>
  s.replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#8217;|&rsquo;/g, '’').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, '').trim();
const PDF_REVIEW_REASON = 'Found in document text. Confirm the population, geography, data year, unit and methodology against the document before it becomes a statistic.';

async function pdfExtraction(ctx: ConnectorContext, url: string, maxCandidates: number): Promise<Extraction> {
  if (!(await ctx.robotsAllow(url))) return { records: [], candidates: [], needsReview: 'The publisher’s robots.txt does not allow automated download of this document', notes: [] };
  const file = await ctx.fetch(url, { accept: 'application/pdf' });
  if (!file.body.subarray(0, 5).toString('latin1').startsWith('%PDF')) throw new SourceFetchError(`${url} is not a PDF`, file.status, false);
  const { pages, candidates } = await extractPdfCandidates(file.body, maxCandidates, ctx.now);
  return {
    records: [],
    candidates: candidates.map((c) => ({ ...c, extractionMethod: 'PDF', reason: PDF_REVIEW_REASON })),
    notes: [`Read ${pages} pages; ${candidates.length} candidate figures found.`],
  };
}

// ================================================================ SDMX (UNICEF Data Warehouse)

const sdmxIndicator = z.object({
  code: z.string().min(2),
  category: z.enum(StatisticCategory),
  publicationYear: z.number().int().min(1950).optional(),
  // The population the indicator's denominator covers, from the publisher's indicator definition.
  populationGroup: z.string().min(2).optional(),
  methodology: z.string().min(10).optional(),
}).strict();
const sdmxConfig = z.object({
  agency: z.string().default('UNICEF'),
  dataflow: z.string().default('GLOBAL_DATAFLOW'),
  version: z.string().default('1.0'),
  country: z.string().length(3).default('UGA'),
  countryName: z.string().default('Uganda'),
  startPeriod: z.number().int().min(1990).default(2010),
  // Breakdown dimensions kept (others must be totals). Values ending in _T are totals.
  breakdowns: z.array(z.string()).default(['SEX', 'RESIDENCE', 'WEALTH_QUINTILE']),
  // SDMX UNIT_MEASURE codes understood. Anything else is not imported.
  unitCodes: z.record(z.string(), z.enum(['PERCENT', 'COUNT', 'RATE_PER_1000', 'RATE_PER_100000'])).default({
    PCNT: 'PERCENT', PS: 'COUNT', NUMBER: 'COUNT', D_PER_1000_B: 'RATE_PER_1000', PER_1000_LIVEBIRTHS: 'RATE_PER_1000', PER_100000_LIVEBIRTHS: 'RATE_PER_100000',
  }),
  indicators: z.array(sdmxIndicator).min(1).max(100),
}).strict();
type SdmxConfig = z.infer<typeof sdmxConfig>;

const TOTALS = /^(_T|_Z|T|TOTAL)$|_T$/;
const label = (row: Record<string, string>, code: string, labelColumn: string) => row[labelColumn] || row[code] || '';

const sdmx: Connector<SdmxConfig> = {
  label: 'SDMX data API',
  structured: true,
  config: sdmxConfig,
  async discover(ctx, c) {
    const out: DiscoveredPublication[] = [];
    for (const ind of c.indicators) {
      const url = `${ctx.source.baseUrl.replace(/\/$/, '')}/data/${c.agency},${c.dataflow},${c.version}/${c.country}.${ind.code}.?format=csv&labels=both&startPeriod=${c.startPeriod}`;
      let file: FetchedResource;
      try {
        file = await ctx.fetch(url, { accept: 'text/csv' });
      } catch (err) {
        // An indicator without data for the country is not a failure of the source.
        if (err instanceof SourceFetchError && err.status === 404) { await ctx.warn(`No ${c.country} data for ${ind.code}`, { indicator: ind.code }); continue; }
        throw err;
      }
      if (file.contentType.includes('text/html')) throw new SourceFetchError(`${new URL(url).hostname} returned a web page instead of data (possibly blocked)`, file.status);
      const rows = csvObjects(file.body.toString('utf8'));
      const missing = ['REF_AREA', 'INDICATOR', 'TIME_PERIOD', 'OBS_VALUE', 'UNIT_MEASURE'].filter((k) => rows.length && !(k in rows[0]!));
      if (missing.length) throw new SourceFetchError(`The SDMX response lacks the columns ${missing.join(', ')}`, file.status, false);
      if (!rows.length) { await ctx.warn(`No ${c.country} observations for ${ind.code}`, { indicator: ind.code }); continue; }
      const indicatorLabel = rows[0]!['Indicator'] || ind.code;
      out.push({
        externalId: ind.code,
        title: `${ctx.source.organization} data warehouse: ${indicatorLabel}`,
        organization: ctx.source.organization,
        url,
        fileType: 'API',
        publishedAt: null,
        publicationYear: ind.publicationYear ?? null,
        contentVersion: hash(file.body),
        relevance: [ind.category],
        payload: { rows, indicator: ind },
      });
    }
    return out;
  },
  async extract(ctx, c, pub) {
    const { rows, indicator } = pub.payload as { rows: Record<string, string>[]; indicator: z.infer<typeof sdmxIndicator> };
    const records: ImportRecord[] = [];
    const candidates: Extraction['candidates'] = [];
    const notes: string[] = [];
    let skipped = 0;
    // When the indicator is published for several age groups, age is a breakdown like sex.
    const multiAge = new Set(rows.map((r) => r.AGE ?? '')).size > 1;
    for (const row of rows) {
      const dims = Object.keys(row).filter((k) => /^[A-Z_]+$/.test(k) && !['REF_AREA', 'INDICATOR', 'TIME_PERIOD', 'OBS_VALUE', 'UNIT_MEASURE', 'UNIT_MULTIPLIER', 'OBS_STATUS', 'OBS_CONF', 'LOWER_BOUND', 'UPPER_BOUND', 'WGTD_SAMPL_SIZE', 'OBS_FOOTNOTE', 'SERIES_FOOTNOTE', 'DATA_SOURCE', 'SOURCE_LINK', 'CUSTODIAN', 'TIME_PERIOD_METHOD', 'REF_PERIOD', 'COVERAGE_TIME', 'AGE', 'DATAFLOW'].includes(k));
      // A disaggregation the configuration does not keep (e.g. by region or ethnicity) is skipped, never summed.
      const nonTotal = dims.filter((d) => row[d] && !TOTALS.test(row[d]!));
      if (nonTotal.some((d) => !c.breakdowns.includes(d))) { skipped++; continue; }
      const num = strictNumber(row.OBS_VALUE ?? '');
      if (!num) { skipped++; continue; }
      const multiplier = row.UNIT_MULTIPLIER ? Number(row.UNIT_MULTIPLIER) : 0;
      if (!Number.isInteger(multiplier) || multiplier < 0 || multiplier > 9) { skipped++; continue; }
      const unit: StatisticUnit | null = c.unitCodes[row.UNIT_MEASURE ?? ''] ?? null;
      const value = num.value * 10 ** multiplier;
      const keys = Object.keys(row);
      const breakdownLabels = nonTotal.map((d) => label(row, d, keys[keys.indexOf(d) + 1] ?? d));
      const breakdownDims = nonTotal.map((d) => keys[keys.indexOf(d) + 1] ?? d);
      if (multiAge && row.AGE && !TOTALS.test(row.AGE)) { breakdownDims.push('Age'); breakdownLabels.push(row['Current age'] || row.AGE); }
      const area = label(row, 'REF_AREA', 'Geographic area');
      const dataSource = row.DATA_SOURCE?.trim();
      const methodParts = [
        dataSource ? `Data source: ${dataSource}.` : '',
        row['Observation Status'] ? `Observation status: ${row['Observation Status']}.` : '',
        row['Time period activity related to when the data are collected'] ? `Time period refers to: ${row['Time period activity related to when the data are collected']}.` : '',
        indicator.methodology ?? '',
      ].filter(Boolean);
      const caveats = [
        row.SERIES_FOOTNOTE, row.OBS_FOOTNOTE,
        `Retrieved from the ${ctx.source.organization} data warehouse in ${ctx.now.getUTCFullYear()}. Original data: ${dataSource || 'not stated'}.`,
      ].filter((x): x is string => !!x && x.trim().length > 0).join(' ').slice(0, 1000);
      const seriesKey = [row.REF_AREA, row.INDICATOR, ...dims.map((d) => row[d] || '_'), row.AGE || ''].join('.');
      if (pub.publicationYear === null) {
        candidates.push({ rawValue: row.OBS_VALUE ?? String(value), value, unit,
          evidence: JSON.stringify(row).slice(0, 2000), sourceLocation: 'SDMX ' + seriesKey + ', period ' + row.TIME_PERIOD,
          yearsMentioned: endYear(row.TIME_PERIOD ?? '') ? [endYear(row.TIME_PERIOD ?? '')!] : [],
          suggestedCategory: indicator.category, extractionMethod: 'API', reason: 'The data service does not state the publication year. Check the original release before completing this statistic.' });
        continue;
      }
      records.push({
        title: breakdownLabels.length ? `${row.Indicator || indicator.code} (${breakdownLabels.join(', ')})` : row.Indicator || indicator.code,
        description: row.Indicator || indicator.code,
        category: indicator.category,
        indicatorCode: `${c.agency}_${indicator.code}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 80),
        value,
        valueQualifier: 'EXACT',
        unit,
        country: c.countryName,
        geographicLevel: 'NATIONAL',
        geographicArea: area,
        areaMatchesSource: row.REF_AREA === c.country,
        populationGroup: indicator.populationGroup ?? row.Indicator ?? '',
        populationGroupConfirmed: !!indicator.populationGroup,
        ageRange: row['Current age'] || null,
        breakdownDimension: breakdownDims.length ? breakdownDims.join('; ') : null,
        breakdownValue: breakdownLabels.length ? breakdownLabels.join('; ') : null,
        dataPeriod: row.TIME_PERIOD ?? '',
        dataYear: endYear(row.TIME_PERIOD ?? ''),
        publicationYear: pub.publicationYear,
        sourceLocation: `SDMX ${c.agency}:${c.dataflow}(${c.version}), series ${seriesKey}, period ${row.TIME_PERIOD}`,
        methodology: methodParts.join(' '),
        methodologyFromPublisher: !!dataSource,
        caveats: caveats || null,
        sourceRecordRef: `${seriesKey}@${row.TIME_PERIOD}`,
        raw: row,
        extractionMethod: 'API',
        publisher: ctx.source.organization,
      });
    }
    if (skipped) notes.push(`${skipped} observations skipped (other disaggregations, unreadable values or unsupported multipliers).`);
    return { records, candidates, notes };
  },
};

// ================================================================ Open Data for Africa (Knoema) catalogue

const knoemaConfig = z.object({
  // Only datasets this publisher id is recorded against (e.g. "UBOS") are considered.
  publisherId: z.string().min(2),
  keywords: z.array(z.string()).default([]),
  maxDatasets: z.number().int().min(1).max(500).default(200),
}).strict();
type KnoemaConfig = z.infer<typeof knoemaConfig>;
interface KnoemaDataset { id: string; name?: string; title?: string; description?: string | null; publicationDate?: string; lastUpdatedOn?: string; isPublic?: boolean; source?: { id?: string; name?: string; isVerified?: boolean } }

const knoema: Connector<KnoemaConfig> = {
  label: 'Open Data for Africa catalogue',
  structured: false,
  config: knoemaConfig,
  async discover(ctx, c) {
    const base = ctx.source.baseUrl.replace(/\/$/, '');
    const list = readJson<KnoemaDataset[]>(await ctx.fetch(`${base}/api/1.0/meta/dataset`, { accept: 'application/json' }));
    if (!Array.isArray(list)) throw new SourceFetchError('The catalogue did not return a dataset list', undefined, false);
    return list
      .filter((d) => d.isPublic !== false && d.source?.id === c.publisherId && d.source?.isVerified !== false)
      .map((d) => ({ d, rel: relevance(`${d.name ?? d.title ?? ''} dataset ${d.description ?? ''}`, c.keywords) }))
      .filter((x) => x.rel.relevant)
      .slice(0, c.maxDatasets)
      .map(({ d, rel }) => {
        const published = d.publicationDate ? new Date(d.publicationDate) : null;
        return {
          externalId: d.id,
          title: d.name ?? d.title ?? d.id,
          organization: d.source?.name ?? ctx.source.organization,
          url: `${base}/${encodeURIComponent(d.id)}`,
          fileType: 'DATASET' as const,
          publishedAt: published,
          publicationYear: yearOf(published),
          contentVersion: d.lastUpdatedOn ?? d.publicationDate ?? 'unknown',
          relevance: rel.categories,
        };
      });
  },
  async extract() {
    return { records: [], candidates: [], notes: [], needsReview: 'Dataset found in the open data catalogue. Its values are not read automatically: open it and record the figures you need.' };
  },
};

// ================================================================ WordPress media (UBOS, ministries)

const wordpressConfig = z.object({
  keywords: z.array(z.string()).default([]),
  maxPages: z.number().int().min(1).max(20).default(5),
  // PDFs read per run; the rest wait for the next run.
  maxDocumentsPerRun: z.number().int().min(1).max(50).default(10),
  maxCandidatesPerDocument: z.number().int().min(1).max(200).default(40),
}).strict();
type WordpressConfig = z.infer<typeof wordpressConfig>;
interface WpMedia { id: number; date?: string; modified?: string; title?: { rendered?: string }; source_url?: string; mime_type?: string }

const wordpress: Connector<WordpressConfig> = {
  label: 'WordPress media listing',
  structured: false,
  config: wordpressConfig,
  async discover(ctx, c) {
    const base = ctx.source.baseUrl.replace(/\/$/, '');
    const out: DiscoveredPublication[] = [];
    for (let page = 1; page <= c.maxPages; page++) {
      const params = new URLSearchParams({ mime_type: 'application/pdf', per_page: '100', page: String(page), orderby: 'modified', order: 'desc', _fields: 'id,date,modified,title,source_url,mime_type' });
      if (ctx.since) params.set('modified_after', ctx.since.toISOString().slice(0, 19));
      const listUrl = `${base}/wp-json/wp/v2/media?${params}`;
      if (!(await ctx.robotsAllow(listUrl))) throw new SourceFetchError('The publisher’s robots.txt does not allow reading its media listing', undefined, false);
      let res: FetchedResource;
      try {
        res = await ctx.fetch(listUrl, { accept: 'application/json' });
      } catch (err) {
        // WordPress answers 400 when the page is past the end.
        if (err instanceof SourceFetchError && err.status === 400 && page > 1) break;
        throw err;
      }
      const items = readJson<WpMedia[]>(res);
      for (const m of items) {
        if (m.mime_type && m.mime_type !== 'application/pdf') continue;
        const title = decodeEntities(m.title?.rendered ?? '');
        const rel = relevance(title, c.keywords);
        if (!rel.relevant || !m.source_url) continue;
        const published = m.date ? new Date(`${m.date}Z`) : null;
        out.push({
          externalId: String(m.id),
          title,
          organization: ctx.source.organization,
          url: m.source_url,
          fileType: 'PDF',
          publishedAt: published,
          publicationYear: yearOf(published),
          contentVersion: m.modified ?? m.date ?? 'unknown',
          relevance: rel.categories,
        });
      }
      const totalPages = Number(res.headers.get('x-wp-totalpages') ?? 1);
      if (items.length < 100 || page >= totalPages) break;
    }
    return out;
  },
  extract: (ctx, c, pub) => pdfExtraction(ctx, pub.url, c.maxCandidatesPerDocument),
};

// ================================================================ CKAN

const ckanConfig = z.object({
  query: z.string().default('children OR education OR poverty OR household OR survey'),
  organization: z.string().optional(),
  keywords: z.array(z.string()).default([]),
  rows: z.number().int().min(1).max(200).default(50),
  // Column mappings for specific resources (by CKAN resource id). Unmapped tables go to review.
  mappings: z.record(z.string(), tableMapping).default({}),
  maxCandidatesPerDocument: z.number().int().min(1).max(200).default(40),
}).strict();
type CkanConfig = z.infer<typeof ckanConfig>;
interface CkanResource { id: string; name?: string; url?: string; format?: string; last_modified?: string | null; metadata_modified?: string; created?: string }
interface CkanPackage { id: string; title?: string; notes?: string; organization?: { title?: string; name?: string } | null; metadata_modified?: string; resources?: CkanResource[] }

const FORMAT: Record<string, PublicationFileType> = { CSV: 'CSV', XLSX: 'EXCEL', XLS: 'EXCEL', PDF: 'PDF' };

const ckan: Connector<CkanConfig> = {
  label: 'CKAN catalogue API',
  structured: true,
  config: ckanConfig,
  async discover(ctx, c) {
    const base = ctx.source.baseUrl.replace(/\/$/, '');
    const params = new URLSearchParams({ q: c.query, rows: String(c.rows), sort: 'metadata_modified desc' });
    if (c.organization) params.set('fq', `organization:${c.organization}`);
    const body = readJson<{ success?: boolean; result?: { results?: CkanPackage[] } }>(await ctx.fetch(`${base}/api/3/action/package_search?${params}`, { accept: 'application/json' }));
    if (!body.success || !body.result?.results) throw new SourceFetchError('The catalogue answered without results', undefined, false);
    const out: DiscoveredPublication[] = [];
    for (const pkg of body.result.results) {
      const rel = relevance(`${pkg.title ?? ''} dataset ${pkg.notes ?? ''}`, c.keywords);
      if (!rel.relevant) continue;
      for (const r of pkg.resources ?? []) {
        const type = FORMAT[(r.format ?? '').toUpperCase()];
        if (!type || !r.url) continue;
        try {
          const u = new URL(r.url);
          if (u.protocol !== 'https:' || !ctx.source.allowedHosts.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))) {
            await ctx.warn(`Skipped a file hosted outside the source’s allowed hosts: ${u.hostname}`, { resource: r.id });
            continue;
          }
        } catch { continue; }
        const published = r.created ? new Date(r.created) : null;
        out.push({
          externalId: r.id,
          title: `${pkg.title ?? pkg.id}${r.name ? ` — ${r.name}` : ''}`,
          organization: pkg.organization?.title ?? ctx.source.organization,
          url: r.url,
          fileType: type,
          publishedAt: published,
          publicationYear: yearOf(published),
          contentVersion: r.last_modified ?? r.metadata_modified ?? pkg.metadata_modified ?? 'unknown',
          relevance: rel.categories,
        });
      }
    }
    return out;
  },
  async extract(ctx, c, pub) {
    if (pub.fileType === 'PDF') return pdfExtraction(ctx, pub.url, c.maxCandidatesPerDocument);
    const mapping = c.mappings[pub.externalId];
    if (!mapping) return { records: [], candidates: [], notes: [], needsReview: 'Table found, but no column mapping is configured for it. Add a mapping to the source to import it.' };
    const file = await ctx.fetch(pub.url);
    return tableExtraction(ctx, pub, mapping, file, pub.fileType === 'EXCEL' ? 'EXCEL' : 'CSV');
  },
};

// ================================================================ Single published files

const fileConfig = z.object({
  url: z.string().url().refine((u) => u.startsWith('https://'), 'Use an https address'),
  title: z.string().min(5),
  publicationYear: z.number().int().min(1950),
  publishedBy: z.string().min(2).optional(),
}).strict();
const tableFileConfig = fileConfig.extend({ mapping: tableMapping }).strict();
const pdfFileConfig = fileConfig.extend({ maxCandidates: z.number().int().min(1).max(200).default(60) }).strict();

async function discoverFile(ctx: ConnectorContext, c: z.infer<typeof fileConfig>, fileType: PublicationFileType): Promise<DiscoveredPublication[]> {
  if (!(await ctx.robotsAllow(c.url))) throw new SourceFetchError('The publisher’s robots.txt does not allow downloading this file', undefined, false);
  const file = await ctx.fetch(c.url);
  return [{
    externalId: c.url,
    title: c.title,
    organization: c.publishedBy ?? ctx.source.organization,
    url: c.url,
    fileType,
    publishedAt: null,
    publicationYear: c.publicationYear,
    contentVersion: file.etag ?? hash(file.body),
    relevance: [],
    payload: file,
  }];
}

/** Rows of a mapped table → statistics. A row that cannot be read exactly becomes a candidate. */
async function tableExtraction(ctx: ConnectorContext, pub: DiscoveredPublication, m: TableMapping, file: FetchedResource, method: 'CSV' | 'EXCEL'): Promise<Extraction> {
  const grid = method === 'EXCEL' ? await readExcel(file.body, m.sheet) : parseCsv(file.body.toString('utf8'));
  const rows = tableRows(grid, m.headerRow);
  const missing = missingColumns(rows, m);
  if (missing.length) {
    return { records: [], candidates: [], notes: [], needsReview: `The table no longer has the mapped columns: ${missing.join(', ')}. The layout may have changed.` };
  }
  const records: ImportRecord[] = [];
  const candidates: Extraction['candidates'] = [];
  for (const row of rows) {
    const cell = (col?: string) => (col ? row.cells[col] ?? '' : '');
    const rawValue = cell(m.columns.value);
    if (!rawValue) continue;
    const num = strictNumber(rawValue);
    const unitCode = cell(m.columns.unit);
    const unit: StatisticUnit | null = m.columns.unit ? m.unitCodes[unitCode] ?? null : m.fixed.unit ?? (num?.percentSign ? 'PERCENT' : null);
    const period = cell(m.columns.period);
    const location = `${m.fixed.tableReference}, row ${row.rowNumber}`;
    if (!num || !unit || pub.publicationYear === null) {
      candidates.push({
        rawValue, value: num?.value ?? null, unit, evidence: JSON.stringify(row.cells).slice(0, 2000), sourceLocation: location,
        suggestedCategory: m.fixed.category, yearsMentioned: endYear(period) ? [endYear(period)!] : [], extractionMethod: method,
        reason: pub.publicationYear === null ? 'Check the publication year in the original release.' : !num ? `The value “${rawValue}” is not a plain number.` : `The unit “${unitCode}” is not mapped.`,
      });
      continue;
    }
    const breakdown = cell(m.columns.breakdown) || null;
    const area = cell(m.columns.area) || m.fixed.geographicArea || '';
    records.push({
      title: cell(m.columns.title) || m.fixed.title || m.fixed.description,
      description: m.fixed.description,
      category: m.fixed.category,
      indicatorCode: m.columns.indicator && cell(m.columns.indicator) ? `${m.fixed.indicatorCode}_${cell(m.columns.indicator)}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 80) : m.fixed.indicatorCode,
      value: num.value,
      valueQualifier: 'EXACT',
      unit,
      country: 'Uganda',
      geographicLevel: m.fixed.geographicLevel,
      geographicArea: area,
      areaMatchesSource: !!area && (!m.fixed.geographicArea || area.toLowerCase() === m.fixed.geographicArea.toLowerCase() || !!m.columns.area),
      populationGroup: m.fixed.populationGroup,
      populationGroupConfirmed: true,
      ageRange: m.fixed.ageRange ?? null,
      breakdownDimension: breakdown ? m.fixed.breakdownDimension ?? null : null,
      breakdownValue: breakdown,
      dataPeriod: period,
      dataYear: endYear(period),
      publicationYear: pub.publicationYear,
      sourceLocation: location,
      methodology: m.fixed.methodology,
      methodologyFromPublisher: true,
      caveats: m.fixed.caveats ?? null,
      sourceRecordRef: `row ${row.rowNumber}`,
      raw: row.cells,
      extractionMethod: method,
      publisher: pub.organization,
    });
  }
  return { records, candidates, notes: [`Read ${rows.length} rows.`] };
}

const csvFile: Connector<z.infer<typeof tableFileConfig>> = {
  label: 'Published CSV file', structured: true, config: tableFileConfig,
  discover: (ctx, c) => discoverFile(ctx, c, 'CSV'),
  extract: (ctx, c, pub) => tableExtraction(ctx, pub, c.mapping, pub.payload as FetchedResource, 'CSV'),
};
const excelFile: Connector<z.infer<typeof tableFileConfig>> = {
  label: 'Published Excel file', structured: true, config: tableFileConfig,
  discover: (ctx, c) => discoverFile(ctx, c, 'EXCEL'),
  extract: (ctx, c, pub) => tableExtraction(ctx, pub, c.mapping, pub.payload as FetchedResource, 'EXCEL'),
};
const pdfFile: Connector<z.infer<typeof pdfFileConfig>> = {
  label: 'Published PDF file', structured: false, config: pdfFileConfig,
  discover: (ctx, c) => discoverFile(ctx, c, 'PDF'),
  async extract(ctx, c, pub) {
    const file = pub.payload as FetchedResource;
    if (!file.body.subarray(0, 5).toString('latin1').startsWith('%PDF')) throw new SourceFetchError(`${pub.url} is not a PDF`, file.status, false);
    const { pages, candidates } = await extractPdfCandidates(file.body, c.maxCandidates, ctx.now);
    return { records: [], candidates: candidates.map((x) => ({ ...x, extractionMethod: 'PDF', reason: PDF_REVIEW_REASON })), notes: [`Read ${pages} pages.`] };
  },
};

// Documented public catalogue at https://opendata.ug/reference.
const ugandaOpenDataConfig = z.object({
  keywords: z.array(z.string()).default([]),
  maxPages: z.number().int().min(1).max(20).default(5),
  institutionId: z.guid().optional(),
  maxCandidates: z.number().int().min(1).max(100).default(30),
  mappings: z.record(z.string(), tableMapping).default({}),
}).strict();
interface UgandaDataset {
  id: string; title: string; description?: string; reviewDate: string | null; lastUpdatedAt: string;
  fileURL: string; visibility: string; status: string; accessPolicy: string;
  institutionId: string | null; sourceOrganization?: string | null;
  licence?: { canDownload: boolean; open: boolean };
  currentUserAccess?: { canDownload: boolean };
  files: { id: string; extension: string; isPrimary: boolean }[];
}
const ugandaOpenData: Connector<z.infer<typeof ugandaOpenDataConfig>> = {
  label: 'Uganda Open Data Platform',
  structured: false,
  config: ugandaOpenDataConfig,
  async discover(ctx, config) {
    const output: DiscoveredPublication[] = [];
    const base = ctx.source.baseUrl.replace(/\/$/, '');
    const institutions = readJson<{ id: string; name: string; isVerified: boolean }[]>(
      await ctx.fetch(base + '/institutions', { accept: 'application/json' }),
    );
    if (!Array.isArray(institutions)) throw new SourceFetchError('Uganda Open Data Platform did not return its publisher registry');
    const publishers = new Map(institutions.filter((publisher) => publisher.isVerified === true).map((publisher) => [publisher.id, publisher.name]));
    const publisherNames = new Set(publishers.values());
    for (let page = 1; page <= config.maxPages; page++) {
      const params = new URLSearchParams({ page: String(page), limit: '50', sortBy: 'lastUpdatedAt', sortOrder: 'DESC' });
      if (config.institutionId) params.set('institutionId', config.institutionId);
      const response = readJson<{ datasets: UgandaDataset[]; total: number }>(await ctx.fetch(base + '/datasets?' + params, { accept: 'application/json' }));
      if (!Array.isArray(response.datasets)) throw new SourceFetchError('Uganda Open Data Platform did not return a dataset list');
      for (const item of response.datasets) {
        const verifiedPublisher = item.institutionId ? publishers.get(item.institutionId) : undefined;
        const attributedPublisher = item.sourceOrganization && publisherNames.has(item.sourceOrganization) ? item.sourceOrganization : null;
        const publisher = verifiedPublisher ?? attributedPublisher;
        if (item.visibility !== 'PUBLIC' || item.status !== 'ACCEPTED' || !publisher ||
          (config.institutionId && item.institutionId !== config.institutionId)) continue;
        const related = relevance(item.title + ' ' + (item.description ?? ''), config.keywords);
        const publishedAt = item.reviewDate ? new Date(item.reviewDate) : null;
        if (!related.relevant || !publishedAt || Number.isNaN(publishedAt.getTime())) continue;
        const primary = item.files?.find((file) => file.isPrimary);
        const format = FORMAT[primary?.extension.replace(/^\./, '').toUpperCase() ?? ''];
        const downloadable = !!verifiedPublisher && item.accessPolicy === 'OPEN' && item.licence?.open && item.licence.canDownload &&
          item.currentUserAccess?.canDownload !== false;
        let download: string | undefined;
        if (downloadable && format && item.fileURL) {
          try { download = assertAllowedUrl(item.fileURL, ctx.source.allowedHosts).href; }
          catch { /* Keep the public record available for human review. */ }
        }
        output.push({
          externalId: item.id, title: item.title, organization: publisher,
          url: download ?? base + '/datasets/' + encodeURIComponent(item.id),
          fileType: format ?? 'DATASET', publishedAt, publicationYear: publishedAt.getUTCFullYear(),
          contentVersion: hash(JSON.stringify([item.lastUpdatedAt, item.fileURL, primary?.id])),
          relevance: related.categories, payload: download,
          note: verifiedPublisher ? undefined : 'Catalogue attribution only. Verify the original publisher and release before using this dataset.',
        });
      }
      if (response.datasets.length < 50 || page * 50 >= response.total) break;
    }
    return output;
  },
  async extract(ctx, config, publication) {
    const download = typeof publication.payload === 'string' ? publication.payload : null;
    if (!download) return { records: [], candidates: [], needsReview: publication.note ?? 'Inspect the catalogue record for access terms and source context.', notes: [] };
    if (publication.fileType === 'PDF') return pdfExtraction(ctx, download, config.maxCandidates);
    const mapping = config.mappings[publication.externalId];
    if (!mapping || !(await ctx.robotsAllow(download))) {
      return { records: [], candidates: [], needsReview: 'Review the source metadata and configure an approved table mapping.', notes: [] };
    }
    if (publication.fileType !== 'CSV' && publication.fileType !== 'EXCEL') {
      return { records: [], candidates: [], needsReview: 'This file format requires manual review.', notes: [] };
    }
    const result = await tableExtraction(ctx, publication, mapping, await ctx.fetch(download), publication.fileType);
    return { ...result, records: result.records.map((record) => ({ ...record, methodologyFromPublisher: false })) };
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CONNECTORS: Record<StatisticConnector, Connector<any>> = {
  UGANDA_OPEN_DATA: ugandaOpenData,
  SDMX_API: sdmx,
  KNOEMA_CATALOGUE: knoema,
  WORDPRESS_MEDIA: wordpress,
  CKAN_API: ckan,
  CSV_FILE: csvFile,
  EXCEL_FILE: excelFile,
  PDF_FILE: pdfFile,
};

/** Checks a source's settings against its connector; returns a readable error or the parsed config. */
export function parseSourceConfig(connector: StatisticConnector, config: unknown) {
  return CONNECTORS[connector].config.safeParse(config ?? {});
}
