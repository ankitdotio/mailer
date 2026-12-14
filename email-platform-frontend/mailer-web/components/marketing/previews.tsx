"use client";

import * as React from "react";
import {
  BarChart3,
  CheckCircle2,
  Globe,
  Inbox,
  LayoutDashboard,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  AreaChart,
  Badge,
  BarList,
  Button,
  CampaignStatusBadge,
  ChartLegend,
  Checkbox,
  DeliverabilityIndicator,
  EmailPreview,
  MetricCard,
  NavItem,
  NavSection,
  ProviderBadge,
  ProviderLogo,
  SendingProviderSelector,
  Stepper,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
} from "@mailer/ui";
import { useCases } from "@/lib/content";

/* ---------- Window chrome ---------- */
export function AppWindow({ children, className, url = "app.mailer" }: { children: React.ReactNode; className?: string; url?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-line bg-surface shadow-[0_24px_64px_-16px_rgb(17_24_39/0.25),0_0_0_1px_rgb(17_24_39/0.02)]", className)}>
      <div className="flex h-9 items-center gap-2 border-b border-line bg-subtle px-3">
        <span className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#FF5F57]" />
          <span className="size-2.5 rounded-full bg-[#FEBC2E]" />
          <span className="size-2.5 rounded-full bg-[#28C840]" />
        </span>
        <span className="mx-auto rounded-md bg-surface px-3 py-0.5 text-2xs text-fg-subtle ring-1 ring-line">{url}</span>
        <span className="w-10" />
      </div>
      {children}
    </div>
  );
}

const days = ["20 Nov", "21 Nov", "22 Nov", "23 Nov", "24 Nov", "25 Nov", "26 Nov", "27 Nov", "28 Nov", "29 Nov", "30 Nov", "1 Dec", "2 Dec", "3 Dec"];
const sample = {
  delivered: [4200, 4800, 4600, 5200, 6100, 5900, 7200, 6800, 7400, 8100, 7900, 8600, 9200, 9800],
  opened: [1600, 1900, 1750, 2100, 2500, 2300, 2900, 2700, 3000, 3300, 3100, 3500, 3700, 4000],
  clicked: [240, 300, 280, 330, 410, 380, 480, 450, 500, 540, 520, 590, 620, 660],
};

