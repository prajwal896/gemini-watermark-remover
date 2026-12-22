import { HOW_IT_WORKS_STEPS } from '../data/content';

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="bg-light-surface-container-low border-y border-light-outline-variant py-section"
    >
      <div className="max-w-6xl mx-auto px-page-margin">
        <div className="max-w-2xl mb-gutter-xl">
          <h2 className="font-headline text-headline-lg text-light-on-surface mb-gutter-sm text-balance">
            How It Works
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Instead of guessing missing background pixels with generative blur, SparkleClear
            reverses the alpha-blending formula directly in your browser.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <article
              key={item.step}
              className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-sm"
            >
              <span className="font-mono text-mono-md text-light-primary tabular-nums">
                {item.step}
              </span>
              <h3 className="font-headline text-title-lg text-light-on-surface">{item.title}</h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                {item.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
