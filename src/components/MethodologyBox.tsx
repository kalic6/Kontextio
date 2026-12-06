import { useState } from "react";
import { ChevronDown } from "lucide-react";

const STEPS = [
  {
    number: "01",
    title: "Zastavení a formulace pointy",
    description:
      "Uživatel nejprve sám shrne, co si z informace odnesl, čímž zpomalí automatickou reakci před sdílením.",
  },
  {
    number: "02",
    title: "Vyhledání širšího kontextu",
    description:
      "Aplikace provede cílené vyhledávání faktů a souvislostí k tématu (dotaz 1).",
  },
  {
    number: "03",
    title: "Prověření autora a jeho zájmů",
    description:
      "Pokud je znám autor nebo médium, aplikace samostatně dohledá jeho pozadí a možnou zainteresovanost (dotaz 2).",
  },
  {
    number: "04",
    title: "Propojení bez moralizování",
    description:
      "Jazykový model zjištěné podklady syntetizuje do přehledné struktury bez toho, aby uživateli diktoval, co si má myslet.",
  },
  {
    number: "05",
    title: "Vědomé rozhodnutí o sdílení",
    description:
      "Na závěr položí otázky, které pomohou zvážit smysl a dopad dalšího šíření informace.",
  },
];

export function MethodologyBox() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <section
      id="metodika"
      aria-labelledby="metodika-toggle"
      className="rounded-2xl border border-[#D5E2EC] bg-white scroll-mt-20"
    >
      <button
        id="metodika-toggle"
        type="button"
        aria-expanded={isOpen}
        aria-controls="metodika-content"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full min-h-[52px] items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-[#F8FAFC] rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C1E34] cursor-pointer"
      >
        <div>
          <span className="block text-sm font-bold text-[#0C1E34] sm:text-base">
            Jak aplikace pracuje a jaká je její metodika
          </span>
          <span className="mt-0.5 block text-xs text-[#475569]">
            Pět kroků od zpomalení reakce přes dohledání souvislostí až po vlastní rozhodnutí
          </span>
        </div>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-[#475569] transition-transform duration-200 ${
            isOpen ? "rotate-180 text-[#0C1E34]" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div id="metodika-content" className="border-t border-[#D5E2EC] px-6 py-5">
          <ol className="space-y-4">
            {STEPS.map((step) => (
              <li key={step.number} className="flex items-start gap-3.5">
                <span className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#065F46]">
                  {step.number}.
                </span>
                <p className="text-sm leading-relaxed text-[#334155]">
                  <strong className="font-semibold text-[#0C1E34]">{step.title}: </strong>
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
