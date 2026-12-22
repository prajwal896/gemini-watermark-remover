import { ChevronDown } from 'lucide-react';
import { FAQ_ITEMS } from '../data/content';

export function FaqSection() {
  return (
    <section
      id="faq"
      className="bg-light-surface-container-low border-y border-light-outline-variant py-section"
    >
      <div className="max-w-4xl mx-auto px-page-margin">
        <h2 className="font-headline text-headline-lg text-light-on-surface mb-gutter-lg text-balance">
          Frequently Asked Questions
        </h2>

        <div className="flex flex-col gap-gutter-sm">
          {FAQ_ITEMS.map((item) => (
            <details
              key={item.id}
              open={item.defaultOpen}
              className="group rounded-md bg-light-surface-container-lowest border border-light-outline-variant"
            >
              <summary className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md cursor-pointer list-none font-body text-title-md text-light-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-md">
                <span>{item.question}</span>
                <ChevronDown
                  className="w-5 h-5 shrink-0 text-light-on-surface-variant transition-transform duration-state-change group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="px-gutter-lg pb-gutter-md pt-gutter-sm border-t border-light-outline-variant">
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  {item.answer}
                </p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
