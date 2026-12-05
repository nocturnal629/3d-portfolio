import { NextResponse } from 'next/server';
import { issueRunToken } from '@/lib/leaderboard-security';
import { clientIp, rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PER_IP_LIMIT = 20;
const PER_IP_WINDOW_MS = 60_000;

export async function POST(request: Request) {
  const limit = await rateLimit(`lb-session:${clientIp(request)}`, PER_IP_LIMIT, PER_IP_WINDOW_MS);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many game sessions started. Try again in a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  return NextResponse.json({ token: issueRunToken() });
}
