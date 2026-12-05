import { BlobPreconditionFailedError, get, list, put } from '@vercel/blob';
import { NextResponse } from 'next/server';
import {
  MAX_NAME_LENGTH,
  consumeRunId,
  isCleanName,
  validateScorePlausibility,
  verifyRunToken,
} from '@/lib/leaderboard-security';
import { clientIp, rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const TOP_N = 20;
const BLOB_PREFIX = 'leaderboard/';
const TOP_BLOB_PATH = `${BLOB_PREFIX}top.json`;

// Per-IP budget, mirroring ideas/route.ts: a best-effort, per-instance speed
// bump so one visitor cannot flood the Blob store with submissions.
const PER_IP_LIMIT = 6;
const PER_IP_WINDOW_MS = 60_000;

// Short module-level cache so opening the panel (or a quick re-open after a
// submit) does not re-fetch top.json on every request.
const CACHE_TTL_MS = 15_000;

export interface LeaderboardEntry {
  name: string;
  score: number;
  createdAt: string;
}

// Hardcoded baseline entry, always merged in at read time. The deployed-only
// BLOB_READ_WRITE_TOKEN means we cannot reliably seed a permanent blob from
// local dev, so this constant guarantees the seed always appears regardless of
// deploy/token state. Real submissions are sorted alongside it.
const BASELINE_ENTRIES: LeaderboardEntry[] = [
  { name: 'Nyx', score: 1560, createdAt: '2024-01-01T00:00:00.000Z' },
];

let cache: { at: number; entries: LeaderboardEntry[] } | null = null;

function sortAndTrim(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => b.score - a.score || a.createdAt.localeCompare(b.createdAt))
    .slice(0, TOP_N);
}

function isValidEntry(value: unknown): value is LeaderboardEntry {
  if (typeof value !== 'object' || value === null) return false;
  const parsed = value as Partial<LeaderboardEntry>;
  return (
    typeof parsed.name === 'string' &&
    typeof parsed.score === 'number' &&
    Number.isFinite(parsed.score) &&
    typeof parsed.createdAt === 'string'
  );
}

/** One-time migration helper for legacy per-score blobs under `leaderboard/`. */
async function readLegacyEntries(token: string): Promise<LeaderboardEntry[]> {
  const submitted: LeaderboardEntry[] = [];
  let cursor: string | undefined;
  do {
    const result = await list({ prefix: BLOB_PREFIX, token, cursor, limit: 1000 });
    const fetched = await Promise.all(
      result.blobs
        .filter((blob) => blob.pathname !== TOP_BLOB_PATH)
        .map(async (blob) => {
          try {
            const res = await get(blob.pathname, { access: 'private', token });
            if (!res || res.statusCode !== 200) return null;
            const parsed = (await new Response(res.stream).json()) as unknown;
            return isValidEntry(parsed) ? parsed : null;
          } catch {
            return null;
          }
        }),
    );
    for (const entry of fetched) {
      if (entry) submitted.push(entry);
    }
    cursor = result.hasMore ? result.cursor : undefined;
  } while (cursor);
  return submitted;
}

interface TopBoardRead {
  entries: LeaderboardEntry[];
  etag?: string;
}

async function readTopBoard(token: string): Promise<TopBoardRead> {
  const res = await get(TOP_BLOB_PATH, { access: 'private', token, useCache: false });
  if (res && res.statusCode === 200) {
    const parsed = (await new Response(res.stream).json()) as unknown;
    const rawEntries = Array.isArray(parsed) ? parsed.filter(isValidEntry) : [];
    return { entries: sortAndTrim([...BASELINE_ENTRIES, ...rawEntries]), etag: res.blob.etag };
  }

  // Fallback for stores that still only have legacy individual score blobs.
  const legacy = await readLegacyEntries(token);
  return { entries: sortAndTrim([...BASELINE_ENTRIES, ...legacy]) };
}

/** Reads the top-20 board from `leaderboard/top.json` and merges the baseline.
 *  Degrades gracefully to just the baseline if storage is unavailable. */
async function readLeaderboard(): Promise<LeaderboardEntry[]> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return sortAndTrim(BASELINE_ENTRIES);

  try {
    const { entries } = await readTopBoard(token);
    return entries;
  } catch (error) {
    console.error('Failed to read leaderboard:', error);
    return sortAndTrim(BASELINE_ENTRIES);
  }
}

export async function GET() {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) {
    return NextResponse.json({ entries: cache.entries });
  }

  const entries = await readLeaderboard();
  cache = { at: now, entries };
  return NextResponse.json({ entries });
}

export async function POST(request: Request) {
  const limit = await rateLimit(`leaderboard:${clientIp(request)}`, PER_IP_LIMIT, PER_IP_WINDOW_MS);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many submissions. Please try again in a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const { name, score, token: runToken } = (body ?? {}) as Record<string, unknown>;

  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (trimmedName.length > MAX_NAME_LENGTH) {
    return NextResponse.json(
      { error: `Name must be under ${MAX_NAME_LENGTH} characters.` },
      { status: 400 },
    );
  }
  if (!isCleanName(trimmedName)) {
    return NextResponse.json({ error: 'Please choose a different name.' }, { status: 400 });
  }

  const verified = verifyRunToken(runToken);
  if (!verified.ok) {
    return NextResponse.json({ error: verified.error }, { status: 403 });
  }

  const plausible = validateScorePlausibility(score, verified.payload.issuedAt);
  if (!plausible.ok) {
    return NextResponse.json({ error: plausible.error }, { status: 400 });
  }

  const unused = await consumeRunId(verified.payload.runId);
  if (!unused) {
    return NextResponse.json(
      { error: 'This run has already been submitted.' },
      { status: 409 },
    );
  }

  const entry: LeaderboardEntry = {
    name: trimmedName || 'Anonymous',
    score: plausible.score,
    createdAt: new Date().toISOString(),
  };

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!blobToken) {
    return NextResponse.json(
      { error: 'Leaderboard storage is not configured.' },
      { status: 503 },
    );
  }

  let madeBoard = false;
  try {
    // Optimistic concurrency: retry once if another player updated top.json
    // between our read and write.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { entries, etag } = await readTopBoard(blobToken);
      const lowest = entries[entries.length - 1]?.score ?? 0;
      if (entries.length >= TOP_N && entry.score <= lowest) {
        madeBoard = false;
        break;
      }

      const next = sortAndTrim([...entries, entry]);
      madeBoard = true;
      try {
        await put(TOP_BLOB_PATH, JSON.stringify(next, null, 2), {
          access: 'private',
          addRandomSuffix: false,
          allowOverwrite: true,
          ...(etag ? { ifMatch: etag } : {}),
          contentType: 'application/json',
          token: blobToken,
        });
        break;
      } catch (err) {
        if (err instanceof BlobPreconditionFailedError && attempt === 0) continue;
        throw err;
      }
    }
  } catch (error) {
    console.error('Failed to save leaderboard score:', error);
    return NextResponse.json(
      { error: 'Could not save your score right now. Please try again later.' },
      { status: 500 },
    );
  }

  if (madeBoard) {
    cache = null;
  }

  return NextResponse.json({ success: true, madeBoard });
}
