'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type {
  AssistantChatTurnResult,
  SessionChatMessage,
} from '@pulsefeedback/shared';
import { AssistantMark } from '@/components/assistant-mark';
import { apiFetch } from '@/lib/api';

const WELCOME: SessionChatMessage = {
  role: 'assistant',
  content:
    "Hi — I am HR Nexus's assistant. Ask about sessions, programs, contacts, templates, or settings.",
};

export function GlobalChatWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<SessionChatMessage[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    scrollerRef.current?.scrollTo({
      top: scrollerRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, open, busy]);

  useEffect(() => {
    const openAssistant = () => setOpen(true);
    window.addEventListener('hr-nexus-open-assistant', openAssistant);
    return () => window.removeEventListener('hr-nexus-open-assistant', openAssistant);
  }, []);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;

    const next: SessionChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError(null);

    try {
      const result = await apiFetch<AssistantChatTurnResult>('/api/ai/assistant-chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: next,
          pageHint: pathname,
        }),
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: result.assistantMessage },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chat failed');
    } finally {
      setBusy(false);
    }
  }

  // The assistant has no knowledge of campaigns, so it is hidden on the campaigns (/programs) pages.
  if (pathname === '/programs' || pathname?.startsWith('/programs/')) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open ? (
        <div className="pointer-events-auto flex h-[min(520px,70vh)] w-[min(380px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-3xl border border-line bg-bg-elevated shadow-[0_18px_50px_-20px_rgba(15,23,42,0.35)]">
          <div className="flex items-center justify-between border-b border-line bg-[linear-gradient(135deg,#2f6bff,#22d3ee)] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15">
                <AssistantMark size={16} />
              </span>
              <div>
                <p className="text-sm font-medium">HR Nexus assistant</p>
                <p className="text-xs text-white/75">Ask anything about the app</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
              className="rounded-lg px-2 py-1 text-lg leading-none text-white/90 hover:bg-white/10"
            >
              ×
            </button>
          </div>

          <div ref={scrollerRef} className="flex-1 space-y-3 overflow-y-auto p-3">
            {messages.map((m, i) => (
              <div
                key={`${m.role}-${i}`}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-accent text-white'
                      : 'border border-line bg-bg text-ink'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {busy ? <p className="text-xs text-ink-muted">Thinking…</p> : null}
            {error ? <p className="text-xs text-red-700">{error}</p> : null}
          </div>

          <form
            className="flex gap-2 border-t border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input
              className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent"
              placeholder="Ask HR Nexus…"
              value={input}
              disabled={busy}
              maxLength={2000}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="rounded-xl bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              Send
            </button>
          </form>
        </div>
      ) : null}

      <button
        type="button"
        aria-label={open ? 'Close assistant' : 'Open assistant'}
        onClick={() => setOpen((v) => !v)}
        className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-[linear-gradient(135deg,#2f6bff,#22d3ee)] text-white shadow-[0_12px_28px_-8px_rgba(47,107,255,0.65)] transition hover:brightness-105"
      >
        {open ? (
          <span className="text-2xl leading-none">×</span>
        ) : (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M6.5 5.5h11a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H12l-3.2 2.8V17H6.5a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2Z"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        )}
      </button>
    </div>
  );
}
