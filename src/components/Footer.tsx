export function Footer() {
  return (
    <footer className="border-t border-[#D5E2EC] bg-white/70 mt-16">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-[#0C1E34]">
            <span>Kontextio · </span>
            <a
              href="https://kalic6.github.io/osobni-portfolio/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[#78C0E0] underline-offset-4 transition-colors hover:text-[#16365C]"
            >
              Kateřina Kalivodová
            </a>
            <span> · </span>
            <a
              href="https://www.instagram.com/neztrat_se_v_info/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[#10B981] underline-offset-4 transition-colors hover:text-[#16365C]"
            >
              @neztrat_se_v_info
            </a>
          </p>
          <p className="text-sm text-[#475569]">
            Od informačního chaosu k porozumění a kontextu.
          </p>
        </div>
      </div>
    </footer>
  );
}
