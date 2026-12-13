import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Footer } from "./components/Footer";
import { MethodologyBox } from "./components/MethodologyBox";
import { AiDisclaimer } from "./components/AiDisclaimer";
import { AnalysisForm } from "./components/AnalysisForm";
import { AnalysisResult } from "./components/AnalysisResult";
import { FollowUpChat } from "./components/FollowUpChat";
import type {
  AnalysisInput,
  AnalysisResponse,
  ChatMessage,
  UsageStatus,
} from "./types/analysis";

const INITIAL_INPUT: AnalysisInput = {
  sourceType: "article",
  mainPoint: "",
  sourceUrl: "",
  authorName: "",
  profileName: "",
  socialPostText: "",
  relatedUrls: [""],
};

export default function App() {
  const [formInput, setFormInput] = useState<AnalysisInput>(INITIAL_INPUT);
  const [submittedInput, setSubmittedInput] = useState<AnalysisInput | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [usage, setUsage] = useState<UsageStatus | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isChatSending, setIsChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const resultSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/usage")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: UsageStatus | null) => {
        if (active && data && typeof data.remainingAnalyses === "number") {
          setUsage(data);
        }
      })
      .catch(() => {
        // Silent fallback: banner still displays the 500/month informational text
      });
    return () => {
      active = false;
    };
  }, []);

  async function parseApiJson<T>(response: Response, fallbackError: string): Promise<T> {
    const rawText = await response.text();
    try {
      return JSON.parse(rawText) as T;
    } catch {
      if (response.status === 404 || rawText.includes("The page c")) {
        throw new Error(
          "Serverová část aplikace momentálně neodpověděla (chyba spojení nebo vypršení požadavku). Obnovte prosím stránku (F5) a zkuste analýzu spustit znovu."
        );
      }
      if (response.status === 502 || response.status === 504) {
        throw new Error(
          "Požadavek na server vypršel nebo je server dočasně nedostupný. Zkuste prosím analýzu spustit znovu."
        );
      }
      throw new Error(`${fallbackError} (HTTP ${response.status})`);
    }
  }

  const handleAnalyze = async (normalizedInput: AnalysisInput) => {
    setFormInput({
      ...normalizedInput,
      relatedUrls:
        normalizedInput.relatedUrls.length > 0 ? normalizedInput.relatedUrls : [""],
    });
    setSubmittedInput(normalizedInput);
    setIsAnalyzing(true);
    setAnalyzeError(null);
    setAnalysis(null);
    setChatMessages([]);
    setChatError(null);

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(normalizedInput),
      });

      const data = await parseApiJson<AnalysisResponse & { error?: string }>(
        response,
        "Analýzu se nepodařilo dokončit."
      );
      if (data?.usage && typeof data.usage.remainingAnalyses === "number") {
        setUsage(data.usage);
      }

      if (!response.ok) {
        throw new Error(data?.error || "Analýzu se nepodařilo dokončit.");
      }

      setAnalysis(data);
      requestAnimationFrame(() => {
        resultSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (err) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : "Při komunikaci se serverem došlo k chybě. Zkuste to prosím znovu."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSendChatMessage = async (userMessage: string) => {
    if (!submittedInput || !analysis) return;

    const userMsgObj: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: userMessage,
      createdAt: new Date().toISOString(),
    };

    const updatedHistory = [...chatMessages, userMsgObj];
    setChatMessages(updatedHistory);
    setIsChatSending(true);
    setChatError(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysisInput: submittedInput,
          initialAnalysisMarkdown: analysis.rawMarkdown,
          messages: chatMessages.map((m) => ({ role: m.role, text: m.text })),
          userMessage,
        }),
      });

      const data = await parseApiJson<{
        reply?: string;
        groundingSources?: ChatMessage["groundingSources"];
        error?: string;
      }>(response, "Odpověď se nepodařilo načíst.");

      if (!response.ok || !data.reply) {
        throw new Error(data?.error || "Odpověď se nepodařilo načíst.");
      }

      const modelMsgObj: ChatMessage = {
        id: `model-${Date.now()}`,
        role: "model",
        text: data.reply,
        groundingSources: data.groundingSources,
        createdAt: new Date().toISOString(),
      };

      setChatMessages([...updatedHistory, modelMsgObj]);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : "Nepodařilo se odeslat zprávu. Zkuste to prosím znovu."
      );
    } finally {
      setIsChatSending(false);
    }
  };

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#F4F7FA] text-[#0C1E34]">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 pb-8 sm:px-6 sm:pt-12">
        {/* Free test mode banner & live monthly counter */}
        <aside
          aria-label="Informace o testovacím režimu a měsíčním limitu"
          className="mb-8 flex flex-col gap-1.5 rounded-xl border border-[#D5E2EC] bg-white/85 px-4 py-2.5 text-xs text-[#334155] sm:flex-row sm:items-center sm:justify-between"
        >
          <span>
            <strong className="font-semibold text-[#0C1E34]">Testovací free režim: </strong>
            K dispozici je celkem 500 analýz měsíčně pro všechny uživatele.
          </span>

          {usage && (
            <span className="font-medium tabular-nums text-[#065F46]">
              {usage.exhausted
                ? "Zbývá 0 z 500 analýz tento měsíc (limit vyčerpán)"
                : `Zbývá ${usage.remainingAnalyses} z ${usage.limitAnalyses} analýz tento měsíc`}
            </span>
          )}
        </aside>

        {/* Editorial Hero aligned with personal portfolio */}
        <section className="mb-8 max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight text-[#0C1E34] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.15]">
            Zasaďte informaci do kontextu dřív, než ji pošlete dál
          </h1>

          <p className="mt-4 text-base leading-relaxed text-[#334155] sm:text-lg">
            Nástroj pro klidné ověřování faktů, dohledání souvislostí a zájmů autora. Pomáhá
            udělat vědomý krok od rychlé reakce k porozumění.
          </p>
        </section>

        {/* Methodology + Input Form + Visible AI Disclaimer + Results */}
        <div className="space-y-6">
          <MethodologyBox />

          <AnalysisForm
            value={formInput}
            onChange={setFormInput}
            onSubmit={handleAnalyze}
            isLoading={isAnalyzing}
            isLimitExhausted={Boolean(usage?.exhausted)}
          />

          <AiDisclaimer />

          {/* Loading state */}
          {isAnalyzing && (
            <section
              aria-live="polite"
              className="rounded-2xl border border-[#D5E2EC] bg-white p-8"
            >
              <div className="flex items-start gap-4">
                <Loader2
                  className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-[#065F46]"
                  aria-hidden="true"
                />
                <div className="space-y-1.5">
                  <p className="text-base font-semibold text-[#0C1E34]">
                    Načítám obsah odkazu, dohledávám autora a širší souvislosti…
                  </p>
                  <p className="text-sm text-[#475569]">
                    Nejprve načítám text vloženého článku, poté provádím cílené vyhledávání
                    kontextu a pozadí autora. Může to trvat několik vteřin.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Error state */}
          {analyzeError && !isAnalyzing && (
            <section
              role="alert"
              className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-6"
            >
              <p className="text-sm font-semibold text-[#991B1B]">{analyzeError}</p>
              {submittedInput && !usage?.exhausted && (
                <button
                  type="button"
                  onClick={() => void handleAnalyze(submittedInput)}
                  className="mt-3 inline-flex min-h-[38px] items-center rounded-lg bg-[#0C1E34] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16365C] cursor-pointer"
                >
                  Zkusit analýzu znovu
                </button>
              )}
            </section>
          )}

          {/* Structured Analysis + Follow-up Chat */}
          {analysis && submittedInput && !isAnalyzing && (
            <div ref={resultSectionRef} className="space-y-8 scroll-mt-20 pt-2">
              <AnalysisResult
                input={submittedInput}
                result={analysis}
                isRefining={isAnalyzing}
                onRefineWithCopiedText={async (copiedText, authorName) => {
                  await handleAnalyze({
                    ...submittedInput,
                    copiedArticleText: copiedText || submittedInput.copiedArticleText,
                    authorName: authorName || submittedInput.authorName,
                  });
                }}
              />
              <FollowUpChat
                messages={chatMessages}
                onSendMessage={handleSendChatMessage}
                isSending={isChatSending}
                error={chatError}
              />
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
