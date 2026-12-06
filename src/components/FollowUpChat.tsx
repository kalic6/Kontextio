import React, { useRef, useState } from "react";
import { ExternalLink, Loader2, MessageSquare, Send } from "lucide-react";
import type { ChatMessage } from "../types/analysis";
import { MarkdownContent } from "./MarkdownContent";

interface FollowUpChatProps {
  messages: ChatMessage[];
  onSendMessage: (message: string) => Promise<void>;
  isSending: boolean;
  error: string | null;
}

const STARTER_PROMPTS = [
  "Chci ji sdílet, protože mi přijde důležitá pro moje okolí – jak k ní nejlépe doplnit kontext?",
  "Po přečtení souvislostí ji sdílet nebudu, protože v původním sdělení chybí klíčová fakta.",
  "Jaký detail bych si měl/a u tohoto tématu ještě ověřit, než si udělám názor?",
];

export function FollowUpChat({
  messages,
  onSendMessage,
  isSending,
  error,
}: FollowUpChatProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isSending) return;
    setDraft("");
    await onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit(e);
    }
  };

  const handleStarterClick = (promptText: string) => {
    setDraft(promptText);
    inputRef.current?.focus();
  };

  return (
    <section
      aria-labelledby="chat-heading"
      className="rounded-2xl border border-[#D5E2EC] bg-white p-6 sm:p-8"
    >
      <div className="mb-5 flex items-start gap-3">
        <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-[#065F46]" aria-hidden="true" />
        <div>
          <h3 id="chat-heading" className="text-lg font-bold text-[#0C1E34]">
            Navazující rozhovor a zvážení sdílení
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-[#475569]">
            Odpovězte na závěrečné otázky ze 4. sekce nebo se doptávejte na další souvislosti.
            Společně projdeme, zda a jak informaci případně poslat dál.
          </p>
        </div>
      </div>

      {/* Starter suggestions before user sends first reply */}
      {messages.length === 0 && (
        <div className="mb-5 space-y-2">
          <p className="text-xs font-medium text-[#475569]">
            Můžete navázat třeba takto:
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => handleStarterClick(prompt)}
                className="rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-3.5 py-2 text-left text-xs font-medium leading-snug text-[#0C1E34] transition-colors hover:border-[#0C1E34] hover:bg-white cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Message thread */}
      {messages.length > 0 && (
        <div className="mb-6 space-y-4 border-t border-[#D5E2EC] pt-5">
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
              >
                <span className="mb-1 text-xs font-medium text-[#64748B]">
                  {isUser ? "Vy" : "Analytik kontextu"}
                </span>

                <div
                  className={
                    isUser
                      ? "max-w-[85%] rounded-2xl rounded-tr-sm bg-[#0C1E34] px-4 py-3 text-[15px] leading-relaxed text-white"
                      : "w-full rounded-2xl rounded-tl-sm border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-3.5 text-[#0C1E34]"
                  }
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  ) : (
                    <>
                      <MarkdownContent content={msg.text} />
                      {msg.groundingSources && msg.groundingSources.length > 0 && (
                        <div className="mt-3 border-t border-[#D5E2EC] pt-2.5">
                          <p className="mb-1.5 text-xs font-semibold text-[#475569]">
                            Doplňující ověřené zdroje:
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                            {msg.groundingSources.map((src) => (
                              <a
                                key={src.uri}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#0C1E34] underline decoration-[#10B981] underline-offset-2 hover:text-[#16365C]"
                              >
                                <span>{src.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-center gap-2 text-sm text-[#475569]">
              <Loader2 className="h-4 w-4 animate-spin text-[#065F46]" aria-hidden="true" />
              <span>Připravuji odpověď v kontextu analýzy…</span>
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B]"
        >
          {error}
        </div>
      )}

      {/* Input form */}
      <form onSubmit={handleSubmit} className="space-y-3 border-t border-[#D5E2EC] pt-5">
        <label htmlFor="followup-chat-input" className="block text-sm font-semibold text-[#0C1E34]">
          Vaše odpověď nebo doplňující dotaz
        </label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <textarea
            ref={inputRef}
            id="followup-chat-input"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending}
            placeholder="Napište, zda a proč chcete informaci sdílet, nebo se ptejte dál… (Enter pro odeslání)"
            className="w-full flex-1 rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-2.5 text-[15px] leading-relaxed text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isSending || !draft.trim()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0C1E34] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#16365C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C1E34] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isSending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Odeslat odpověď</span>
          </button>
        </div>
      </form>
    </section>
  );
}
