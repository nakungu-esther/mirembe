/**
 * Fetching for statistics ingestion. Every request: https only, to a host the source allows, with a
 * timeout, a size limit, Mirembe's user agent, and redirects re-checked hop by hop. Robots rules
 * are honoured for crawled pages and documents (documented APIs are fetched as documented).
 */
import { env } from '../../config/env.js';

export class SourceFetchError extends Error {
  constructor(message: string, readonly status?: number, readonly retryable = true) {
    super(message);
    this.name = 'SourceFetchError';
  }
}

export interface FetchedResource {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
  etag: string | null;
  lastModified: string | null;
  headers: Headers;
}
export interface FetchOptions { accept?: string; maxBytes?: number; timeoutMs?: number }
export type Fetcher = (url: string, opts?: FetchOptions) => Promise<FetchedResource>;

/** Swappable in tests, so no test ever reaches a real publisher. */
export const ingestionDeps: { fetch: typeof globalThis.fetch } = { fetch: (...args) => globalThis.fetch(...args) };

export const hostAllowed = (host: string, allowed: string[]) => {
  const h = host.toLowerCase();
  return allowed.some((a) => h === a.toLowerCase() || h.endsWith(`.${a.toLowerCase()}`));
};

export function assertAllowedUrl(raw: string, allowedHosts: string[]): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SourceFetchError(`Not a valid address: ${raw}`, undefined, false);
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new SourceFetchError(`Only https addresses are read (${url.href})`, undefined, false);
  if (!hostAllowed(url.hostname, allowedHosts)) {
    throw new SourceFetchError(`${url.hostname} is not one of this source's allowed hosts`, undefined, false);
  }
  return url;
}

const MAX_REDIRECTS = 5;

export function createFetcher(allowedHosts: string[]): Fetcher {
  return async (raw, opts = {}) => {
    const maxBytes = opts.maxBytes ?? env.STATISTICS_MAX_DOWNLOAD_BYTES;
    let url = assertAllowedUrl(raw, allowedHosts);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000);
      let res: Response;
      try {
        res = await ingestionDeps.fetch(url.href, {
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': env.STATISTICS_USER_AGENT, Accept: opts.accept ?? '*/*' },
        });
      } catch (err) {
        clearTimeout(timer);
        const reason = (err as Error).name === 'AbortError' ? 'timed out' : (err as Error).message;
        throw new SourceFetchError(`Could not reach ${url.hostname}: ${reason}`);
      }
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        clearTimeout(timer);
        // Each hop is checked again: a redirect to another host is refused.
        url = assertAllowedUrl(new URL(res.headers.get('location')!, url).href, allowedHosts);
        continue;
      }
      try {
        if (!res.ok) {
          // 4xx (other than rate limiting) will not fix itself; 5xx and 429 are retried later.
          const retryable = res.status >= 500 || res.status === 429;
          throw new SourceFetchError(`${url.hostname} answered ${res.status} for ${url.pathname}`, res.status, retryable);
        }
        const declared = Number(res.headers.get('content-length') ?? 0);
        if (declared > maxBytes) throw new SourceFetchError(`${url.pathname} is larger than the ${Math.round(maxBytes / 1048576)} MB limit`, res.status, false);
        const chunks: Buffer[] = [];
        let size = 0;
        if (res.body) {
          for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
            size += chunk.byteLength;
            if (size > maxBytes) {
              controller.abort();
              throw new SourceFetchError(`${url.pathname} is larger than the ${Math.round(maxBytes / 1048576)} MB limit`, res.status, false);
            }
            chunks.push(Buffer.from(chunk));
          }
        }
        return {
          url: url.href,
          status: res.status,
          contentType: (res.headers.get('content-type') ?? '').toLowerCase(),
          body: Buffer.concat(chunks),
          etag: res.headers.get('etag'),
          lastModified: res.headers.get('last-modified'),
          headers: res.headers,
        };
      } finally {
        clearTimeout(timer);
      }
    }
    throw new SourceFetchError(`Too many redirects from ${raw}`, undefined, false);
  };
}

/** Parses JSON, refusing HTML (a firewall or error page is never read as data). */
export function readJson<T>(r: FetchedResource): T {
  if (r.contentType.includes('text/html')) {
    throw new SourceFetchError(`${new URL(r.url).hostname} returned a web page instead of data (possibly blocked)`, r.status);
  }
  try {
    return JSON.parse(r.body.toString('utf8')) as T;
  } catch {
    throw new SourceFetchError(`${new URL(r.url).hostname} returned data that is not valid JSON`, r.status, false);
  }
}

// ---------------------------------------------------------------- robots.txt

interface RobotRule { allow: boolean; pattern: string }

/** Rules for our agent (or "*") from a robots.txt body. */
export function parseRobots(body: string, agent = 'mirembestatisticsbot'): RobotRule[] {
  const groups: { agents: string[]; rules: RobotRule[] }[] = [];
  let current: { agents: string[]; rules: RobotRule[] } | null = null;
  let lastWasAgent = false;
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && current) {
      lastWasAgent = false;
      if (value) current.rules.push({ allow: key === 'allow', pattern: value });
    } else {
      lastWasAgent = false;
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
}

const toRegex = (pattern: string) =>
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);

/** Longest matching rule wins; on a tie, allow wins (as major crawlers do). */
export function robotsAllow(rules: RobotRule[], pathAndQuery: string): boolean {
  let best: RobotRule | null = null;
  for (const r of rules) {
    if (!toRegex(r.pattern).test(pathAndQuery)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

/** Per-run cache of robots rules by origin. */
export function createRobotsChecker(fetcher: Fetcher) {
  const cache = new Map<string, RobotRule[] | 'deny'>();
  return async (raw: string): Promise<boolean> => {
    const url = new URL(raw);
    if (!cache.has(url.origin)) {
      try {
        const r = await fetcher(`${url.origin}/robots.txt`, { maxBytes: 512 * 1024, timeoutMs: 20_000 });
        cache.set(url.origin, parseRobots(r.body.toString('utf8')));
      } catch (err) {
        if (!(err instanceof SourceFetchError) || err.retryable) throw err;
        // A missing policy differs from a forbidden policy. Fail closed if permission is unclear.
        cache.set(url.origin, err.status === 404 || err.status === 410 ? [] : 'deny');
      }
    }
    const rules = cache.get(url.origin)!;
    return rules !== 'deny' && robotsAllow(rules, url.pathname + url.search);
  };
}
