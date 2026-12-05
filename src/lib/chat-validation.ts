import type { ChatMessage, ChatMode } from '@/types';

/** Request validation for /api/chat, kept free of Next.js imports so it can
 *  be unit-tested directly.
 *
 *  Every message in the history is checked, not just the newest one. The
 *  browser only ever sends what it rendered, but anyone can call the route
 *  directly, and unchecked earlier turns would let a caller stuff the prompt
 *  and burn the site's shared CloudIQ budget on huge requests. */

/** Cap on the newest user message, per mode. Fit mode takes pasted job
 *  descriptions, so it gets far more room. */
export const MAX_MESSAGE_LENGTH: Record<ChatMode, number> = { ask: 1_000, fit: 8_000 };

/** Model replies are budgeted at up to ~1100 tokens, so this comfortably
 *  covers any genuine assistant turn the client echoes back. */
export const MAX_ASSISTANT_LENGTH = 6_000;

/** Raw array ceiling. The client keeps the full transcript, so this is
 *  generous; it exists to reject absurd payloads before any other work. */
export const MAX_RAW_MESSAGES = 60;

/** Only the most recent turns are forwarded. The system prompt already
 *  carries the full record, so long histories add cost without adding
 *  grounding, and they crowd it out in smaller context windows. */
export const MAX_HISTORY_MESSAGES = 8;

/** Total characters of history forwarded upstream, per mode. When a long
 *  conversation exceeds this, the oldest turns are dropped rather than the
 *  request rejected, so a genuine visitor never hits an error. */
export const MAX_HISTORY_CHARS: Record<ChatMode, number> = { ask: 8_000, fit: 20_000 };

export type ChatValidation =
  | { ok: true; mode: ChatMode; history: ChatMessage[]; question: string }
  | { ok: false; error: string };

function isChatMessage(value: unknown): value is ChatMessage {
  if (typeof value !== 'object' || value === null) return false;
  const { role, content } = value as Record<string, unknown>;
  return (role === 'user' || role === 'assistant') && typeof content === 'string';
}

/** Drops the oldest turns until the history fits the count and character
 *  budgets, keeping a user message first so turns still alternate. The
 *  newest message is always kept. */
export function trimHistory(messages: ChatMessage[], maxMessages: number, maxChars: number): ChatMessage[] {
  let history = messages.slice(-maxMessages);
  let total = history.reduce((sum, message) => sum + message.content.length, 0);

  while (history.length > 1 && (total > maxChars || history[0].role !== 'user')) {
    total -= history[0].content.length;
    history = history.slice(1);
  }
  return history;
}

export function validateChatRequest(body: unknown): ChatValidation {
  const { messages, mode: rawMode } = (body ?? {}) as Record<string, unknown>;
  const mode: ChatMode = rawMode === 'fit' ? 'fit' : 'ask';

  if (!Array.isArray(messages) || messages.length === 0) {
    return { ok: false, error: '`messages` must be a non-empty array.' };
  }
  if (messages.length > MAX_RAW_MESSAGES) {
    return { ok: false, error: `Too many messages \u2014 send at most ${MAX_RAW_MESSAGES}.` };
  }
  if (!messages.every(isChatMessage)) {
    return {
      ok: false,
      error: 'Each message needs a `role` of "user" or "assistant" and a string `content`.',
    };
  }

  const all = messages as ChatMessage[];
  const last = all[all.length - 1];
  if (last.role !== 'user') {
    return { ok: false, error: 'The last message must be from the user.' };
  }

  const question = last.content.trim();
  if (!question) {
    return { ok: false, error: 'Message cannot be empty.' };
  }
  if (question.length > MAX_MESSAGE_LENGTH[mode]) {
    return {
      ok: false,
      error: `Message is too long \u2014 keep it under ${MAX_MESSAGE_LENGTH[mode]} characters.`,
    };
  }

  for (let i = 0; i < all.length; i++) {
    const message = all[i];
    const cap = message.role === 'user' ? MAX_MESSAGE_LENGTH[mode] : MAX_ASSISTANT_LENGTH;
    if (message.content.length > cap) {
      return { ok: false, error: `Message ${i + 1} is too long for the conversation history.` };
    }
    if (i > 0 && all[i - 1].role === message.role) {
      return { ok: false, error: 'Messages must alternate between user and assistant.' };
    }
  }

  const trimmed = all.map((message) => ({ role: message.role, content: message.content.trim() }));
  const history = trimHistory(trimmed, MAX_HISTORY_MESSAGES, MAX_HISTORY_CHARS[mode]);

  return { ok: true, mode, history, question };
}
