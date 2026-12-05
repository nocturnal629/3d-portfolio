import { incrementWithExpiry, isRedisConfigured } from '@/lib/redis';

/** Site-wide daily budget for NOVA.
 *
 *  CloudIQ allows this deployment's single key 200 chat requests per day,
 *  shared by every visitor. Once that is spent, every question fails with an
 *  upstream 429 until the gateway resets. Counting requests here lets the
 *  site stop slightly *before* that point and tell visitors plainly that
 *  NOVA is resting until tomorrow, instead of returning errors.
 *
 *  Days are UTC. With Upstash configured the count is shared across all
 *  instances; without it the count is per-instance, so the real total can
 *  exceed the budget — CloudIQ's own limit remains the hard ceiling. */

const DAY_MS = 24 * 60 * 60 * 1000;
/** A little under CloudIQ's 200/day, leaving headroom for evals and tests. */
const DEFAULT_DAILY_BUDGET = 190;

const memory = new Map<string, number>();

export interface BudgetResult {
  allowed: boolean;
  used: number;
  limit: number;
  /** Seconds until the budget resets at the next UTC midnight. */
  resetsIn: number;
}

export function dailyBudgetLimit(): number {
  const raw = Number(process.env.NOVA_DAILY_BUDGET);
  return Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_DAILY_BUDGET;
}

/** `YYYY-MM-DD` in UTC. Exported for tests. */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function secondsUntilUtcMidnight(now: number): number {
  const next = Math.floor(now / DAY_MS + 1) * DAY_MS;
  return Math.max(1, Math.ceil((next - now) / 1000));
}

function consumeInMemory(key: string): number {
  // Drop counters from previous days so the map never grows.
  for (const existing of memory.keys()) {
    if (!existing.endsWith(key.slice(-10))) memory.delete(existing);
  }
  const used = (memory.get(key) ?? 0) + 1;
  memory.set(key, used);
  return used;
}

/** Counts one request against today's budget and reports whether it fits.
 *  Requests over the limit are still counted, which is harmless: nothing
 *  further is spent upstream once the limit is reached. */
export async function consumeDailyBudget(
  name: string,
  limit = dailyBudgetLimit(),
  now = Date.now(),
): Promise<BudgetResult> {
  const key = `budget:${name}:${utcDay(now)}`;
  let used: number;

  if (isRedisConfigured()) {
    try {
      // Two days of TTL, so the key outlives its own day in every timezone.
      used = await incrementWithExpiry(key, 2 * DAY_MS);
    } catch (error) {
      console.error('[budget] Redis unavailable, using in-memory counter:', error);
      used = consumeInMemory(key);
    }
  } else {
    used = consumeInMemory(key);
  }

  return { allowed: used <= limit, used, limit, resetsIn: secondsUntilUtcMidnight(now) };
}

/** Test hook: forget all in-memory counts. */
export function resetBudgetMemory(): void {
  memory.clear();
}
