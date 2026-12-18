// The mandatory statistical disclaimer. Shown as a banner and in the footer.

export const DISCLAIMER_TEXT = "Ye statistical estimate hai, guarantee nahi.";

export function DisclaimerBanner({ className = "" }: { className?: string }) {
  return (
    <div
      role="note"
      className={`flex items-start gap-2.5 rounded-lg border border-[var(--saffron-line)] border-l-[3px] border-l-[var(--saffron)] bg-[var(--saffron-soft)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#5b3a12] ${className}`}
    >
      <span
        aria-hidden
        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--saffron)] text-[10px] font-bold text-[var(--saffron)]"
      >
        !
      </span>
      <span>
        <strong className="font-semibold">Disclaimer:</strong> {DISCLAIMER_TEXT} Ye model sirf Kohli ki ODI
        innings aur curated context factors par based hai — ise prediction ya betting advice na samjhein.
      </span>
    </div>
  );
}

export function DisclaimerFooter() {
  return (
    <footer className="mt-16 border-t border-[var(--line)] bg-[var(--paper-2)]">
      <div className="tricolour opacity-80" aria-hidden />
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-7 text-xs leading-relaxed text-[var(--muted)] sm:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="font-display text-sm text-[var(--ink)]">
            Banaya ek cricket fan ne — chai, Cricsheet data aur bahut saare &ldquo;kya Kohli 100 tak pahunchega?&rdquo; sawaalon ke saath.
          </p>
          <p className="mt-2">
            <span className="font-semibold text-[var(--saffron)]">{DISCLAIMER_TEXT}</span> Data: Cricsheet ODI
            ball-by-ball (open data) + curated venue/pitch seed. Weather: Open-Meteo. Kohli ki photos Wikimedia Commons /
            Flickr se hain (CC BY / CC BY-SA / GODL-India) — credits{" "}
            <a href="/venues#photo-credits" className="font-semibold text-[var(--ink-2)] underline decoration-[var(--line-strong)] underline-offset-2 hover:text-[var(--ink)]">
              Venues page
            </a>{" "}
            par hain.
          </p>
        </div>
        <div className="sm:text-right">
          <p>Model v1.0 · Backtest numbers site par publish hain</p>
          <p className="mt-1">Educational project · betting ya prediction advice nahi</p>
          <p className="mt-1.5 text-[11px]">Numbers thoda idhar-udhar ho sakte hain — method aur caveats /model page par hain.</p>
        </div>
      </div>
    </footer>
  );
}
