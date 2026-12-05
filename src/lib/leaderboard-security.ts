import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isRedisConfigured, redisPipeline } from '@/lib/redis';

/** Leaderboard anti-abuse helpers:
 *  - Signed, one-time game run tokens so scores cannot be POSTed without
 *    actually starting a run and waiting a believable amount of time.
 *  - Score plausibility bounds (points are multiples of 10).
 *  - Display-name profanity/slur filter.
 *
 *  Kept free of Next.js imports so it can be unit-tested directly. */

export const MAX_NAME_LENGTH = 9;
export const MAX_SCORE = 1_000_000;
export const SCORE_STEP = 10;
export const MIN_RUN_MS_PER_KILL = 100;
export const MIN_RUN_MS_NONZERO = 1_500;
export const MAX_RUN_AGE_MS = 2 * 60 * 60 * 1000;

const USED_TOKEN_TTL_SECONDS = Math.ceil(MAX_RUN_AGE_MS / 1000);
const MAX_IN_MEMORY_TOKENS = 5_000;
const usedTokensMemory = new Map<string, number>();

export interface RunTokenPayload {
  runId: string;
  issuedAt: number;
}

function getSecret(): string {
  return (
    process.env.LEADERBOARD_SECRET ||
    process.env.BLOB_READ_WRITE_TOKEN ||
    process.env.CLOUDIQ_API_KEY ||
    'dev-only-leaderboard-secret'
  );
}

function sign(data: string, secret = getSecret()): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function issueRunToken(now = Date.now(), secret = getSecret()): string {
  const payload: RunTokenPayload = { runId: randomUUID(), issuedAt: now };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = sign(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifyRunToken(
  token: unknown,
  now = Date.now(),
  secret = getSecret(),
): { ok: true; payload: RunTokenPayload } | { ok: false; error: string } {
  if (typeof token !== 'string' || !token.includes('.')) {
    return { ok: false, error: 'Missing or invalid game session token.' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, error: 'Invalid game session token format.' };
  }

  const [encoded, providedSig] = parts;
  const expectedSig = sign(encoded, secret);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, error: 'Invalid game session signature.' };
  }

  let parsed: Partial<RunTokenPayload>;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<RunTokenPayload>;
  } catch {
    return { ok: false, error: 'Malformed game session token.' };
  }

  if (
    typeof parsed.runId !== 'string' ||
    !parsed.runId ||
    typeof parsed.issuedAt !== 'number' ||
    !Number.isFinite(parsed.issuedAt)
  ) {
    return { ok: false, error: 'Malformed game session payload.' };
  }

  const age = now - parsed.issuedAt;
  if (age < 0 || age > MAX_RUN_AGE_MS) {
    return { ok: false, error: 'Game session expired. Start a new run to submit.' };
  }

  return { ok: true, payload: { runId: parsed.runId, issuedAt: parsed.issuedAt } };
}

/** Marks a runId as consumed. Returns false if it was already used. */
export async function consumeRunId(runId: string, now = Date.now()): Promise<boolean> {
  if (isRedisConfigured()) {
    try {
      const [result] = await redisPipeline([
        ['SET', `lb:run:${runId}`, 1, 'EX', USED_TOKEN_TTL_SECONDS, 'NX'],
      ]);
      return result === 'OK';
    } catch (error) {
      console.error('[leaderboard] Redis unavailable for run token check, falling back to memory:', error);
    }
  }

  for (const [id, expiresAt] of usedTokensMemory) {
    if (expiresAt <= now) usedTokensMemory.delete(id);
  }
  if (usedTokensMemory.has(runId)) return false;

  if (usedTokensMemory.size >= MAX_IN_MEMORY_TOKENS) {
    const firstKey = usedTokensMemory.keys().next().value;
    if (firstKey) usedTokensMemory.delete(firstKey);
  }
  usedTokensMemory.set(runId, now + MAX_RUN_AGE_MS);
  return true;
}

export function resetRunIdMemory(): void {
  usedTokensMemory.clear();
}

export function validateScorePlausibility(
  score: unknown,
  issuedAt: number,
  now = Date.now(),
): { ok: true; score: number } | { ok: false; error: string } {
  if (
    typeof score !== 'number' ||
    !Number.isInteger(score) ||
    score < 0 ||
    score > MAX_SCORE ||
    score % SCORE_STEP !== 0
  ) {
    return { ok: false, error: 'Score must be a valid non-negative multiple of 10 within range.' };
  }

  if (score > 0) {
    const elapsed = now - issuedAt;
    const minRequired = Math.max(MIN_RUN_MS_NONZERO, (score / SCORE_STEP) * MIN_RUN_MS_PER_KILL);
    if (elapsed < minRequired) {
      return { ok: false, error: 'Score could not be verified for the run duration.' };
    }
  }

  return { ok: true, score };
}

const BLOCKED_TERMS = [
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'dick',
  'cock',
  'pussy',
  'whore',
  'slut',
  'fag',
  'faggot',
  'nigger',
  'nigga',
  'chink',
  'spic',
  'kike',
  'tranny',
  'retard',
  'rape',
  'nazi',
  'hitler',
  'porn',
  'asshole',
];

function normalizeForFilter(input: string): string {
  return input
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/[^a-z]/g, '');
}

export function isCleanName(name: string): boolean {
  if (!name) return true;
  const normalized = normalizeForFilter(name);
  if (!normalized) return true;
  return !BLOCKED_TERMS.some((term) => normalized.includes(term));
}
