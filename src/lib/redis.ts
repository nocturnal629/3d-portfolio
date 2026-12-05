/** Minimal Upstash Redis REST client — just enough for counters.
 *
 *  Talking to the REST API with `fetch` rather than pulling in
 *  `@upstash/redis` keeps the serverless bundle small and adds no dependency.
 *  Both the Upstash-native variable names and the ones Vercel's Marketplace
 *  integration injects (`KV_REST_API_*`) are accepted.
 *
 *  Everything here is optional: when no Redis is configured, callers fall
 *  back to per-instance in-memory state. */

const TIMEOUT_MS = 2_000;

function config(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

export function isRedisConfigured(): boolean {
  return config() !== null;
}

type Command = (string | number)[];

/** Runs commands in one round trip and returns each command's result.
 *  Throws on any transport or command error so callers can fall back. */
export async function redisPipeline(commands: Command[]): Promise<unknown[]> {
  const cfg = config();
  if (!cfg) throw new Error('Redis is not configured.');

  const response = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands.map((command) => command.map(String))),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Redis responded ${response.status}.`);

  const results = (await response.json()) as { result?: unknown; error?: string }[];
  return results.map((entry) => {
    if (entry.error) throw new Error(`Redis error: ${entry.error}`);
    return entry.result;
  });
}

/** Increments a counter that expires `ttlMs` after it was first created and
 *  returns the new value. `SET NX` before `INCR` sets the expiry exactly once,
 *  without needing Redis 7's `EXPIRE ... NX`. */
export async function incrementWithExpiry(key: string, ttlMs: number): Promise<number> {
  const [, count] = await redisPipeline([
    ['SET', key, 0, 'PX', ttlMs, 'NX'],
    ['INCR', key],
  ]);
  return Number(count);
}
