import { AlertTriangle } from "lucide-react";

interface AiDisclaimerProps {
  compact?: boolean;
}

export function AiDisclaimer({ compact = false }: AiDisclaimerProps) {
  return (
    <aside
      aria-label="Upozornění na limity umělé inteligence"
      className={`rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] text-[#78350F] ${
        compact ? "p-4 sm:p-5" : "p-5 sm:p-6"
      }`}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]"
          aria-hidden="true"
        />
        <p className="text-xs leading-relaxed sm:text-sm">
          <strong className="font-semibold text-[#78350F]">Upozornění: </strong>
          Umělá inteligence se může mýlit, zkreslovat souvislosti nebo nesprávně interpretovat
          nalezené texty. To, že aplikace u tvrzení uvede odkaz na zdroj, ještě neznamená, že se
          daná informace v odkazovaném textu skutečně nachází nebo že je pravdivá. Všechny
          klíčové informace si prosím ověřte osobně rozkliknutím uvedených zdrojů.
        </p>
      </div>
    </aside>
  );
}
