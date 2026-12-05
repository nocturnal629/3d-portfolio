import { describe, expect, it } from 'vitest';
import { checkRateLimit, clientIp } from '@/lib/rate-limit';

describe('checkRateLimit', () => {
  it('allows up to the limit and blocks the next hit', () => {
    const key = `test-rl-${Date.now()}-${Math.random()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);

    const blocked = checkRateLimit(key, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThanOrEqual(1);
  });
});

describe('clientIp', () => {
  it('uses the leftmost x-forwarded-for address', () => {
    const req = new Request('https://example.com', {
      headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
    });
    expect(clientIp(req)).toBe('203.0.113.5');
  });

  it('falls back to x-real-ip then unknown', () => {
    const realIpReq = new Request('https://example.com', {
      headers: { 'x-real-ip': '198.51.100.7' },
    });
    expect(clientIp(realIpReq)).toBe('198.51.100.7');
    expect(clientIp(new Request('https://example.com'))).toBe('unknown');
  });
});
