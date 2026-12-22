import { useState } from 'react';
import { Check, Code2, Copy, Heart, HeartHandshake, Star } from 'lucide-react';
import { PLACEHOLDER_UPI_ID, REPO_DISPLAY, REPO_URL } from '../data/content';

export function SupportSection() {
  const [copied, setCopied] = useState(false);
  const [showDonationNote, setShowDonationNote] = useState(false);

  const handleCopyUpi = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(PLACEHOLDER_UPI_ID);
      } else {
        const temp = document.createElement('textarea');
        temp.value = PLACEHOLDER_UPI_ID;
        temp.setAttribute('readonly', '');
        temp.style.position = 'absolute';
        temp.style.left = '-9999px';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
    } catch {
      // Clipboard may be restricted in some sandboxed contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section
      id="support"
      className="max-w-[1200px] mx-auto px-6 py-14 border-t border-light-outline-variant"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {/* GitHub Star Card */}
        <article className="h-full rounded-md bg-white border border-light-outline-variant p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="inline-flex items-center gap-1.5 text-light-primary font-mono text-[12px] uppercase tracking-[0.06em]">
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Source</span>
            </div>
            <h2 className="font-headline text-[20px] leading-[26px] font-semibold tracking-[-0.015em] text-light-on-surface">
              Star on GitHub
            </h2>
            <p className="font-body text-[14px] leading-[20px] text-light-on-surface-variant">
              Inspect the client-side alpha-unblending source code, report edge cases, or fork the
              repository for your own workflow.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-sm bg-light-primary-container text-white font-label text-[14px] font-semibold hover:bg-light-primary transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
            >
              <Star className="w-4 h-4" aria-hidden="true" />
              <span>Star on GitHub</span>
            </a>
            <span className="font-mono text-[12px] text-light-on-surface-variant break-all">
              {REPO_DISPLAY}
            </span>
          </div>
        </article>

        {/* Donation / Placeholder UPI Card */}
        <article className="h-full rounded-md bg-light-surface-container-low border border-light-outline-variant p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="inline-flex items-center gap-1.5 text-light-secondary font-mono text-[12px] uppercase tracking-[0.06em]">
              <HeartHandshake className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Support (Placeholder)</span>
            </div>
            <h2 className="font-headline text-[20px] leading-[26px] font-semibold tracking-[-0.015em] text-light-on-surface">
              Buy a Coffee / Donate
            </h2>
            <p className="font-body text-[14px] leading-[20px] text-light-on-surface-variant">
              Keep this tool free and ad-free. Below are placeholder donation details—replace with
              real payment links before publishing.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-sm bg-white border border-light-outline-variant">
              <div className="flex flex-col min-w-0">
                <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-light-on-surface-variant">
                  Placeholder UPI ID
                </span>
                <span className="font-mono text-[13px] text-light-on-surface truncate">
                  {PLACEHOLDER_UPI_ID}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyUpi}
                aria-label="Copy placeholder UPI ID"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-label text-[12px] font-semibold hover:bg-light-surface-container transition-colors duration-state-change shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-light-secondary" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <button
              type="button"
              id="donation-placeholder"
              onClick={() => setShowDonationNote((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-sm bg-white border border-light-outline-variant text-light-on-surface font-label text-[14px] font-semibold hover:bg-light-surface-container transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <Heart className="w-4 h-4 text-light-primary" aria-hidden="true" />
              <span>Placeholder Donation Link</span>
            </button>

            {showDonationNote && (
              <p className="font-body text-[12px] text-light-on-surface-variant text-center pt-1">
                Replace <span className="font-mono">{PLACEHOLDER_UPI_ID}</span> and this button URL
                with your real donation page before publishing.
              </p>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
