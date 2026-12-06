import React, { useState } from "react";
import {
  ExternalLink,
  Globe,
  UserCheck,
  Compass,
  PauseCircle,
  Info,
  Loader2,
  ArrowRight,
} from "lucide-react";
import type { AnalysisInput, AnalysisResponse } from "../types/analysis";
import { MarkdownContent } from "./MarkdownContent";
import { AiDisclaimer } from "./AiDisclaimer";

interface AnalysisResultProps {
  input: AnalysisInput;
  result: AnalysisResponse;
  onRefineWithCopiedText?: (copiedText: string, authorName: string) => Promise<void>;
  isRefining?: boolean;
}

function getHostname(uri: string): string {
  try {
    return new URL(uri).hostname.replace(/^www\./, "");
  } catch {
    return uri;
  }
}

export function AnalysisResult({
  input,
  result,
  onRefineWithCopiedText,
  isRefining = false,
}: AnalysisResultProps) {
  const { sections, groundingSources, searchQueries } = result;
  const formattedTime = new Date(result.analyzedAt).toLocaleTimeString("cs-CZ", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const showBlockedFullTextNotice =
    input.sourceType === "article" &&
    result.extractedMeta &&
    !result.extractedMeta.fullTextExtracted;

  const [copiedTextDraft, setCopiedTextDraft] = useState(input.copiedArticleText ?? "");
  const [authorDraft, setAuthorDraft] = useState(input.authorName ?? "");

  const handleRefineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRefineWithCopiedText) return;
    if (!copiedTextDraft.trim() && !authorDraft.trim()) return;
    await onRefineWithCopiedText(copiedTextDraft.trim(), authorDraft.trim());
  };

  return (
    <div className="space-y-4">
      {/* Unobtrusive informational notice above analysis when full text could not be read automatically */}
      {showBlockedFullTextNotice && (
        <aside
          aria-label="Informace o načtení textu článku"
          className="rounded-2xl border border-[#D5E2EC] bg-white p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#0C1E34]" aria-hidden="true" />
            <div className="flex-1 space-y-4">
              <p className="text-sm leading-relaxed text-[#334155]">
                Web článku nepovolil automatické načtení plného textu – analýza vychází z tvé
                hlavní pointy, názvu média a vyhledaných souvislostí. Pro ještě přesnější
                rozbor konkrétního textu nebo autora jej můžeš zkopírovat do pole níže.
              </p>

              {onRefineWithCopiedText && (
                <form
                  onSubmit={handleRefineSubmit}
                  className="space-y-3 border-t border-[#E2E8F0] pt-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="refine-copied-text"
                        className="mb-1.5 block text-xs font-semibold text-[#0C1E34]"
                      >
                        Zkopírovaný text článku (volitelné)
                      </label>
                      <textarea
                        id="refine-copied-text"
                        rows={3}
                        value={copiedTextDraft}
                        onChange={(e) => setCopiedTextDraft(e.target.value)}
                        disabled={isRefining}
                        placeholder="Vložte zkopírovaný text článku nebo jeho klíčovou pasáž..."
                        className="w-full rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-3.5 py-2.5 text-sm leading-relaxed text-[#0C1E34] placeholder:text-[#64748B] focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="refine-author-name"
                        className="mb-1.5 block text-xs font-semibold text-[#0C1E34]"
                      >
                        Jméno autora / redaktora (volitelné)
                      </label>
                      <input
                        id="refine-author-name"
                        type="text"
                        value={authorDraft}
                        onChange={(e) => setAuthorDraft(e.target.value)}
                        disabled={isRefining}
                        placeholder="Zkopírujte jméno autora z článku..."
                        className="w-full min-h-[40px] rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0C1E34] placeholder:text-[#64748B] focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={
                          isRefining || (!copiedTextDraft.trim() && !authorDraft.trim())
                        }
                        className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-[#0C1E34] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#16365C] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer whitespace-nowrap sm:w-auto"
                      >
                        {isRefining ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            <span>Zpřesňuji analýzu…</span>
                          </>
                        ) : (
                          <>
                            <span>Zpřesnit analýzu</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        </aside>
      )}

      <article
        aria-labelledby="analysis-result-heading"
        className="rounded-2xl border border-[#D5E2EC] bg-white p-6 sm:p-8"
      >
        {/* Header summary */}
        <div className="pb-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
            <span className="font-semibold text-[#065F46]">Strukturovaná analýza</span>
            <span aria-hidden="true">·</span>
            <span>
              {input.sourceType === "article"
                ? "Článek s vlastní URL"
                : "Příspěvek ze sociální sítě"}
            </span>
            <span aria-hidden="true">·</span>
            <span>Podklady vyhledány přes Tavily Search</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formattedTime}</span>
          </div>

          <h2
            id="analysis-result-heading"
            className="mt-2 text-2xl font-bold tracking-tight text-[#0C1E34]"
          >
            Rozbor informace v souvislostech
          </h2>

          <div className="mt-3 space-y-1.5 rounded-xl bg-[#F4F7FA] px-4 py-3 text-sm leading-relaxed text-[#1E293B]">
            {input.sourceType === "article" ? (
              <>
                <p className="break-all">
                  <span className="font-semibold text-[#0C1E34]">Analyzovaný článek: </span>
                  <a
                    href={input.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#78C0E0] underline-offset-2 hover:text-[#0C1E34]"
                  >
                    {result.extractedMeta?.title || input.sourceUrl}
                  </a>
                </p>
                {result.extractedMeta?.authorName && (
                  <p>
                    <span className="font-semibold text-[#0C1E34]">Zjištěný autor v článku: </span>
                    {result.extractedMeta.authorName}
                  </p>
                )}
                {input.mainPoint && (
                  <p>
                    <span className="font-semibold text-[#0C1E34]">Hlavní sdělení podle vás: </span>
                    „{input.mainPoint}“
                  </p>
                )}
              </>
            ) : (
              <>
                <p>
                  <span className="font-semibold text-[#0C1E34]">Analyzované sdělení: </span>
                  „{input.mainPoint}“
                </p>
                <p>
                  <span className="font-semibold text-[#0C1E34]">Autor: </span>
                  {input.authorName}
                  {input.profileName ? ` (${input.profileName})` : ""}
                </p>
              </>
            )}
          </div>
        </div>

        {/* Section 1: Wider context */}
        <section className="border-t border-[#D5E2EC] py-7">
          <div className="mb-3 flex items-center gap-2.5">
            <Compass className="h-5 w-5 shrink-0 text-[#065F46]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-[#0C1E34]">
              01. Širší kontext problému
            </h3>
          </div>
          <MarkdownContent
            content={
              sections.widerContext ||
              "Širší kontext se nepodařilo samostatně oddělit. Zkuste prosím analýzu spustit znovu."
            }
          />
        </section>

        {/* Section 2: Author and possible interests */}
        <section className="border-t border-[#D5E2EC] py-7">
          <div className="mb-3 flex items-center gap-2.5">
            <UserCheck className="h-5 w-5 shrink-0 text-[#065F46]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-[#0C1E34]">
              02. Autor a jeho možné zájmy
            </h3>
          </div>
          <MarkdownContent
            content={
              sections.authorAndInterests ||
              "Informace o autorovi či médiu nebyly v odpovědi uvedeny nebo je nebylo možné ověřit."
            }
          />
        </section>

        {/* Section 3: Sources used */}
        <section className="border-t border-[#D5E2EC] py-7">
          <div className="mb-3 flex items-center gap-2.5">
            <Globe className="h-5 w-5 shrink-0 text-[#065F46]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-[#0C1E34]">
              03. Použité zdroje
            </h3>
          </div>

          {sections.sourcesUsed && <MarkdownContent content={sections.sourcesUsed} />}

          {groundingSources.length > 0 && (
            <div className="mt-5 pt-4 border-t border-[#E2E8F0]">
              <p className="mb-3 text-xs font-semibold tracking-wide text-[#475569]">
                Nalezené webové zdroje z vyhledávání Tavily ({groundingSources.length})
              </p>
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {groundingSources.map((src) => (
                  <li key={src.uri}>
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start justify-between gap-3 rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-3.5 py-2.5 text-sm transition-colors hover:border-[#0C1E34] hover:bg-white"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-[#0C1E34] group-hover:underline">
                          {src.title}
                        </span>
                        <span className="block truncate text-xs text-[#475569]">
                          {getHostname(src.uri)}
                        </span>
                      </span>
                      <ExternalLink
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#475569] group-hover:text-[#0C1E34]"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {searchQueries.length > 0 && (
            <p className="mt-4 text-xs text-[#64748B]">
              <span className="font-medium text-[#475569]">Použité vyhledávací dotazy: </span>
              {searchQueries.join(" · ")}
            </p>
          )}
        </section>

        {/* Section 4: Pause before sharing */}
        <section className="border-t border-[#D5E2EC] py-7">
          <div className="mb-3 flex items-center gap-2.5">
            <PauseCircle className="h-5 w-5 shrink-0 text-[#065F46]" aria-hidden="true" />
            <h3 className="text-lg font-bold text-[#0C1E34]">
              04. Zastavení před sdílením
            </h3>
          </div>

          <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-5">
            {sections.pauseBeforeSharing ? (
              <MarkdownContent content={sections.pauseBeforeSharing} />
            ) : (
              <div className="space-y-2 text-[15.5px] leading-relaxed text-[#0C1E34]">
                <p className="font-semibold">
                  Chceš tuto informaci i po přečtení souvislostí sdílet dál?
                </p>
                <p className="font-semibold">
                  Proč si myslíš, že je užitečné, aby se tato informace dostala k dalším lidem?
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Permanent AI disclaimer under every generated analysis */}
        <div className="border-t border-[#D5E2EC] pt-6">
          <AiDisclaimer compact />
        </div>
      </article>
    </div>
  );
}
