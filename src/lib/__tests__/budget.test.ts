import { beforeEach, describe, expect, it } from 'vitest';
import { consumeDailyBudget, resetBudgetMemory, utcDay } from '@/lib/budget';

describe('consumeDailyBudget', () => {
  beforeEach(() => {
    resetBudgetMemory();
  });

  it('enforces the daily limit and resets on the next UTC day', async () => {
    const day1 = Date.UTC(2026, 0, 1, 12, 0, 0);
    const day2 = Date.UTC(2026, 0, 2, 0, 0, 1);

    expect((await consumeDailyBudget('nova', 2, day1)).allowed).toBe(true);
    expect((await consumeDailyBudget('nova', 2, day1)).allowed).toBe(true);
    const blocked = await consumeDailyBudget('nova', 2, day1);
    expect(blocked.allowed).toBe(false);
    expect(blocked.resetsIn).toBe(12 * 60 * 60);

    const nextDay = await consumeDailyBudget('nova', 2, day2);
    expect(nextDay.allowed).toBe(true);
    expect(utcDay(day2)).toBe('2026-01-02');
  });
});
