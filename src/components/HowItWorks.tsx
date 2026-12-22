import { HOW_IT_WORKS_STEPS } from '../data/content';

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="max-w-[1200px] mx-auto px-6 py-14 border-t border-light-outline-variant"
    >
      <div className="max-w-[680px] mb-6">
        <span className="block font-mono text-[12px] uppercase tracking-[0.06em] text-light-primary mb-2">
          Process
        </span>
        <h2 className="font-headline text-[28px] leading-[34px] font-bold tracking-[-0.02em] text-light-on-surface mb-2">
          How It Works
        </h2>
        <p className="font-body text-[16px] leading-[24px] text-light-on-surface-variant">
          Instead of blurring corners with generative AI, SparkleClear reverses the white sparkle
          alpha blend mathematically inside your browser.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {HOW_IT_WORKS_STEPS.map((item) => (
          <article
            key={item.step}
            className="h-full rounded-md bg-white border border-light-outline-variant p-6 flex flex-col gap-2"
          >
            <span className="font-mono text-[12px] uppercase tracking-[0.06em] text-light-primary tabular-nums">
              {item.step}
            </span>
            <h3 className="font-headline text-[18px] leading-[24px] font-semibold tracking-[-0.01em] text-light-on-surface">
              {item.title}
            </h3>
            <p className="font-body text-[14px] leading-[20px] text-light-on-surface-variant">
              {item.description}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
