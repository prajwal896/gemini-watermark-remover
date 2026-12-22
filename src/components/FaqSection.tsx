import { ChevronDown } from 'lucide-react';
import { FAQ_ITEMS } from '../data/content';

export function FaqSection() {
  return (
    <section
      id="faq"
      className="max-w-[1200px] mx-auto px-6 py-14 border-t border-light-outline-variant"
    >
      <div className="mb-6">
        <span className="block font-mono text-[12px] uppercase tracking-[0.06em] text-light-primary mb-2">
          FAQ
        </span>
        <h2 className="font-headline text-[28px] leading-[34px] font-bold tracking-[-0.02em] text-light-on-surface">
          Frequently Asked Questions
        </h2>
      </div>

      <div className="rounded-md bg-white border border-light-outline-variant divide-y divide-light-outline-variant overflow-hidden">
        {FAQ_ITEMS.map((item) => (
          <details key={item.id} open={item.defaultOpen} className="group">
            <summary className="flex items-center justify-between gap-4 px-6 py-4 cursor-pointer list-none font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface hover:bg-light-surface-container-low/50 transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-light-primary">
              <span>{item.question}</span>
              <ChevronDown
                className="w-4 h-4 shrink-0 text-light-on-surface-variant transition-transform duration-state-change group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="px-6 pb-4 pt-1">
              <p className="font-body text-[14px] leading-[22px] text-light-on-surface-variant max-w-[78ch]">
                {item.answer}
              </p>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
