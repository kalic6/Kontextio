import React, { useState } from "react";
import { ArrowRight, Globe, Loader2, Plus, Share2, X } from "lucide-react";
import type { AnalysisInput, SourceType } from "../types/analysis";

interface AnalysisFormProps {
  value: AnalysisInput;
  onChange: (next: AnalysisInput) => void;
  onSubmit: (normalized: AnalysisInput) => void;
  isLoading: boolean;
  isLimitExhausted?: boolean;
}

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function AnalysisForm({
  value,
  onChange,
  onSubmit,
  isLoading,
  isLimitExhausted = false,
}: AnalysisFormProps) {
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSourceTypeChange = (nextType: SourceType) => {
    if (nextType === value.sourceType) return;
    setValidationError(null);
    onChange({
      ...value,
      sourceType: nextType,
    });
  };

  const handleRelatedUrlChange = (index: number, nextUrl: string) => {
    if (validationError) setValidationError(null);
    const updated = [...value.relatedUrls];
    updated[index] = nextUrl;
    onChange({ ...value, relatedUrls: updated });
  };

  const handleAddRelatedUrl = () => {
    if (value.relatedUrls.length >= 10) return;
    onChange({ ...value, relatedUrls: [...value.relatedUrls, ""] });
  };

  const handleRemoveRelatedUrl = (index: number) => {
    if (value.relatedUrls.length <= 1) {
      onChange({ ...value, relatedUrls: [""] });
      return;
    }
    const updated = value.relatedUrls.filter((_, idx) => idx !== index);
    onChange({ ...value, relatedUrls: updated });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const mainPoint = value.mainPoint.trim();

    if (value.sourceType === "article") {
      const normalizedUrl = normalizeUrlInput(value.sourceUrl);
      if (!normalizedUrl) {
        setValidationError("Vyplňte prosím povinný odkaz (URL) na článek.");
        return;
      }
      if (!isValidHttpUrl(normalizedUrl)) {
        setValidationError(
          "Zkontrolujte prosím formát odkazu na článek (např. https://example.cz/clanek)."
        );
        return;
      }

      setValidationError(null);
      onSubmit({
        ...value,
        mainPoint,
        sourceUrl: normalizedUrl,
        authorName: value.authorName.trim(),
        relatedUrls: [],
      });
      return;
    }

    // Social media mode validation
    const authorName = value.authorName.trim();
    const profileName = value.profileName.trim();
    const socialPostText = value.socialPostText.trim();

    if (!mainPoint) {
      setValidationError(
        "Vyplňte prosím povinné pole „Co je podle tebe hlavní sdělení této informace?“."
      );
      return;
    }

    if (!authorName) {
      setValidationError("Vyplňte prosím povinné pole „Jméno autora“.");
      return;
    }

    const normalizedRelatedUrls: string[] = [];
    for (const rawUrl of value.relatedUrls) {
      const normalized = normalizeUrlInput(rawUrl);
      if (normalized) {
        if (!isValidHttpUrl(normalized)) {
          setValidationError(
            `Zkontrolujte prosím formát souvisejícího odkazu „${rawUrl.trim()}“.`
          );
          return;
        }
        normalizedRelatedUrls.push(normalized);
      }
    }

    setValidationError(null);
    onSubmit({
      ...value,
      mainPoint,
      sourceUrl: "",
      authorName,
      profileName,
      socialPostText,
      relatedUrls: normalizedRelatedUrls,
    });
  };

  return (
    <section
      id="analyza"
      aria-labelledby="form-heading"
      className="rounded-2xl border border-[#D5E2EC] bg-white p-6 sm:p-8"
    >
      <div className="mb-6">
        <h2 id="form-heading" className="text-xl font-bold tracking-tight text-[#0C1E34]">
          1. Zvolte typ zdroje
        </h2>
        <p className="mt-1 text-sm text-[#475569]">
          Vyberte, zda chcete zasadit do kontextu článek s vlastní webovou adresou, nebo příspěvek
          ze sociální sítě.
        </p>

        <div
          role="tablist"
          aria-label="Typ zdroje informace"
          className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-[#D5E2EC] bg-[#F4F7FA] p-1.5 sm:grid-cols-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={value.sourceType === "article"}
            onClick={() => handleSourceTypeChange("article")}
            disabled={isLoading}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              value.sourceType === "article"
                ? "bg-[#0C1E34] text-white shadow-sm"
                : "text-[#475569] hover:text-[#0C1E34]"
            }`}
          >
            <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Informace z článku (URL)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={value.sourceType === "social"}
            onClick={() => handleSourceTypeChange("social")}
            disabled={isLoading}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              value.sourceType === "social"
                ? "bg-[#0C1E34] text-white shadow-sm"
                : "text-[#475569] hover:text-[#0C1E34]"
            }`}
          >
            <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Příspěvek ze sociální sítě</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-6 border-t border-[#D5E2EC] pt-6">
        {value.sourceType === "article" ? (
          <>
            {/* Article URL (Required) */}
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <label htmlFor="article-url-input" className="text-sm font-semibold text-[#0C1E34]">
                  Odkaz na článek (URL)
                </label>
                <span className="text-xs font-medium text-[#065F46]">Povinné pole</span>
              </div>
              <input
                id="article-url-input"
                name="sourceUrl"
                type="url"
                inputMode="url"
                required
                value={value.sourceUrl}
                onChange={(e) => {
                  if (validationError) setValidationError(null);
                  onChange({ ...value, sourceUrl: e.target.value });
                }}
                placeholder="https://..."
                className="w-full min-h-[44px] rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-2.5 text-[15px] text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
              />
            </div>

            {/* Main point (Optional in article mode) */}
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor="article-main-point-input"
                  className="text-sm font-semibold text-[#0C1E34]"
                >
                  Co je podle tebe hlavní sdělení této informace?
                </label>
                <span className="text-xs text-[#64748B]">Volitelné</span>
              </div>
              <textarea
                id="article-main-point-input"
                name="mainPoint"
                rows={3}
                value={value.mainPoint}
                onChange={(e) => {
                  if (validationError) setValidationError(null);
                  onChange({ ...value, mainPoint: e.target.value });
                }}
                placeholder="Pokud chcete, shrňte vlastními slovy hlavní tezi nebo tvrzení, které vás v článku zaujalo..."
                className="w-full rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-3 text-[15px] leading-relaxed text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
              />
            </div>

            {/* Optional Author Name in article mode (helpful if site blocks automatic reading) */}
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor="article-author-input"
                  className="text-sm font-semibold text-[#0C1E34]"
                >
                  Jméno autora / redaktora
                </label>
                <span className="text-xs text-[#64748B]">
                  Volitelné · pokud ho web neumožní načíst automaticky
                </span>
              </div>
              <input
                id="article-author-input"
                name="authorName"
                type="text"
                value={value.authorName}
                onChange={(e) => onChange({ ...value, authorName: e.target.value })}
                placeholder="Zkopírujte jméno autora z článku, pokud jej chcete výslovně prověřit"
                className="w-full min-h-[44px] rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-2.5 text-[15px] text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
              />
            </div>
          </>
        ) : (
          <>
            {/* Social Media Main Point (Required) */}
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor="social-main-point-input"
                  className="text-sm font-semibold text-[#0C1E34]"
                >
                  Co je podle tebe hlavní sdělení této informace?
                </label>
                <span className="text-xs font-medium text-[#065F46]">Povinné pole</span>
              </div>
              <textarea
                id="social-main-point-input"
                name="mainPoint"
                rows={3}
                required
                value={value.mainPoint}
                onChange={(e) => {
                  if (validationError) setValidationError(null);
                  onChange({ ...value, mainPoint: e.target.value });
                }}
                placeholder="Shrňte vlastními slovy hlavní pointu, tvrzení nebo závěr příspěvku..."
                className="w-full rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-3 text-[15px] leading-relaxed text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
              />
            </div>

            {/* Author Name (Required) + Profile Name (Optional) */}
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor="author-name-input" className="text-sm font-semibold text-[#0C1E34]">
                    Jméno autora
                  </label>
                  <span className="text-xs font-medium text-[#065F46]">Povinné pole</span>
                </div>
                <input
                  id="author-name-input"
                  name="authorName"
                  type="text"
                  required
                  value={value.authorName}
                  onChange={(e) => {
                    if (validationError) setValidationError(null);
                    onChange({ ...value, authorName: e.target.value });
                  }}
                  placeholder="Jméno a příjmení nebo tvůrce"
                  className="w-full min-h-[44px] rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-2.5 text-[15px] text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
                />
              </div>

              <div>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor="profile-name-input" className="text-sm font-semibold text-[#0C1E34]">
                    Název profilu
                  </label>
                  <span className="text-xs text-[#64748B]">Volitelné</span>
                </div>
                <input
                  id="profile-name-input"
                  name="profileName"
                  type="text"
                  value={value.profileName}
                  onChange={(e) => onChange({ ...value, profileName: e.target.value })}
                  placeholder="Např. @profil nebo název stránky"
                  className="w-full min-h-[44px] rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-2.5 text-[15px] text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
                />
              </div>
            </div>

            {/* Social Post Text (Optional) */}
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor="social-post-text-input"
                  className="text-sm font-semibold text-[#0C1E34]"
                >
                  Text příspěvku
                </label>
                <span className="text-xs text-[#64748B]">Volitelné</span>
              </div>
              <textarea
                id="social-post-text-input"
                name="socialPostText"
                rows={4}
                value={value.socialPostText}
                onChange={(e) => onChange({ ...value, socialPostText: e.target.value })}
                placeholder="Můžete vložit doslovný text příspěvku ze sociální sítě..."
                className="w-full rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-3 text-[15px] leading-relaxed text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
              />
            </div>

            {/* Related Links (Optional, multi-link) */}
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-[#0C1E34]">
                  Další související odkazy
                </span>
                <span className="text-xs text-[#64748B]">Volitelné</span>
              </div>

              <div className="space-y-2.5">
                {value.relatedUrls.map((url, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="url"
                      inputMode="url"
                      aria-label={`Související odkaz ${idx + 1}`}
                      value={url}
                      onChange={(e) => handleRelatedUrlChange(idx, e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[44px] rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] px-4 py-2.5 text-[15px] text-[#0C1E34] placeholder:text-[#64748B] transition-colors focus:border-[#0C1E34] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0C1E34]/10"
                    />
                    {(value.relatedUrls.length > 1 || url.trim().length > 0) && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRelatedUrl(idx)}
                        aria-label={`Odebrat odkaz ${idx + 1}`}
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#D5E2EC] bg-[#F8FAFC] text-[#475569] transition-colors hover:border-[#0C1E34] hover:text-[#0C1E34] cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {value.relatedUrls.length < 10 && (
                <button
                  type="button"
                  onClick={handleAddRelatedUrl}
                  disabled={isLoading}
                  className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#0C1E34] hover:underline underline-offset-4 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Přidat další odkaz</span>
                </button>
              )}
            </div>
          </>
        )}

        {validationError && (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B]"
          >
            {validationError}
          </div>
        )}

        {isLimitExhausted && (
          <div
            role="status"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B]"
          >
            Bezplatný měsíční limit 500 analýz byl pro tento měsíc vyčerpán. Nové analýzy budou
            opět dostupné od začátku dalšího měsíce.
          </div>
        )}

        <div className="flex justify-end border-t border-[#D5E2EC] pt-5">
          <button
            type="submit"
            disabled={isLoading || isLimitExhausted}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0C1E34] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#16365C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C1E34] disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer whitespace-nowrap sm:w-auto"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Analyzuji v kontextu…</span>
              </>
            ) : (
              <>
                <span>Analyzovat v kontextu</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
