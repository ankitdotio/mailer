import { siteConfig } from "@/lib/site";
import { Container, PageHero } from "./primitives";

export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

/** Shared layout for legal pages: hero, sticky table of contents, readable prose. */
export function LegalPage({ title, path, intro, sections }: { title: string; path: string; intro: string; sections: LegalSection[] }) {
  return (
    <>
      <PageHero
        eyebrow="Legal"
        title={title}
        description={intro}
        crumbs={[
          { name: "Legal", path },
          { name: title, path },
        ].slice(1)}
      />
      <Container>
        <div className="grid gap-12 py-16 lg:grid-cols-[220px_1fr]">
          <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-fg-subtle">On this page</p>
            <ol className="mt-3 space-y-1.5 text-sm">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="text-fg-muted hover:text-fg">
                    {i + 1}. {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <article className="max-w-[720px]">
            <p className="text-sm text-fg-subtle">Last updated: {siteConfig.policiesUpdated}</p>
            <div role="note" className="mt-4 rounded-lg border border-warning-border bg-warning-soft px-4 py-3 text-sm text-fg">
              Draft pending legal review. Final terms will be published before Mailer opens to the public.
            </div>
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} className="scroll-mt-24 pt-10">
                <h2 className="text-xl font-semibold tracking-[-0.01em] text-fg">
                  {i + 1}. {s.title}
                </h2>
                <div className="mt-3 space-y-4 text-base leading-7 text-fg-muted [&_a]:text-accent-fg [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-fg">{s.body}</div>
              </section>
            ))}
          </article>
        </div>
      </Container>
    </>
  );
}
