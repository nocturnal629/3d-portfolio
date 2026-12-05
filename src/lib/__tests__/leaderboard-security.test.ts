import { beforeEach, describe, expect, it } from 'vitest';
import {
  consumeRunId,
  isCleanName,
  issueRunToken,
  resetRunIdMemory,
  validateScorePlausibility,
  verifyRunToken,
} from '@/lib/leaderboard-security';

describe('run tokens', () => {
  beforeEach(() => {
    resetRunIdMemory();
  });

  it('issues and verifies a valid token', () => {
    const now = 1_700_000_000_000;
    const token = issueRunToken(now, 'test-secret');
    const verified = verifyRunToken(token, now + 5_000, 'test-secret');
    expect(verified.ok).toBe(true);
  });

  it('rejects tampered tokens', () => {
    const token = issueRunToken(1_700_000_000_000, 'test-secret');
    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifyRunToken(tampered, 1_700_000_001_000, 'test-secret').ok).toBe(false);
  });

  it('rejects replayed runIds', async () => {
    expect(await consumeRunId('run-1')).toBe(true);
    expect(await consumeRunId('run-1')).toBe(false);
  });
});

describe('validateScorePlausibility', () => {
  it('rejects impossible scores for elapsed time', () => {
    const start = 1_000_000;
    expect(validateScorePlausibility(5000, start, start + 1_000).ok).toBe(false);
    expect(validateScorePlausibility(15, start, start + 10_000).ok).toBe(false);
    expect(validateScorePlausibility(500, start, start + 10_000).ok).toBe(true);
  });
});

describe('isCleanName', () => {
  it('allows normal handles and blocks obfuscated profanity', () => {
    expect(isCleanName('Nyx')).toBe(true);
    expect(isCleanName('ALD-629')).toBe(true);
    expect(isCleanName('f4gg0t')).toBe(false);
    expect(isCleanName('sh1t')).toBe(false);
  });
});
