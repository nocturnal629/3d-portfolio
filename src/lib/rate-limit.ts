import { incrementWithExpiry, isRedisConfigured } from '@/lib/redis';

/** Per-IP request limiter.
 *
 *  This exists because every visitor shares one CloudIQ API key, and CloudIQ
 *  caps that key at 10 requests/minute and 200/day across the entire site.
 *  Without a limit here, one visitor holding down Enter would exhaust the
 *  day's budget for everybody.
 *
 *  When Upstash Redis is configured (see lib/redis.ts), `rateLimit()` uses a
 *  fixed window shared by every instance. Otherwise — or if Redis is
 *  unreachable — it falls back to the in-memory sliding window below, which
 *  is per-instance and resets on cold start: a speed bump, not a guarantee. */
interface Window {
  hits: number[];
  /** Epoch ms of the last hit, used to evict idle entries. */
  seen: number;
}

const buckets = new Map<string, Window>();

const MAX_TRACKED_IPS = 5_000;
const EVICT_AFTER_MS = 60 * 60 * 1000;

function evictStale(now: number) {
  for (const [key, window] of buckets) {
    if (now - window.seen > EVICT_AFTER_MS) buckets.delete(key);
  }
  // Hard ceiling in case a flood of unique IPs outpaces the age-based sweep.
  if (buckets.size > MAX_TRACKED_IPS) {
    const overflow = buckets.size - MAX_TRACKED_IPS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      if (++removed >= overflow) break;
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the oldest hit in the window expires. */
  retryAfter: number;
}

export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  evictStale(now);

  const window = buckets.get(key) ?? { hits: [], seen: now };
  window.hits = window.hits.filter((at) => now - at < windowMs);
  window.seen = now;

  if (window.hits.length >= limit) {
    buckets.set(key, window);
    const oldest = window.hits[0];
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)) };
  }

  window.hits.push(now);
  buckets.set(key, window);
  return { allowed: true, retryAfter: 0 };
}

/** Shared limiter: Redis fixed window when configured, else in-memory.
 *  Redis failures fail over to memory rather than open, so an outage
 *  degrades the limit instead of removing it. */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  if (!isRedisConfigured()) return checkRateLimit(key, limit, windowMs);

  const now = Date.now();
  const windowIndex = Math.floor(now / windowMs);
  try {
    const count = await incrementWithExpiry(`rl:${key}:${windowIndex}`, windowMs);
    if (count <= limit) return { allowed: true, retryAfter: 0 };
    const windowEnd = (windowIndex + 1) * windowMs;
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((windowEnd - now) / 1000)) };
  } catch (error) {
    console.error('[rate-limit] Redis unavailable, using in-memory limiter:', error);
    return checkRateLimit(key, limit, windowMs);
  }
}

/** Best-effort client IP. Vercel sets `x-forwarded-for`; the leftmost entry is
 *  the original client. Falls back to a shared bucket so a missing header
 *  degrades to a global limit rather than to no limit at all. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first || request.headers.get('x-real-ip') || 'unknown';
}
