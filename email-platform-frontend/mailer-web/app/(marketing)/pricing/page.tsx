import { ScrollRegion } from "@mailer/ui";
import { Check, Minus } from "lucide-react";
import { pricingFaqs } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { Container, CtaSection, FaqList, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { PricingCards } from "@/components/marketing/sections";

export const metadata = pageMetadata({
  title: "Pricing in INR",
  description:
    "Mailer pricing in Indian rupees: a Free plan, Starter, Growth and custom Scale plans. Amazon SES delivery, connected mailboxes and analytics on every plan. GST invoices.",
  path: "/pricing",
});

type Cell = string | boolean;
const table: { group: string; rows: [string, Cell, Cell, Cell, Cell][] }[] = [
  {
    group: "Volume",
    rows: [
      ["Emails per month", "3,000", "25,000", "1,00,000", "Custom"],
      ["Contacts", "500", "5,000", "25,000", "Custom"],
      ["Verified domains", "1", "3", "10", "Unlimited"],
      ["Connected mailboxes", "1", "3", "10", "Unlimited"],
      ["Team members", "1", "3", "10", "Unlimited"],
    ],
  },
  {
    group: "Sending",
    rows: [
      ["Amazon SES delivery", true, true, true, true],
      ["Gmail, Outlook and Zoho connectors", true, true, true, true],
      ["Scheduling with timezones", true, true, true, true],
      ["Segments", false, true, true, true],
      ["Mailer footer removed", false, true, true, true],
    ],
  },
  {
    group: "Insights and developers",
    rows: [
      ["Campaign analytics", true, true, true, true],
      ["Reputation dashboards", false, true, true, true],
      ["REST API", false, false, true, true],
      ["Webhooks", false, false, true, true],
      ["Roles and audit log", false, false, true, true],
    ],
  },
  {
    group: "Support",
    rows: [
      ["Help centre and email support", true, true, true, true],
      ["Priority support", false, false, true, true],
      ["Dedicated onboarding", false, false, false, true],
    ],
  },
];

function CellView({ v }: { v: Cell }) {
  if (v === true) return <Check className="mx-auto size-4 text-accent" aria-label="Included" />;
  if (v === false) return <Minus className="mx-auto size-4 text-fg-placeholder" aria-label="Not included" />;
  return <span className="tabular">{v}</span>;
}

export default function PricingPage() {
  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="Plans that grow with your sending"
        description="Every plan includes Amazon SES delivery, Gmail, Outlook and Zoho connectors, campaign analytics and automatic suppression. Prices in INR, excluding GST."
        crumbs={[{ name: "Pricing", path: "/pricing" }]}
      >
        <PricingCards headingLevel={2} />
      </PageHero>

      <Section labelledBy="compare-title">
        <Container>
          <SectionHeading id="compare-title" title="Compare plans" />
          <ScrollRegion label="Plan comparison table" className="mt-12 rounded-xl border border-line bg-surface shadow-xs">
            <table className="w-full min-w-[720px] text-base">
              <caption className="sr-only">Plan comparison</caption>
              <thead className="sticky top-0 bg-subtle">
                <tr className="text-sm text-fg">
                  <th scope="col" className="w-1/3 px-5 py-3 text-left font-medium">
                    <span className="sr-only">Feature</span>
                  </th>
                  {["Free", "Starter", "Growth", "Scale"].map((p) => (
                    <th key={p} scope="col" className="px-5 py-3 text-center font-semibold">
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              {table.map((g) => (
                <tbody key={g.group}>
                  <tr>
                    <th colSpan={5} scope="colgroup" className="border-t border-line bg-canvas px-5 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.06em] text-fg-subtle">
                      {g.group}
                    </th>
                  </tr>
                  {g.rows.map(([label, ...cells]) => (
                    <tr key={label} className="border-t border-line-subtle">
                      <th scope="row" className="px-5 py-3 text-left font-normal text-fg-muted">
                        {label}
                      </th>
                      {cells.map((c, i) => (
                        <td key={i} className="px-5 py-3 text-center text-fg">
                          <CellView v={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </ScrollRegion>
          <p className="mt-4 text-sm text-fg-subtle">
            Connected-mailbox volume is also limited by each provider&apos;s own policies. New accounts have a lower daily sending limit until account review is complete.
          </p>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="faq-title">
        <Container size="prose">
          <SectionHeading id="faq-title" title="Pricing FAQs" />
          <div className="mt-10">
            <FaqList faqs={pricingFaqs} />
          </div>
        </Container>
      </Section>

      <CtaSection title="Start on the Free plan" description="Verify a domain, import contacts and send your first campaign. Upgrade only when you need more." />
    </>
  );
}
