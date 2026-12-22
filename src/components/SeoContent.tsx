import { SEO_ARTICLES } from '../data/content';

export function SeoContent() {
  return (
    <section className="max-w-[1200px] mx-auto px-6 pb-14">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
        {SEO_ARTICLES.map((article) => (
          <article
            key={article.title}
            className="rounded-md bg-light-surface-container-low border border-light-outline-variant p-6 flex flex-col gap-2"
          >
            <h2 className="font-headline text-[20px] leading-[26px] font-semibold tracking-[-0.015em] text-light-on-surface">
              {article.title}
            </h2>
            <p className="font-body text-[14px] leading-[22px] text-light-on-surface-variant">
              {article.body}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
