/**
 * SEC HTTP client for the filing-diff pipeline.
 *
 * Centralizes the three rules every SEC HTTP caller in this codebase has to
 * follow: a real `User-Agent` (read from `SEC_USER_AGENT`, fail loudly if
 * missing — never default), a 10 req/s token bucket shared across the whole
 * process, and bounded exponential-backoff retries on the standard set of
 * retryable statuses (429 / 5xx).
 *
 * No LLM. No production runtime. Used only by `scripts/filings/*.ts`.
 */

const RATE_LIMIT_PER_SECOND = 10;

export class TokenBucket {
  private tokens: number;
  private lastRefill: number;

  constructor(
    private readonly rate: number,
    private readonly capacity: number,
  ) {
    this.tokens = capacity;
    this.lastRefill = Date.now();
  }

  async take(): Promise<void> {
    while (true) {
      const now = Date.now();
      const elapsedSec = (now - this.lastRefill) / 1000;
      this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.rate);
      this.lastRefill = now;
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return;
      }
      const waitMs = Math.max(10, Math.ceil(((1 - this.tokens) / this.rate) * 1000));
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

const sharedBucket = new TokenBucket(RATE_LIMIT_PER_SECOND, RATE_LIMIT_PER_SECOND);

export function requireSecUserAgent(): string {
  const ua = process.env.SEC_USER_AGENT?.trim();
  if (!ua) {
    throw new Error(
      'SEC_USER_AGENT env var is required. SEC requires a real contact in the UA, ' +
        'e.g. SEC_USER_AGENT="DataDogs Filing Diff <you@example.com>".',
    );
  }
  return ua;
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

type SecFetchOptions = {
  accept?: string;
  maxAttempts?: number;
  bucket?: TokenBucket;
  signal?: AbortSignal;
};

function backoffMs(attempt: number): number {
  const base = 750 * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(base + jitter, 10_000);
}

export async function secFetch(url: string, opts: SecFetchOptions = {}): Promise<Response> {
  const bucket = opts.bucket ?? sharedBucket;
  const maxAttempts = opts.maxAttempts ?? 4;
  const ua = requireSecUserAgent();

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await bucket.take();
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': ua,
          Accept: opts.accept ?? 'application/json',
        },
        signal: opts.signal,
      });
      if (res.ok) {
        return res;
      }
      if (RETRYABLE_STATUS.has(res.status) && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, backoffMs(attempt)));
        continue;
      }
      const body = await res.text().catch(() => '');
      throw new Error(`SEC ${url} failed: ${res.status} ${res.statusText} ${body.slice(0, 200)}`);
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, backoffMs(attempt)));
        continue;
      }
      throw err;
    }
  }
  throw lastError ?? new Error('SEC fetch failed without recorded error');
}

export async function secFetchJson<T>(url: string, opts: SecFetchOptions = {}): Promise<T> {
  const res = await secFetch(url, { accept: 'application/json', ...opts });
  return (await res.json()) as T;
}

export async function secFetchText(url: string, opts: SecFetchOptions = {}): Promise<string> {
  const res = await secFetch(url, { accept: 'text/html, application/xhtml+xml, */*', ...opts });
  return res.text();
}
