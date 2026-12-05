import { describe, expect, it } from 'vitest';
import { MAX_ASSISTANT_LENGTH, trimHistory, validateChatRequest } from '@/lib/chat-validation';

describe('validateChatRequest', () => {
  it('accepts a valid ask conversation', () => {
    const res = validateChatRequest({
      mode: 'ask',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello!' },
        { role: 'user', content: 'Projects?' },
      ],
    });
    expect(res.ok).toBe(true);
  });

  it('rejects oversized earlier user messages', () => {
    const res = validateChatRequest({
      mode: 'ask',
      messages: [
        { role: 'user', content: 'x'.repeat(1001) },
        { role: 'assistant', content: 'ok' },
        { role: 'user', content: 'Hi' },
      ],
    });
    expect(res.ok).toBe(false);
  });

  it('rejects oversized assistant messages', () => {
    const res = validateChatRequest({
      mode: 'ask',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'x'.repeat(MAX_ASSISTANT_LENGTH + 1) },
        { role: 'user', content: 'Again' },
      ],
    });
    expect(res.ok).toBe(false);
  });

  it('rejects non-alternating roles', () => {
    const res = validateChatRequest({
      messages: [
        { role: 'user', content: 'One' },
        { role: 'user', content: 'Two' },
      ],
    });
    expect(res.ok).toBe(false);
  });
});

describe('trimHistory', () => {
  it('drops oldest turns to satisfy char budget while starting with user', () => {
    const history = trimHistory(
      [
        { role: 'user', content: 'a'.repeat(50) },
        { role: 'assistant', content: 'b'.repeat(50) },
        { role: 'user', content: 'c'.repeat(20) },
      ],
      8,
      60,
    );
    expect(history).toEqual([{ role: 'user', content: 'c'.repeat(20) }]);
  });
});
