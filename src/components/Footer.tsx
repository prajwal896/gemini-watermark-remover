import { REPO_URL } from '../data/content';

export function Footer() {
  return (
    <footer className="bg-light-surface-container-low border-t border-light-outline-variant py-gutter-xl">
      <div className="max-w-6xl mx-auto px-page-margin flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs max-w-xl">
          <span className="font-headline text-title-md text-light-on-surface">SparkleClear</span>
          <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
            100% client-side Gemini &amp; Nano Banana watermark remover. Independent open-source
            utility, not affiliated with Google LLC.
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-gutter-lg shrink-0"
        >
          <a
            href="#workbench"
            className="font-body text-label-md text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            Tool
          </a>
          <a
            href="#how-it-works"
            className="font-body text-label-md text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            How It Works
          </a>
          <a
            href="#faq"
            className="font-body text-label-md text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            FAQ
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-body text-label-md text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change whitespace-nowrap"
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