/* ---------- Hero dashboard ---------- */
export function HeroProductPreview() {
  return (
    <div className="relative">
      <AppWindow>
        <div className="flex">
          <aside className="hidden w-48 shrink-0 border-r border-line bg-subtle p-3 md:block" aria-hidden inert>
            <div className="mb-3 flex items-center gap-2 rounded-md px-2 py-1.5">
              <span className="flex size-6 items-center justify-center rounded-md bg-accent text-2xs font-bold text-white">B</span>
              <span className="text-sm font-semibold text-fg">Brand</span>
            </div>
            <NavSection>
              <NavItem icon={<LayoutDashboard />} label="Home" />
              <NavItem icon={<Send />} label="Campaigns" active />
              <NavItem icon={<Users />} label="Contacts" />
              <NavItem icon={<BarChart3 />} label="Analytics" />
            </NavSection>
            <NavSection title="Sending">
              <NavItem icon={<Globe />} label="Domains" />
              <NavItem icon={<Inbox />} label="Mailboxes" />
              <NavItem icon={<Settings />} label="Settings" />
            </NavSection>
          </aside>
          <div className="min-w-0 flex-1 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-fg-subtle">Campaigns</p>
                <p className="text-lg font-semibold tracking-[-0.01em] text-fg">December product update</p>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                <CampaignStatusBadge state="sending" />
                <ProviderBadge provider="ses" identity="news@mail.brand.com" />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard label="Delivered" value="18,204" delta={2.1} trend={sample.delivered.slice(-7)} />
              <MetricCard label="Open rate" value="41.2%" delta={3.4} trend={[33, 35, 36, 38, 39, 40, 41]} />
              <MetricCard label="Click rate" value="6.8%" delta={1.2} className="hidden lg:flex" trend={[5.1, 5.6, 5.8, 6.1, 6.4, 6.6, 6.8]} />
              <MetricCard label="Bounce rate" value="0.82%" delta={-0.4} invertDelta className="hidden lg:flex" trend={[1.4, 1.2, 1.1, 1, 0.9, 0.85, 0.82]} />
            </div>
            <div className="mt-3 rounded-lg border border-line p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-fg">Engagement</p>
                <ChartLegend series={[{ name: "Delivered", values: [] }, { name: "Opened", values: [] }, { name: "Clicked", values: [] }]} />
              </div>
              <AreaChart
                title="Sample engagement chart"
                height={170}
                labels={days}
                series={[
                  { name: "Delivered", values: sample.delivered },
                  { name: "Opened", values: sample.opened },
                  { name: "Clicked", values: sample.clicked },
                ]}
              />
            </div>
          </div>
        </div>
      </AppWindow>
      {/* Floating detail cards */}
      <div className="absolute -left-6 bottom-10 hidden w-64 animate-[float-y_6s_ease-in-out_infinite] rounded-xl border border-line bg-raised p-3.5 shadow-lg xl:block" aria-hidden>
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-full bg-success-soft text-success">
            <ShieldCheck className="size-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-fg">mail.brand.com</p>
            <p className="text-xs text-fg-subtle">DKIM · SPF · DMARC passing</p>
          </div>
        </div>
      </div>
      <div className="absolute -right-8 -top-8 hidden w-64 animate-[float-y_7s_ease-in-out_infinite_1s] rounded-xl border border-line bg-raised p-3.5 shadow-lg xl:block" aria-hidden>
        <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-fg-subtle">Sending route</p>
        <div className="mt-2 space-y-2">
          <div className="flex items-center gap-2 rounded-md bg-accent-soft px-2 py-1.5 ring-1 ring-accent-border">
            <ProviderLogo provider="ses" size={22} />
            <span className="flex-1 text-xs font-medium text-fg">Amazon SES</span>
            <CheckCircle2 className="size-3.5 text-accent" />
          </div>
          <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
            <ProviderLogo provider="gmail" size={22} />
            <span className="flex-1 text-xs text-fg-muted">Gmail · outreach only</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Campaign builder (interactive) ---------- */
const steps = [
  { id: "recipients", label: "Recipients", description: "12,480 contacts" },
  { id: "sender", label: "Sender", description: "Route + identity" },
  { id: "content", label: "Content", description: "HTML + preview" },
  { id: "review", label: "Review", description: "Checks + schedule" },
];

const builderHtml = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;color:#111827"><div style="font-weight:700;color:#4F46E5">Brand</div><h1 style="font-size:22px;line-height:1.3;margin:20px 0 10px">Hi Priya, here's what shipped in December</h1><p style="font-size:15px;line-height:1.6;color:#374151">Faster imports, scheduled sends in your timezone and a new analytics view.</p><a href="#" style="display:inline-block;margin:14px 0;background:#4F46E5;color:#fff;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:600;font-size:14px">See what's new</a><p style="font-size:12px;color:#6B7280;margin-top:28px;border-top:1px solid #E5E7EB;padding-top:14px">Brand Pvt Ltd · Noida, India · <a href="#" style="color:#6B7280">Unsubscribe</a></p></div>`;

export function CampaignBuilderPreview() {
  const [step, setStep] = React.useState(1);
  const [route, setRoute] = React.useState("ses");
  return (
    <AppWindow url="app.mailer / campaigns / new">
      <div className="border-b border-line p-4 sm:p-5">
        <div className="hidden sm:block">
          <Stepper steps={steps} current={step} />
        </div>
        <div className="flex flex-wrap gap-2 sm:mt-4" role="tablist" aria-label="Builder steps">
          {steps.map((s, i) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={step === i}
              onClick={() => setStep(i)}
              className={cn(
                "rounded-full px-3 py-1 text-sm font-medium outline-none transition-colors focus-visible:shadow-[var(--ring-focus)]",
                step === i ? "bg-accent text-white" : "bg-subtle text-fg-muted hover:text-fg",
              )}
            >
              {i + 1}. {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-[380px] p-4 sm:p-6" role="tabpanel">
        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ["Newsletter subscribers", "12,480 contacts · list", true],
              ["Signed up in last 30 days", "1,912 contacts · segment", false],
              ["Customers in Delhi NCR", "3,104 contacts · segment", false],
              ["Webinar attendees", "842 contacts · list", false],
            ].map(([n, d, on]) => (
              <div key={n as string} className={cn("rounded-lg border p-4", on ? "border-accent bg-accent-soft/50 ring-1 ring-accent" : "border-line")}>
                <p className="text-base font-medium text-fg">{n}</p>
                <p className="text-sm text-fg-muted">{d}</p>
              </div>
            ))}
            <div className="sm:col-span-2 rounded-lg bg-subtle p-4 text-sm text-fg-muted">
              <p>
                <span className="tabular font-semibold text-fg">12,480</span> selected · <span className="tabular">214</span> suppressed (bounced, unsubscribed or complained) will be skipped
                automatically.
              </p>
            </div>
          </div>
        )}
        {step === 1 && (
          <SendingProviderSelector
            value={route}
            onValueChange={setRoute}
            recipientCount={12480}
            fromAddress={route === "ses" ? "news@mail.brand.com" : "priya@brand.com"}
            routes={[
              { id: "ses", provider: "ses", identity: "mail.brand.com", eligibility: { status: "eligible", note: "Within today's quota" } },
              { id: "gmail", provider: "gmail", identity: "priya@brand.com", eligibility: { status: "blocked", reason: "Mailboxes can't send Broadcast campaigns" } },
              { id: "ms", provider: "microsoft", identity: "sales@brand.com", eligibility: { status: "blocked", reason: "Mailboxes can't send Broadcast campaigns" } },
            ]}
          />
        )}
        {step === 2 && (
          <div className="-m-2 sm:-m-4">
            <EmailPreview
              fromName="Brand"
              fromEmail="news@mail.brand.com"
              subject="Here's what shipped in December"
              previewText="Faster imports, scheduled sends and a new analytics view"
              provider="ses"
              html={builderHtml}
            />
          </div>
        )}
        {step === 3 && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2.5">
              <p className="text-sm font-semibold text-fg">Pre-send checks</p>
              {[
                ["Unsubscribe link and footer present", true],
                ["All 6 links resolve", true],
                ["Images have alt text", true],
                ["Email size 64 KB (under 100 KB)", true],
                ["Sending domain verified (DKIM, DMARC)", true],
              ].map(([t]) => (
                <p key={t as string} className="flex items-center gap-2 text-sm text-fg">
                  <CheckCircle2 className="size-4 text-success" aria-hidden /> {t}
                </p>
              ))}
            </div>
            <div className="rounded-lg border border-line p-4">
              <p className="text-sm font-semibold text-fg">Summary</p>
              <dl className="mt-3 space-y-2 text-sm">
                {[
                  ["Recipients", "12,266 after suppression"],
                  ["Route", "Amazon SES · mail.brand.com"],
                  ["From", "Brand <news@mail.brand.com>"],
                  ["Schedule", "Tue 9 Dec, 10:00 IST"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-fg-subtle">{k}</dt>
                    <dd className="text-right font-medium text-fg">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 flex gap-2">
                <Button variant="secondary" size="sm">
                  Send test
                </Button>
                <Button size="sm" leadingIcon={<Send />}>
                  Schedule
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppWindow>
  );
}

/* ---------- Analytics preview (interactive) ---------- */
export function AnalyticsPreview() {
  const [range, setRange] = React.useState("14d");
  const n = range === "7d" ? 7 : 14;
  const slice = <T,>(a: T[]) => a.slice(-n);
  return (
    <AppWindow url="app.mailer / analytics">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-fg-subtle">
            <Search className="size-3.5" aria-hidden /> All campaigns · all routes
          </div>
          <Tabs value={range} onValueChange={setRange}>
            <TabsList variant="segmented" aria-label="Date range">
              <TabsTrigger value="7d">7 days</TabsTrigger>
              <TabsTrigger value="14d">14 days</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="rounded-lg border border-line p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-fg">Delivered, opened, clicked</p>
            <ChartLegend series={[{ name: "Delivered", values: [] }, { name: "Opened", values: [] }, { name: "Clicked", values: [] }]} />
          </div>
          <AreaChart
            title="Sample analytics chart"
            height={190}
            labels={slice(days)}
            series={[
              { name: "Delivered", values: slice(sample.delivered) },
              { name: "Opened", values: slice(sample.opened) },
              { name: "Clicked", values: slice(sample.clicked) },
            ]}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-line p-4">
            <p className="mb-3 text-sm font-semibold text-fg">Top links</p>
            <BarList
              items={[
                { label: "brand.com/whats-new", value: 1840 },
                { label: "brand.com/pricing", value: 920 },
                { label: "brand.com/docs/imports", value: 610 },
              ]}
            />
          </div>
          <DeliverabilityIndicator label="Complaint rate" value={0.03} warnAt={0.05} criticalAt={0.1} sample="Last 7 days, SES routes" />
        </div>
      </div>
    </AppWindow>
  );
}

/* ---------- Route explainer: verified domain vs connected mailbox ---------- */
export function SendingModels() {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="reveal relative overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
        <div aria-hidden className="absolute -right-16 -top-16 size-48 rounded-full bg-[radial-gradient(closest-side,rgb(194_65_12/0.12),transparent)]" />
        <Badge tone="accent" icon={<Globe />}>
          Verified domain
        </Badge>
        <h3 className="mt-4 text-xl font-semibold tracking-[-0.01em] text-fg">Send at scale through Amazon SES</h3>
        <p className="mt-2 text-base leading-7 text-fg-muted">
          You prove you control a domain by adding DNS records. Mailer then sends on its behalf through Amazon SES, with delivery, bounce and complaint events reported back.
        </p>
        <div className="mt-5 flex items-center gap-3 rounded-lg bg-subtle p-3">
          <ProviderLogo provider="ses" size={36} />
          <div className="text-sm">
            <p className="font-medium text-fg">news@mail.brand.com</p>
            <p className="text-fg-subtle">Campaigns · newsletters · transactional · API</p>
          </div>
        </div>
        <ul className="mt-5 space-y-2 text-sm text-fg-muted">
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />Full delivery, bounce and complaint events</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />Volume set by your plan and account review</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />Your mailboxes stay where they are</li>
        </ul>
      </div>
      <div className="reveal relative overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
        <Badge tone="secondary" icon={<Inbox />}>
          Connected mailbox
        </Badge>
        <h3 className="mt-4 text-xl font-semibold tracking-[-0.01em] text-fg">Send personally from Gmail, Outlook or Zoho</h3>
        <p className="mt-2 text-base leading-7 text-fg-muted">
          You approve send-only access with the provider&apos;s own sign-in. Mailer sends as you, so messages sit in your Sent folder and replies reach your inbox.
        </p>
        <div className="mt-5 flex items-center gap-2 rounded-lg bg-subtle p-3">
          <ProviderLogo provider="gmail" size={36} />
          <ProviderLogo provider="microsoft" size={36} />
          <ProviderLogo provider="zoho" size={36} />
          <div className="ml-1 text-sm">
            <p className="font-medium text-fg">priya@brand.com</p>
            <p className="text-fg-subtle">One-to-one · small outreach · tests</p>
          </div>
        </div>
        <ul className="mt-5 space-y-2 text-sm text-fg-muted">
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />Send-only permission, no inbox reading</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />Provider limits apply; Mailer caps daily volume lower</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />Not available for bulk or newsletter campaigns</li>
        </ul>
      </div>
    </div>
  );
}

/* ---------- Interactive feature explorer (homepage) ---------- */
const featureTabs = [
  {
    id: "domains",
    title: "Guided domain setup",
    body: "Copy-ready DNS records, per-host guides and live checks for DKIM, MAIL FROM and DMARC.",
  },
  {
    id: "contacts",
    title: "Clean contact imports",
    body: "Map columns, record consent, and skip duplicates, invalid addresses and suppressed contacts automatically.",
  },
  {
    id: "routes",
    title: "Clear sending routes",
    body: "Every sender shows its provider. Ineligible routes explain why before you hit send.",
  },
  {
    id: "safety",
    title: "Built-in list hygiene",
    body: "Hard bounces and complaints are suppressed on every route. One-click unsubscribe is added to every campaign.",
  },
];

export function FeatureExplorer() {
  const [active, setActive] = React.useState("domains");
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
      <div role="tablist" aria-label="Product features" aria-orientation="vertical" className="space-y-2">
        {featureTabs.map((f) => (
          <button
            key={f.id}
            role="tab"
            id={`ft-${f.id}`}
            aria-selected={active === f.id}
            aria-controls="ft-panel"
            onClick={() => setActive(f.id)}
            className={cn(
              "w-full rounded-xl border p-5 text-left outline-none transition-[background-color,border-color,box-shadow] duration-200 focus-visible:shadow-[var(--ring-focus)]",
              active === f.id ? "border-accent-border bg-surface shadow-md" : "border-transparent hover:bg-surface/70",
            )}
          >
            <p className={cn("text-base font-semibold", active === f.id ? "text-fg" : "text-fg-muted")}>{f.title}</p>
            <p className="mt-1 text-sm leading-6 text-fg-muted">{f.body}</p>
          </button>
        ))}
      </div>
      <div id="ft-panel" role="tabpanel" aria-labelledby={`ft-${active}`} className="min-w-0">
        <AppWindow>
          <div key={active} className="min-h-[340px] animate-fade-in p-5">
            {active === "domains" && <DomainMini />}
            {active === "contacts" && <ImportMini />}
            {active === "routes" && <RoutesMini />}
            {active === "safety" && <SafetyMini />}
          </div>
        </AppWindow>
      </div>
    </div>
  );
}

function DomainMini() {
  const rows = [
    ["CNAME", "abcd._domainkey.mail.brand.com", "DKIM", true],
    ["MX", "bounce.mail.brand.com", "MAIL FROM", true],
    ["TXT", "bounce.mail.brand.com", "SPF", true],
    ["TXT", "_dmarc.brand.com", "DMARC", false],
  ] as const;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-mono text-base font-medium text-fg">mail.brand.com</p>
        <Badge tone="info" dot pulse>
          Verifying
        </Badge>
      </div>
      <div className="mt-4 overflow-hidden rounded-lg border border-line">
        {rows.map(([t, h, p, ok]) => (
          <div key={h + p} className="flex items-center gap-3 border-b border-line-subtle px-3 py-2.5 last:border-0">
            {ok ? <CheckCircle2 className="size-4 text-success" aria-label="Found" /> : <span className="size-4 animate-spin rounded-full border-2 border-info/30 border-t-info" role="img" aria-label="Checking" />}
            <span className="w-14 font-mono text-xs font-semibold text-fg">{t}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted">{h}</span>
            <span className="hidden text-xs text-fg-subtle sm:inline">{p}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-fg-subtle">Checking again automatically. DNS changes can take up to 48 hours.</p>
    </div>
  );
}

function ImportMini() {
  return (
    <div className="space-y-4">
      <p className="text-sm font-semibold text-fg">Import summary · newsletter.csv</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["12,480", "Imported", "text-success-fg"],
          ["96", "Invalid", "text-danger-fg"],
          ["310", "Duplicates", "text-fg-muted"],
          ["214", "Already suppressed", "text-warning-fg"],
        ].map(([n, l, c]) => (
          <div key={l} className="rounded-lg border border-line p-3">
            <p className={cn("tabular text-xl font-semibold", c)}>{n}</p>
            <p className="text-xs text-fg-subtle">{l}</p>
          </div>
        ))}
      </div>
      <Checkbox checked label="These contacts agreed to receive email from Brand" description="Confirmed by Priya Sharma · 3 Dec 2026, 11:42 IST" />
    </div>
  );
}

function RoutesMini() {
  return (
    <div className="space-y-2.5">
      {[
        ["ses", "Brand Newsletter", "news@mail.brand.com", <Badge key="a" tone="success" dot>Eligible</Badge>],
        ["gmail", "Priya Sharma", "priya@brand.com", <Badge key="b" tone="success" dot>Eligible · outreach</Badge>],
        ["microsoft", "Brand Sales", "sales@brand.com", <Badge key="c" tone="danger" dot>Reconnect</Badge>],
        ["zoho", "Support", "support@brand.in", <Badge key="d" tone="success" dot>Eligible</Badge>],
      ].map(([p, n, e, b]) => (
        <div key={e as string} className="flex items-center gap-3 rounded-lg border border-line p-3">
          <ProviderLogo provider={p as "ses"} size={32} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-fg">{n as string}</p>
            <p className="truncate text-xs text-fg-subtle">{e as string}</p>
          </div>
          {b as React.ReactNode}
        </div>
      ))}
    </div>
  );
}

function SafetyMini() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <DeliverabilityIndicator label="Bounce rate" value={0.82} warnAt={2} criticalAt={5} />
      <DeliverabilityIndicator label="Complaint rate" value={0.03} warnAt={0.05} criticalAt={0.1} />
      <div className="rounded-lg border border-line p-4 sm:col-span-2">
        <p className="text-sm font-semibold text-fg">Recently suppressed</p>
        <ul className="mt-2 space-y-1.5 text-sm">
          {[
            ["r•••@example.in", "Hard bounce", "danger"],
            ["a•••@example.com", "Unsubscribed (one-click)", "neutral"],
            ["k•••@example.org", "Spam complaint", "danger"],
          ].map(([e, r, t]) => (
            <li key={e} className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-fg-muted">{e}</span>
              <Badge size="sm" tone={t as "danger"}>
                {r}
              </Badge>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ---------- Use cases (interactive) ---------- */


export function UseCaseTabs() {
  const [active, setActive] = React.useState(useCases[0]!.id);
  const uc = useCases.find((u) => u.id === active)!;
  return (
    <div>
      <div role="tablist" aria-label="Use cases" className="flex flex-wrap justify-center gap-2">
        {useCases.map((u) => (
          <button
            key={u.id}
            role="tab"
            aria-selected={active === u.id}
            aria-controls="uc-panel"
            onClick={() => setActive(u.id)}
            className={cn(
              "rounded-full border px-4 py-2 text-base font-medium outline-none transition-colors focus-visible:shadow-[var(--ring-focus)]",
              active === u.id ? "border-fg bg-fg text-canvas" : "border-line bg-surface text-fg-muted hover:text-fg",
            )}
          >
            {u.label}
          </button>
        ))}
      </div>
      <div id="uc-panel" role="tabpanel" key={uc.id} className="mx-auto mt-10 grid max-w-[960px] animate-fade-in gap-8 rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-10 md:grid-cols-[1.3fr_1fr]">
        <div>
          <h3 className="text-2xl font-semibold tracking-[-0.015em] text-fg">{uc.title}</h3>
          <p className="mt-3 text-base leading-7 text-fg-muted">{uc.body}</p>
        </div>
        <ul className="space-y-3 self-center">
          {uc.points.map((p) => (
            <li key={p} className="flex gap-2.5 text-base text-fg">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
