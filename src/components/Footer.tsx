import { REPO_URL } from '../data/content';

export function Footer() {
  return (
    <footer className="bg-[#FFFBFA] border-t border-light-outline-variant py-6">
      <div className="max-w-[1200px] mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5 max-w-xl">
          <span className="font-headline text-[15px] font-bold tracking-[-0.01em] text-light-on-surface">
            SparkleClear
          </span>
          <p className="font-body text-[13px] leading-[18px] text-light-on-surface-variant">
            100% client-side Gemini &amp; Nano Banana watermark remover. Independent open-source
            utility, not affiliated with Google LLC.
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-5 shrink-0"
        >
          <a
            href="#workbench"
            className="font-label text-[13px] font-semibold text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            Tool
          </a>
          <a
            href="#how-it-works"
            className="font-label text-[13px] font-semibold text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            How It Works
          </a>
          <a
            href="#faq"
            className="font-label text-[13px] font-semibold text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            FAQ
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-label text-[13px] font-semibold text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
