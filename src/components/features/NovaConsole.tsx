'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BsCheck2, BsClipboard, BsRobot, BsSend, BsTrash3, BsX } from 'react-icons/bs';
import NovaMarkdown from '@/components/ui/NovaMarkdown';
import { MODE_COPY, starterPrompts } from '@/data/prompts';
import { flyTo } from '@/lib/scroll';
import type { ChatMessage, ChatMode, ChatResponse } from '@/types';

const GREETING: Record<ChatMode, string> = {
  ask: 'NOVA online. I have the full record on Aldrian — roles, projects, stack, certifications. Ask away, and I will steer the ship to whichever part of the system answers you.',
  fit: 'Fit-check mode. Paste a job description and I will grade the match against the record, gaps included.',
};

const MODES = Object.keys(MODE_COPY) as ChatMode[];

export default function NovaConsole() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ChatMode>('ask');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Partial<Record<ChatMode, HTMLButtonElement | null>>>({});
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      input.current?.focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      trigger.current?.focus();
    }
  }, [open]);

  // On mobile (<640px), the dialog is full-screen modal; mark <main> inert so
  // screen readers and keyboard navigation stay inside the console.
  useEffect(() => {
    if (!open) return;
    const main = document.querySelector('main');
    if (!main) return;

    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => {
      main.inert = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => {
      mq.removeEventListener('change', sync);
      main.inert = false;
    };
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    // Pin to the newest message whenever the transcript grows.
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [messages, pending]);

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || pending) return;

      const next: ChatMessage[] = [...messages, { role: 'user', content: question }];
      setMessages(next);
      setDraft('');
      setError(null);
      setPending(true);

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: next, mode }),
        });

        const payload = (await response.json()) as ChatResponse & { error?: string };

        if (!response.ok) {
          setError(payload.error || 'NOVA could not answer that. Try again shortly.');
          // Drop the unanswered question so a retry does not stack duplicates
          // into the history sent upstream.
          setMessages(messages);
          return;
        }

        setMessages([...next, { role: 'assistant', content: payload.reply }]);
        if (payload.navigate) flyTo(payload.navigate);
      } catch {
        setError('Lost contact with NOVA. Check your connection and try again.');
        setMessages(messages);
      } finally {
        setPending(false);
      }
    },
    [messages, mode, pending],
  );

  const switchMode = useCallback(
    (next: ChatMode) => {
      if (next === mode) return;
      setMode(next);
      // The two modes use different system prompts; carrying a transcript
      // across would leave the model reasoning about the wrong task.
      setMessages([]);
      setError(null);
      setCopiedIndex(null);
      input.current?.focus();
    },
    [mode],
  );

  const clearChat = useCallback(() => {
    setMessages([]);
    setError(null);
    setCopiedIndex(null);
    input.current?.focus();
  }, []);

  const copyMessage = useCallback(async (text: string, index: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      window.setTimeout(() => {
        setCopiedIndex((current) => (current === index ? null : current));
      }, 1800);
    } catch {
      // Clipboard API unavailable (e.g. insecure context or denied permission).
    }
  }, []);

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: ChatMode) => {
    const idx = MODES.indexOf(current);
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % MODES.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + MODES.length) % MODES.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = MODES.length - 1;

    if (nextIdx === null) return;
    event.preventDefault();
    const nextMode = MODES[nextIdx];
    switchMode(nextMode);
    tabRefs.current[nextMode]?.focus();
  };

  const copy = MODE_COPY[mode];

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="nova-console"
        className="panel-solid panel-hover fixed bottom-4 right-4 z-40 flex h-12 items-center gap-2.5 rounded-full px-4 text-slate-200 sm:bottom-6 sm:right-6"
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-cosmos-pulse rounded-full bg-nova" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-nova/80" />
        </span>
        <BsRobot className="h-4 w-4 text-nova" aria-hidden="true" />
        <span className="font-mono text-xs uppercase tracking-[0.16em]">
          {open ? 'Close' : 'Ask NOVA'}
        </span>
      </button>

      {open && (
        <div
          ref={dialog}
          id="nova-console"
          role="dialog"
          aria-modal="true"
          aria-label="NOVA assistant"
          onKeyDown={(event) => {
            // Basic focus trap: keep Tab/Shift+Tab cycling within the dialog
            // while it is open. Escape-to-close and initial focus are handled
            // by the effects above.
            if (event.key !== 'Tab') return;
            const focusable = dialog.current?.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
            );
            if (!focusable || focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement;
            if (event.shiftKey && active === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && active === last) {
              event.preventDefault();
              first.focus();
            }
          }}
          className="panel-solid animate-cosmos-rise fixed inset-0 z-40 flex h-[100dvh] w-screen flex-col overflow-hidden rounded-none [padding-bottom:env(safe-area-inset-bottom)] [padding-left:env(safe-area-inset-left)] [padding-right:env(safe-area-inset-right)] [padding-top:env(safe-area-inset-top)] sm:inset-auto sm:bottom-24 sm:right-6 sm:h-[min(34rem,72vh)] sm:w-[min(26rem,calc(100vw-1.5rem))] sm:rounded-2xl sm:p-0"
        >
          <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <p className="hud-label">NOVA · Onboard AI</p>
              <p className="mt-0.5 text-[0.6875rem] text-slate-500">{copy.hint}</p>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={clearChat}
                  aria-label="Clear chat"
                  title="Clear chat"
                  className="rounded-full p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"
                >
                  <BsTrash3 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close NOVA"
                className="rounded-full p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"
              >
                <BsX className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="flex gap-1 border-b border-white/10 px-3 py-2" role="tablist">
            {MODES.map((value) => (
              <button
                key={value}
                ref={(el) => {
                  tabRefs.current[value] = el;
                }}
                type="button"
                role="tab"
                aria-selected={mode === value}
                tabIndex={mode === value ? 0 : -1}
                onClick={() => switchMode(value)}
                onKeyDown={(event) => onTabKeyDown(event, value)}
                className={`rounded-full px-3 py-1 font-mono text-[0.625rem] uppercase tracking-[0.16em] transition-colors ${
                  mode === value
                    ? 'bg-nova/15 text-nova'
                    : 'text-slate-500 hover:bg-white/5 hover:text-slate-300'
                }`}
              >
                {MODE_COPY[value].label}
              </button>
            ))}
          </div>

          <div
            ref={log}
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
          >
            <Bubble role="assistant">{GREETING[mode]}</Bubble>

            {messages.map((message, i) => (
              <Bubble
                key={i}
                role={message.role}
                copied={copiedIndex === i}
                onCopy={
                  message.role === 'assistant'
                    ? () => void copyMessage(message.content, i)
                    : undefined
                }
              >
                {message.role === 'assistant' ? (
                  <NovaMarkdown content={message.content} />
                ) : (
                  message.content
                )}
              </Bubble>
            ))}

            {pending && (
              <p className="font-mono text-xs text-nova/70">
                <span className="animate-cosmos-pulse">Computing trajectory…</span>
              </p>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-relay/10 px-3 py-2 text-xs text-relay">
                {error}
              </p>
            )}

            {messages.length === 0 && !pending && (
              <div className="space-y-1.5 pt-1">
                {starterPrompts[mode].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void send(prompt)}
                    className="block w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs leading-snug text-slate-300 transition-colors hover:border-nova/40 hover:text-nova"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(draft);
            }}
            className="border-t border-white/10 p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={input}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  // Enter sends; Shift+Enter inserts a newline, which matters
                  // for pasting a multi-line job description in fit mode.
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void send(draft);
                  }
                }}
                rows={mode === 'fit' ? 3 : 1}
                placeholder={copy.placeholder}
                aria-label={copy.placeholder}
                className="max-h-32 flex-1 resize-none rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-nova/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={pending || !draft.trim()}
                aria-label="Send"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-nova/15 text-nova transition-colors hover:bg-nova/25 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <BsSend className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

function Bubble({
  role,
  children,
  onCopy,
  copied,
}: {
  role: ChatMessage['role'];
  children: React.ReactNode;
  onCopy?: () => void;
  copied?: boolean;
}) {
  const isUser = role === 'user';

  return (
    <div className={isUser ? 'flex justify-end' : 'group flex flex-col items-start gap-1'}>
      <div
        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
          isUser
            ? 'whitespace-pre-wrap rounded-br-sm bg-nova/15 text-slate-100'
            : 'rounded-bl-sm bg-white/[0.04] text-slate-300'
        }`}
      >
        {children}
      </div>
      {onCopy && (
        <button
          type="button"
          onClick={onCopy}
          aria-label={copied ? 'Copied reply' : 'Copy reply'}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.12em] text-slate-500 opacity-75 transition-opacity hover:text-nova group-hover:opacity-100 focus:opacity-100"
        >
          {copied ? (
            <>
              <BsCheck2 className="h-3 w-3 text-nova" aria-hidden="true" />
              <span className="text-nova">Copied</span>
            </>
          ) : (
            <>
              <BsClipboard className="h-3 w-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
