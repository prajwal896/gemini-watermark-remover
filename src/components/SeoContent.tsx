import { SEO_ARTICLES } from '../data/content';

export function SeoContent() {
  return (
    <section className="max-w-6xl mx-auto px-page-margin py-section">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-xl">
        {SEO_ARTICLES.map((article) => (
          <article key={article.title} className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-headline-md text-light-on-surface text-balance">
              {article.title}
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              {article.body}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
