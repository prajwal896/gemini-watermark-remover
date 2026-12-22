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
      // Clipboard may be restricted in some sandboxed contexts; still show confirmation UI
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section id="support" className="max-w-6xl mx-auto px-page-margin py-section">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
        {/* GitHub Star Card */}
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="inline-flex items-center gap-gutter-xs text-light-primary font-body text-label-md">
              <Code2 className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Open Source Repository</span>
            </div>
            <h2 className="font-headline text-headline-md text-light-on-surface">Star on GitHub</h2>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              Verify the client-side watermark-healing source code, report edge cases, or fork the
              project for your own workflow.
            </p>
          </div>
          <div className="pt-gutter-sm flex flex-wrap items-center gap-gutter-md">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded-md bg-light-primary text-light-on-primary font-body text-label-lg hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2"
            >
              <Star className="w-5 h-5" aria-hidden="true" />
              <span>Star on GitHub</span>
            </a>
            <span className="font-mono text-mono-sm text-light-on-surface-variant break-all">
              {REPO_DISPLAY}
            </span>
          </div>
        </article>

        {/* Donation / Placeholder UPI Card */}
        <article className="h-full rounded-md bg-light-surface-container-low border border-light-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <div className="inline-flex items-center gap-gutter-xs text-light-secondary font-body text-label-md">
              <HeartHandshake className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Support the Creator (Placeholder)</span>
            </div>
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Buy a Coffee / Donate
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              Keep this tool free and ad-free. Below are placeholder donation details—replace with
              real payment links before publishing.
            </p>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm p-gutter-sm rounded-sm bg-light-surface-container-lowest border border-light-outline-variant">
              <div className="flex flex-col min-w-0">
                <span className="font-body text-label-md text-light-on-surface-variant">
                  Placeholder UPI ID
                </span>
                <span className="font-mono text-mono-md text-light-on-surface truncate">
                  {PLACEHOLDER_UPI_ID}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyUpi}
                aria-label="Copy placeholder UPI ID"
                className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-body text-label-md hover:bg-light-surface-container transition-colors duration-state-change shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-light-secondary" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <button
              type="button"
              id="donation-placeholder"
              onClick={() => setShowDonationNote((prev) => !prev)}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-label-lg hover:bg-light-surface-container transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <Heart className="w-[18px] h-[18px] text-light-primary" aria-hidden="true" />
              <span>Placeholder Donation Link</span>
            </button>

            {showDonationNote && (
              <p className="font-body text-body-sm text-light-on-surface-variant text-center pt-1">
                Replace <span className="font-mono text-mono-sm">{PLACEHOLDER_UPI_ID}</span> and this
                button URL with your real donation page before publishing.
              </p>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
