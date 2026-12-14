"use client";

import * as React from "react";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Inbox,
  LayoutDashboard,
  Mail,
  MailPlus,
  Moon,
  MoreHorizontal,
  MousePointerClick,
  Pencil,
  Plus,
  Send,
  Settings,
  Sun,
  Trash2,
  Upload,
  Users,
  Copy,
  Download,
  Globe,
} from "lucide-react";
import {
  Alert,
  AreaChart,
  Badge,
  Banner,
  BarChart,
  BarList,
  Breadcrumbs,
  Button,
  CampaignActivityTimeline,
  CampaignLifecycle,
  CampaignStatusBadge,
  Card,
  CardHeader,
  ChartLegend,
  Checkbox,
  ConfirmDialog,
  ConnectionStatus,
  CopyField,
  DataTable,
  DeliverabilityIndicator,
  DnsRecordTable,
  DomainVerificationStatus,
  Drawer,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
  EmailPreview,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Kbd,
  MetricCard,
  Modal,
  NavItem,
  NavSection,
  OAuthConnectionCard,
  Pagination,
  ProgressBar,
  ProgressRing,
  ProviderBadge,
  ProviderCard,
  ProviderLogo,
  QuotaMeter,
  RadioGroup,
  SearchInput,
  Select,
  SenderIdentitySelector,
  SendingProviderSelector,
  Skeleton,
  Spinner,
  Stepper,
  SuccessState,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toast,
  ToastProvider,
  Tooltip,
  TooltipProvider,
  palette,
  typeScale,
  motion,
  layout,
  useToast,
  type Column,
  type CampaignState,
} from "@mailer/ui";
import { LogoMark } from "@/components/marketing/logo";
import { useTheme } from "@/components/theme-toggle";

/* ---------- page scaffolding ---------- */

const sections = [
  ["foundations", "Foundations"],
  ["colour", "Colour"],
  ["typography", "Typography"],
  ["spacing", "Spacing & layout"],
  ["elevation", "Borders, radius, shadow"],
  ["icons", "Icons"],
  ["motion", "Motion"],
  ["buttons", "Buttons"],
  ["inputs", "Inputs & search"],
  ["selection", "Selects & choices"],
  ["navigation", "Tabs & navigation"],
  ["cards", "Cards & metrics"],
  ["table", "Data table"],
  ["badges", "Status badges"],
  ["overlays", "Modals & drawers"],
  ["feedback", "Toasts & alerts"],
  ["progress", "Progress & loading"],
  ["charts", "Charts"],
  ["states", "Empty, error, success"],
  ["providers", "Providers & connections"],
  ["domains", "Domain verification"],
  ["senders", "Sender & routing"],
  ["campaigns", "Campaign status"],
  ["usage", "Quota & deliverability"],
  ["preview", "Email preview"],
  ["timeline", "Activity timeline"],
] as const;

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-b border-line py-12 first:pt-4 last:border-0">
      <h2 className="text-xl font-semibold tracking-[-0.01em] text-fg">{title}</h2>
      {description && <p className="mt-1 max-w-2xl text-base text-fg-muted">{description}</p>}
      <div className="mt-6 space-y-6">{children}</div>
    </section>
  );
}

function Specimen({ label, children, className }: { label?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      {label && <p className="mb-2 text-2xs font-medium uppercase tracking-[0.06em] text-fg-subtle">{label}</p>}
      <div className="rounded-lg border border-dashed border-line-strong/70 bg-surface p-5">{children}</div>
    </div>
  );
}

const states = ["Default", "Hover", "Focus", "Active", "Disabled", "Loading", "Error", "Success"] as const;

/* ---------- data ---------- */

type Row = { id: string; name: string; state: CampaignState; provider: "ses" | "gmail" | "microsoft" | "zoho"; sent: number; open: number; click: number; date: string };
const rows: Row[] = [
  { id: "1", name: "December product update", state: "sending", provider: "ses", sent: 18420, open: 41.2, click: 6.8, date: "3 Dec 2026" },
  { id: "2", name: "Diwali offer — returning customers", state: "sent", provider: "ses", sent: 52310, open: 38.4, click: 5.1, date: "28 Oct 2026" },
  { id: "3", name: "Partner intro follow-ups", state: "sent", provider: "gmail", sent: 46, open: 63.0, click: 21.7, date: "26 Nov 2026" },
  { id: "4", name: "Q1 webinar invite", state: "scheduled", provider: "ses", sent: 0, open: 0, click: 0, date: "9 Jan 2027" },
  { id: "5", name: "Renewal reminders", state: "paused", provider: "microsoft", sent: 120, open: 52.5, click: 9.2, date: "1 Dec 2026" },
  { id: "6", name: "Onboarding nudge v2", state: "draft", provider: "zoho", sent: 0, open: 0, click: 0, date: "—" },
];

const columns: Column<Row>[] = [
  {
    id: "name",
    header: "Campaign",
    sortValue: (r) => r.name,
    cell: (r) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-fg">{r.name}</p>
        <p className="text-xs text-fg-subtle">{r.date}</p>
      </div>
    ),
  },
  { id: "status", header: "Status", cell: (r) => <CampaignStatusBadge state={r.state} /> },
  { id: "route", header: "Sent via", cell: (r) => <ProviderBadge provider={r.provider} />, hideBelow: "md" },
  { id: "sent", header: "Sent", align: "right", sortValue: (r) => r.sent, cell: (r) => (r.sent ? r.sent.toLocaleString("en-IN") : "—") },
  { id: "open", header: "Open rate", align: "right", sortValue: (r) => r.open, cell: (r) => (r.sent ? `${r.open.toFixed(1)}%` : "—"), hideBelow: "sm" },
  { id: "click", header: "Click rate", align: "right", sortValue: (r) => r.click, cell: (r) => (r.sent ? `${r.click.toFixed(1)}%` : "—"), hideBelow: "sm" },
];

const days = ["27 Nov", "28 Nov", "29 Nov", "30 Nov", "1 Dec", "2 Dec", "3 Dec", "4 Dec", "5 Dec", "6 Dec", "7 Dec", "8 Dec", "9 Dec", "10 Dec"];

const emailHtml = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;color:#111827">
<div style="font-weight:700;font-size:18px;color:#4F46E5">Brand</div>
<h1 style="font-size:24px;line-height:1.3;margin:24px 0 12px">Your December product update</h1>
<p style="font-size:15px;line-height:1.6;color:#374151">Hi Priya, here is what shipped this month: faster imports, scheduled sends in your timezone and a new analytics view.</p>
<a href="#" style="display:inline-block;margin:16px 0;background:#4F46E5;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;font-size:14px">See what's new</a>
<p style="font-size:12px;color:#6B7280;margin-top:32px;border-top:1px solid #E5E7EB;padding-top:16px">Brand Pvt Ltd · 4th Floor, Sector 62, Noida 201309<br/>You're receiving this because you subscribed. <a href="#" style="color:#6B7280">Unsubscribe</a></p></div>`;

/* ---------- main ---------- */

export function DesignSystemPreview() {
  const [theme, setThemePref] = useTheme();
  const setTheme = (f: (t: "light" | "dark") => "light" | "dark") => setThemePref(f(theme));

  return (
    <TooltipProvider>
      <ToastProvider>
        <div className="min-h-dvh bg-canvas">
          <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
            <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 md:px-8">
              <LogoMark size={24} />
              <p className="text-base font-semibold text-fg">Mailer Design System</p>
              <Badge tone="accent" size="sm">
                v0.1
              </Badge>
              <div className="ml-auto flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={theme === "light" ? <Moon /> : <Sun />}
                  onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
                >
                  {theme === "light" ? "Dark" : "Light"} theme
                </Button>
              </div>
            </div>
          </header>
          <div className="mx-auto flex max-w-[1400px] gap-10 px-4 md:px-8">
            <nav aria-label="Sections" className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-52 shrink-0 overflow-y-auto py-8 lg:block">
              <ul className="space-y-0.5">
                {sections.map(([id, label]) => (
                  <li key={id}>
                    <a href={`#${id}`} className="block rounded-md px-2 py-1 text-sm text-fg-muted transition-colors hover:bg-hover hover:text-fg">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <main className="min-w-0 flex-1 pb-24">
              <Intro />
              <ColourSection />
              <TypographySection />
              <SpacingSection />
              <ElevationSection />
              <IconSection />
              <MotionSection />
              <ButtonSection />
              <InputSection />
              <SelectionSection />
              <NavigationSection />
              <CardSection />
              <TableSection />
              <BadgeSection />
              <OverlaySection />
              <FeedbackSection />
              <ProgressSection />
              <ChartSection />
              <StatesSection />
              <ProviderSection />
              <DomainSection />
              <SenderSection />
              <CampaignSection />
              <UsageSection />
              <PreviewSection />
              <TimelineSection />
            </main>
          </div>
        </div>
      </ToastProvider>
    </TooltipProvider>
  );
}

function Intro() {
  return (
    <section id="foundations" className="relative overflow-hidden pb-6 pt-12">
      <div className="pointer-events-none absolute -top-24 left-0 h-72 w-full bg-[image:var(--gradient-glow)]" aria-hidden />
      <p className="relative text-2xs font-medium uppercase tracking-[0.08em] text-accent-fg">Foundations</p>
      <h1 className="relative mt-2 max-w-3xl text-4xl font-semibold tracking-[-0.025em] text-fg">
        Calm, precise, and always clear about where an email goes.
      </h1>
      <p className="relative mt-3 max-w-2xl text-md text-fg-muted">
        Mailer&apos;s interface is quiet by default and rich where it matters: data, sending routes and status. Every colour has a role, every state is visible, and
        every component works in light and dark themes, by keyboard and with a screen reader.
      </p>
      <div className="relative mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Clarity over decoration", "Colour carries meaning (status, provider, accent), never ornament."],
          ["Show the route", "Every send shows its provider and identity. No hidden routing."],
          ["States are first-class", "Hover, focus, active, disabled, loading, error and success on every control."],
          ["Accessible by default", "WCAG 2.2 AA contrast, visible focus, reduced-motion support."],
        ].map(([t, d]) => (
          <Card key={t} padding="sm">
            <p className="text-sm font-semibold text-fg">{t}</p>
            <p className="mt-1 text-sm text-fg-muted">{d}</p>
          </Card>
        ))}
      </div>
    </section>
  );
}

function Swatch({ name, value, varName, light }: { name: string; value?: string; varName?: string; light?: boolean }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="h-14" style={{ background: varName ? `var(${varName})` : value }} />
      <div className="px-3 py-2">
        <p className="text-sm font-medium text-fg">{name}</p>
        <p className="font-mono text-2xs text-fg-subtle">{varName ?? value}</p>
        {light === undefined ? null : null}
      </div>
    </div>
  );
}

function Ramp({ name, scale }: { name: string; scale: Record<string | number, string> }) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-fg">{name}</p>
      <div className="flex overflow-hidden rounded-lg border border-line">
        {Object.entries(scale).map(([k, v]) => (
          <div key={k} className="min-w-0 flex-1">
            <div className="h-12" style={{ background: v }} />
            <div className="bg-surface px-1.5 py-1.5">
              <p className="text-2xs font-medium text-fg">{k}</p>
              <p className="truncate font-mono text-[10px] text-fg-subtle">{v}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ColourSection() {
  return (
    <Section
      id="colour"
      title="Colour"
      description="Indigo is the single primary accent; violet is secondary, used for highlights and data. Neutrals are cool slate. Components consume semantic roles, never raw hex, so dark mode is automatic."
    >
      <div className="space-y-5">
        <Ramp name="Primary — Indigo" scale={palette.primary} />
        <Ramp name="Secondary — Violet" scale={palette.secondary} />
        <Ramp name="Neutral — Slate" scale={palette.neutral} />
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-fg">Semantic roles (switch theme to compare)</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Swatch name="Canvas" varName="--bg-canvas" />
          <Swatch name="Surface" varName="--bg-surface" />
          <Swatch name="Subtle" varName="--bg-subtle" />
          <Swatch name="Border" varName="--border-default" />
          <Swatch name="Text" varName="--fg-default" />
          <Swatch name="Text muted" varName="--fg-muted" />
          <Swatch name="Accent" varName="--accent" />
          <Swatch name="Accent soft" varName="--accent-subtle" />
          <Swatch name="Success" varName="--success" />
          <Swatch name="Warning" varName="--warning" />
          <Swatch name="Danger" varName="--danger" />
          <Swatch name="Info" varName="--info" />
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-fg">Provider identity tints and chart palette</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-10">
          <Swatch name="SES" varName="--provider-ses" />
          <Swatch name="Gmail" varName="--provider-gmail" />
          <Swatch name="Microsoft" varName="--provider-microsoft" />
          <Swatch name="Zoho" varName="--provider-zoho" />
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Swatch key={i} name={`Chart ${i}`} varName={`--chart-${i}`} />
          ))}
        </div>
      </div>
      <Alert tone="info" title="Contrast rules">
        Status text uses the darker <code className="font-mono">-fg</code> role (e.g. warning text is #B45309, not #D97706) so every label meets 4.5:1 on its soft background. The
        #D97706 amber is kept for icons, bars and dots. Provider colours always appear with the provider name.
      </Alert>
    </Section>
  );
}

function TypographySection() {
  return (
    <Section id="typography" title="Typography" description="Geist Sans for UI and Geist Mono for code, DNS records and IDs. 14px is the application body size; 16px for marketing and long-form. Tabular numbers in every metric.">
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        {typeScale.map((t) => (
          <div key={t.token} className="flex flex-col gap-1 border-b border-line-subtle px-5 py-3 last:border-0 md:flex-row md:items-baseline md:gap-6">
            <div className="w-44 shrink-0">
              <p className="font-mono text-xs text-fg">{t.token}</p>
              <p className="text-2xs text-fg-subtle">
                {t.px}/{t.lh} · {t.weight} · {t.tracking}
              </p>
            </div>
            <p
              className="min-w-0 truncate text-fg"
              style={{ fontSize: t.px, lineHeight: `${t.lh}px`, fontWeight: t.weight, letterSpacing: t.tracking, textTransform: t.token === "text-2xs" ? "uppercase" : undefined }}
            >
              {t.use} — Send with confidence
            </p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Specimen label="Mono">
          <p className="font-mono text-sm text-fg">mailer._domainkey.mail.brand.com</p>
          <p className="mt-1 font-mono text-sm text-fg-muted">msg_01JEX6K2Q8 · 0102019384a1-ses</p>
        </Specimen>
        <Specimen label="Numbers">
          <p className="tabular text-3xl font-semibold tracking-[-0.02em] text-fg">1,24,580</p>
          <p className="text-sm text-fg-muted">Indian digit grouping via toLocaleString(&quot;en-IN&quot;)</p>
        </Specimen>
      </div>
    </Section>
  );
}

function SpacingSection() {
  const scale = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24];
  return (
    <Section id="spacing" title="Spacing, grid and layout" description="4px base unit. Components use 4–24px; layouts use 24–96px. A 12-column grid on desktop, 8 on tablet, 4 on mobile.">
      <Specimen label="Spacing scale (Tailwind step → px)">
        <div className="space-y-1.5">
          {scale.map((s) => (
            <div key={s} className="flex items-center gap-4">
              <span className="w-14 font-mono text-xs text-fg-subtle">{s} · {s * 4}px</span>
              <span className="h-3 rounded-xs bg-accent/70" style={{ width: s * 4 }} />
            </div>
          ))}
        </div>
      </Specimen>
      <div className="grid gap-4 lg:grid-cols-2">
        <Specimen label="App shell">
          <div className="flex h-48 overflow-hidden rounded-md border border-line text-2xs text-fg-subtle">
            <div className="flex w-1/4 items-center justify-center border-r border-line bg-subtle">Sidebar {layout.sidebar.expanded}px</div>
            <div className="flex flex-1 flex-col">
              <div className="flex h-8 items-center border-b border-line px-2">Top bar {layout.topbar}px</div>
              <div className="flex flex-1 items-center justify-center">Content · max {layout.content.max}px · gutter 32px</div>
            </div>
          </div>
        </Specimen>
        <Specimen label="12-column grid · 24px gutters">
          <div className="grid h-48 grid-cols-12 gap-1.5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="rounded-xs bg-accent-soft ring-1 ring-inset ring-accent-border" />
            ))}
          </div>
        </Specimen>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-subtle text-left text-xs text-fg-subtle">
            <tr>
              <th className="px-4 py-2 font-medium">Breakpoint</th>
              <th className="px-4 py-2 font-medium">Min width</th>
              <th className="px-4 py-2 font-medium">Columns</th>
              <th className="px-4 py-2 font-medium">Gutter / margin</th>
              <th className="px-4 py-2 font-medium">Navigation</th>
            </tr>
          </thead>
          <tbody className="text-fg">
            {[
              ["Mobile", "0", "4", "16px", "Bottom sheet menu, sidebar hidden"],
              ["Tablet (md)", "768px", "8", "24px", "Collapsed 64px icon sidebar"],
              ["Desktop (lg)", "1024px", "12", "32px", "Expanded 248px sidebar"],
              ["Wide (xl)", "1280px", "12", "32px", "Content capped at 1280px"],
            ].map((r) => (
              <tr key={r[0]} className="border-t border-line-subtle">
                {r.map((c) => (
                  <td key={c} className="px-4 py-2">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function ElevationSection() {
  return (
    <Section id="elevation" title="Borders, radius and shadows" description="1px borders define structure; shadows are reserved for things that float. Radius grows with component size.">
      <div className="grid gap-4 md:grid-cols-3">
        <Specimen label="Borders">
          <div className="space-y-3">
            <div className="rounded-md border border-line-subtle p-3 text-sm text-fg-muted">Subtle — dividers inside cards</div>
            <div className="rounded-md border border-line p-3 text-sm text-fg-muted">Default — cards, inputs, tables</div>
            <div className="rounded-md border border-line-strong p-3 text-sm text-fg-muted">Strong — hover, emphasis</div>
            <div className="rounded-md border border-dashed border-line-strong p-3 text-sm text-fg-muted">Dashed — drop zones</div>
          </div>
        </Specimen>
        <Specimen label="Radius">
          <div className="grid grid-cols-3 gap-3">
            {[
              ["xs", 4, "Checkbox, kbd"],
              ["sm", 6, "Tooltip, tag"],
              ["md", 8, "Button, input"],
              ["lg", 12, "Card, table"],
              ["xl", 16, "Modal"],
              ["full", 999, "Badge, avatar"],
            ].map(([n, r, u]) => (
              <div key={n as string} className="text-center">
                <div className="mx-auto size-12 border border-accent-border bg-accent-soft" style={{ borderRadius: Math.min(Number(r), 24) }} />
                <p className="mt-1.5 text-xs font-medium text-fg">{n} · {r === 999 ? "∞" : `${r}px`}</p>
                <p className="text-2xs text-fg-subtle">{u}</p>
              </div>
            ))}
          </div>
        </Specimen>
        <Specimen label="Shadows" className="md:col-span-1">
          <div className="grid grid-cols-2 gap-4">
            {[
              ["xs", "Buttons, inputs"],
              ["sm", "Cards on hover"],
              ["md", "Dropdowns"],
              ["lg", "Popovers, toasts"],
              ["xl", "Modals, drawers"],
            ].map(([s, u]) => (
              <div key={s} className="rounded-lg bg-raised p-3" style={{ boxShadow: `var(--shadow-${s})` }}>
                <p className="text-xs font-medium text-fg">shadow-{s}</p>
                <p className="text-2xs text-fg-subtle">{u}</p>
              </div>
            ))}
          </div>
        </Specimen>
      </div>
    </Section>
  );
}

function IconSection() {
  const icons = [LayoutDashboard, Send, Users, Inbox, Globe, BarChart3, Settings, Bell, Mail, MailPlus, Upload, Download, Copy, Pencil, Trash2, MousePointerClick, AlertTriangle, Plus];
  return (
    <Section
      id="icons"
      title="Icons"
      description="Lucide, 1.75px stroke on a 24px grid. 16px inline and in buttons, 20px in navigation, 24px in empty states. Icons never carry meaning alone: pair with text or an aria-label."
    >
      <Specimen>
        <div className="grid grid-cols-6 gap-4 sm:grid-cols-9 lg:grid-cols-[repeat(18,minmax(0,1fr))]">
          {icons.map((I, i) => (
            <div key={i} className="flex flex-col items-center gap-1.5">
              <span className="flex size-10 items-center justify-center rounded-md border border-line bg-subtle text-fg-muted">
                <I className="size-5" strokeWidth={1.75} />
              </span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex items-end gap-6 text-fg">
          {[16, 20, 24].map((s) => (
            <div key={s} className="flex flex-col items-center gap-1">
              <Send style={{ width: s, height: s }} strokeWidth={1.75} />
              <span className="text-2xs text-fg-subtle">{s}px</span>
            </div>
          ))}
        </div>
      </Specimen>
    </Section>
  );
}

function MotionSection() {
  const [on, setOn] = React.useState(false);
  return (
    <Section id="motion" title="Motion" description="Motion explains change; it never decorates. Short, standard-eased, and replaced by instant transitions when the user prefers reduced motion.">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <table className="w-full text-sm">
            <tbody>
              {Object.entries(motion.duration).map(([k, v]) => (
                <tr key={k} className="border-b border-line-subtle last:border-0">
                  <td className="px-4 py-2 font-mono text-xs text-fg">{k}</td>
                  <td className="tabular px-4 py-2 text-fg">{v}ms</td>
                  <td className="px-4 py-2 text-fg-muted">
                    {{ instant: "Press feedback", fast: "Hover, colour", base: "Fade, tooltip", moderate: "Drawer, modal", slow: "Progress, charts" }[k]}
                  </td>
                </tr>
              ))}
              {Object.entries(motion.easing).map(([k, v]) => (
                <tr key={k} className="border-b border-line-subtle last:border-0">
                  <td className="px-4 py-2 font-mono text-xs text-fg">ease-{k}</td>
                  <td colSpan={2} className="px-4 py-2 font-mono text-2xs text-fg-muted">
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Specimen label="Try it">
          <div className="flex flex-col items-start gap-4">
            <Button variant="secondary" onClick={() => setOn((v) => !v)}>
              Toggle
            </Button>
            <div className="h-10 w-full rounded-md bg-subtle p-1">
              <div
                className="h-full w-1/3 rounded-sm bg-accent transition-transform duration-[240ms] ease-[var(--ease-standard)]"
                style={{ transform: on ? "translateX(200%)" : "none" }}
              />
            </div>
            <Switch checked={on} onCheckedChange={setOn} label="Spring easing on the switch thumb" />
          </div>
        </Specimen>
      </div>
    </Section>
  );
}

function StateRow({ render }: { render: (s: (typeof states)[number]) => React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4 xl:grid-cols-8">
      {states.map((s) => (
        <div key={s} className="flex min-w-0 flex-col gap-2">
          <span className="text-2xs font-medium uppercase tracking-[0.06em] text-fg-subtle">{s}</span>
          {render(s)}
        </div>
      ))}
    </div>
  );
}

function ButtonSection() {
  const { toast } = useToast();
  const variants = ["primary", "secondary", "outline", "ghost", "danger", "danger-soft"] as const;
  return (
    <Section id="buttons" title="Buttons and icon buttons" description="One primary action per view. Loading keeps the button's width; success confirms briefly before returning to default.">
      <Specimen label="Variants">
        <div className="flex flex-wrap items-center gap-3">
          <Button leadingIcon={<Plus />}>New campaign</Button>
          <Button variant="secondary" leadingIcon={<Upload />}>
            Import contacts
          </Button>
          <Button variant="outline">Send test</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger" leadingIcon={<Trash2 />}>
            Delete
          </Button>
          <Button variant="danger-soft">Disconnect</Button>
          <Button variant="link">View docs</Button>
        </div>
      </Specimen>
      <Specimen label="Sizes">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
          <Tooltip content="Edit">
            <IconButton label="Edit" icon={<Pencil />} variant="secondary" />
          </Tooltip>
          <Tooltip content="More actions">
            <IconButton label="More actions" icon={<MoreHorizontal />} />
          </Tooltip>
          <IconButton label="Delete" icon={<Trash2 />} variant="danger-soft" size="sm" />
        </div>
      </Specimen>
      {variants.slice(0, 3).map((v) => (
        <Specimen key={v} label={`States · ${v}`}>
          <StateRow
            render={(s) => (
              <Button
                variant={v}
                size="sm"
                forceState={s === "Hover" ? "hover" : s === "Focus" ? "focus" : s === "Active" ? "active" : undefined}
                disabled={s === "Disabled"}
                loading={s === "Loading"}
                success={s === "Success"}
                className={s === "Error" ? "!border-danger !ring-1 !ring-danger" : undefined}
              >
                {s === "Success" ? "Sent" : s === "Error" ? "Retry send" : "Send test"}
              </Button>
            )}
          />
        </Specimen>
      ))}
      <Specimen label="Live: async action">
        <AsyncDemo onDone={(ok) => toast(ok ? { tone: "success", title: "Test email sent", description: "Delivered to priya@brand.com via Amazon SES." } : { tone: "danger", title: "Test send failed", description: "SES rejected the message: sender domain not verified." })} />
      </Specimen>
    </Section>
  );
}

function AsyncDemo({ onDone }: { onDone: (ok: boolean) => void }) {
  const [st, setSt] = React.useState<"idle" | "loading" | "success">("idle");
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        loading={st === "loading"}
        success={st === "success"}
        leadingIcon={<Send />}
        onClick={() => {
          setSt("loading");
          setTimeout(() => {
            setSt("success");
            onDone(true);
            setTimeout(() => setSt("idle"), 1600);
          }, 1200);
        }}
      >
        {st === "success" ? "Sent" : "Send test email"}
      </Button>
      <Button variant="secondary" onClick={() => onDone(false)}>
        Simulate failure
      </Button>
    </div>
  );
}

function InputSection() {
  const [q, setQ] = React.useState("diwali");
  return (
    <Section id="inputs" title="Inputs and search" description="Labels sit above fields. Hints explain format; errors say what to do next. Focus shows a 3px accent halo.">
      <Specimen label="States · text input">
        <StateRow
          render={(s) => (
            <Input
              size="sm"
              placeholder="mail.brand.com"
              defaultValue={s === "Default" || s === "Hover" || s === "Focus" ? "" : s === "Error" ? "brand" : "mail.brand.com"}
              forceState={s === "Hover" ? "hover" : s === "Focus" || s === "Active" ? "focus" : undefined}
              disabled={s === "Disabled"}
              loading={s === "Loading"}
              aria-invalid={s === "Error" || undefined}
              valid={s === "Success"}
              aria-label={`Domain, ${s}`}
            />
          )}
        />
      </Specimen>
      <div className="grid gap-4 lg:grid-cols-2">
        <Specimen label="Fields">
          <div className="space-y-4">
            <Field label="Sending domain" hint="Use a subdomain like mail.brand.com to keep marketing reputation separate." required>
              {(p) => <Input {...p} placeholder="mail.brand.com" />}
            </Field>
            <Field label="From address" error="Use an address on a verified domain, e.g. news@mail.brand.com.">
              {(p) => <Input {...p} defaultValue="news@gmail.com" />}
            </Field>
            <Field label="Website" success="Looks good">
              {(p) => <Input {...p} prefix="https://" defaultValue="brand.com" valid />}
            </Field>
            <Field label="Internal note" optional>
              {(p) => <Textarea {...p} placeholder="Only visible to your team" />}
            </Field>
          </div>
        </Specimen>
        <Specimen label="Search">
          <div className="space-y-4">
            <SearchInput placeholder="Search campaigns, contacts, domains…" shortcut="⌘K" aria-label="Global search" />
            <SearchInput value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} aria-label="Search campaigns" size="sm" />
            <p className="text-sm text-fg-muted">
              Shortcut hints use <Kbd>⌘</Kbd> <Kbd>K</Kbd> on macOS and <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> on Windows.
            </p>
            <CopyField value="mailer-api-key_live_••••••••••••7Qk2" />
          </div>
        </Specimen>
      </div>
    </Section>
  );
}

function SelectionSection() {
  const [plan, setPlan] = React.useState("broadcast");
  return (
    <Section id="selection" title="Selects, dropdowns, checkboxes, radios and switches">
      <Specimen label="States · select">
        <StateRow
          render={(s) => (
            <Select
              size="sm"
              aria-label={`Timezone, ${s}`}
              options={[
                { value: "ist", label: "Asia/Kolkata (IST)" },
                { value: "utc", label: "UTC" },
              ]}
              defaultValue={s === "Default" || s === "Hover" || s === "Focus" ? undefined : "ist"}
              forceState={s === "Hover" ? "hover" : s === "Focus" || s === "Active" ? "focus" : undefined}
              disabled={s === "Disabled" || s === "Loading"}
              aria-invalid={s === "Error"}
              placeholder={s === "Loading" ? "Loading…" : "Timezone"}
            />
          )}
        />
      </Specimen>
      <div className="grid gap-4 lg:grid-cols-3">
        <Specimen label="Select + dropdown menu">
          <div className="space-y-4">
            <Field label="List">
              {(p) => (
                <Select
                  {...p}
                  placeholder="Choose a list"
                  options={[
                    { value: "news", label: "Newsletter subscribers", description: "12,480 contacts" },
                    { value: "cust", label: "Customers", description: "3,912 contacts" },
                    { value: "beta", label: "Beta waitlist", description: "Empty", disabled: true },
                  ]}
                />
              )}
            </Field>
            <DropdownMenu>
              <DropdownTrigger asChild>
                <Button variant="secondary" trailingIcon={<MoreHorizontal />}>
                  Campaign actions
                </Button>
              </DropdownTrigger>
              <DropdownContent align="start">
                <DropdownLabel>Campaign</DropdownLabel>
                <DropdownItem icon={<Pencil />} shortcut="E">
                  Edit
                </DropdownItem>
                <DropdownItem icon={<Copy />} shortcut="D">
                  Duplicate
                </DropdownItem>
                <DropdownItem icon={<Download />}>Export report</DropdownItem>
                <DropdownSeparator />
                <DropdownItem icon={<Trash2 />} danger>
                  Delete
                </DropdownItem>
              </DropdownContent>
            </DropdownMenu>
          </div>
        </Specimen>
        <Specimen label="Checkboxes + switches">
          <div className="space-y-4">
            <Checkbox defaultChecked label="These contacts agreed to receive email from us" description="Required for every import. We store who confirmed and when." />
            <Checkbox checked="indeterminate" label="Indeterminate (some rows)" />
            <Checkbox invalid label="Error: consent must be confirmed" />
            <Checkbox disabled label="Disabled" />
            <Switch defaultChecked label="Track opens" description="Adds a 1×1 pixel. Open rates are approximate." />
            <Switch label="Track clicks" description="Rewrites links through your tracking domain." />
            <Switch disabled label="Disabled switch" />
          </div>
        </Specimen>
        <Specimen label="Radios">
          <RadioGroup
            name="ctype"
            variant="card"
            value={plan}
            onValueChange={setPlan}
            options={[
              { value: "broadcast", label: "Broadcast", description: "Lists and segments. Sent through Amazon SES." },
              { value: "outreach", label: "Outreach", description: "Up to a few hundred people from a connected mailbox." },
              { value: "auto", label: "Automation", description: "Coming later", disabled: true },
            ]}
          />
          <RadioGroup
            className="mt-5"
            name="freq"
            defaultValue="weekly"
            options={[
              { value: "weekly", label: "Weekly" },
              { value: "monthly", label: "Monthly" },
            ]}
          />
        </Specimen>
      </div>
    </Section>
  );
}

function NavigationSection() {
  const [page, setPage] = React.useState(3);
  return (
    <Section id="navigation" title="Tabs, navigation, breadcrumbs and pagination">
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Specimen label="Sidebar">
          <div className="-m-2 rounded-md bg-subtle p-2">
            <NavSection>
              <NavItem icon={<LayoutDashboard />} label="Home" />
              <NavItem icon={<Send />} label="Campaigns" active badge={<Badge size="sm" tone="accent">2</Badge>} />
              <NavItem icon={<Users />} label="Contacts" />
              <NavItem icon={<BarChart3 />} label="Analytics" />
            </NavSection>
            <NavSection title="Sending">
              <NavItem icon={<Globe />} label="Domains" />
              <NavItem icon={<Inbox />} label="Mailboxes" badge={<span className="size-2 rounded-full bg-danger" aria-label="Needs attention" />} />
              <NavItem icon={<Settings />} label="Settings" />
            </NavSection>
          </div>
        </Specimen>
        <div className="space-y-4">
          <Specimen label="Underline tabs">
            <Tabs defaultValue="overview">
              <TabsList>
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="recipients" count={18420}>
                  Recipients
                </TabsTrigger>
                <TabsTrigger value="links">Links</TabsTrigger>
                <TabsTrigger value="settings" disabled>
                  Settings
                </TabsTrigger>
              </TabsList>
              <TabsContent value="overview" className="pt-4 text-sm text-fg-muted">
                Overview content
              </TabsContent>
              <TabsContent value="recipients" className="pt-4 text-sm text-fg-muted">
                Recipients content
              </TabsContent>
              <TabsContent value="links" className="pt-4 text-sm text-fg-muted">
                Links content
              </TabsContent>
            </Tabs>
          </Specimen>
          <Specimen label="Segmented tabs">
            <Tabs defaultValue="7d">
              <TabsList variant="segmented">
                <TabsTrigger value="24h">24h</TabsTrigger>
                <TabsTrigger value="7d">7 days</TabsTrigger>
                <TabsTrigger value="30d">30 days</TabsTrigger>
                <TabsTrigger value="90d">90 days</TabsTrigger>
              </TabsList>
            </Tabs>
          </Specimen>
          <Specimen label="Breadcrumbs + pagination">
            <div className="space-y-5">
              <Breadcrumbs items={[{ label: "Sending", href: "#" }, { label: "Domains", href: "#" }, { label: "mail.brand.com" }]} />
              <Pagination page={page} pageCount={24} onPageChange={setPage} totalItems={1180} pageSize={50} />
            </div>
          </Specimen>
        </div>
      </div>
    </Section>
  );
}

function CardSection() {
  return (
    <Section id="cards" title="Cards and metric cards" description="Metric deltas are coloured by meaning, not direction: a falling bounce rate is green.">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Emails sent" value="1,24,580" delta={12.4} trend={[40, 52, 48, 61, 70, 66, 82, 90]} icon={<Send />} caption="Last 30 days" />
        <MetricCard label="Delivery rate" value="98.7%" delta={0.3} trend={[97, 98, 98.2, 98.1, 98.5, 98.6, 98.7]} icon={<Inbox />} caption="SES routes only" />
        <MetricCard label="Bounce rate" value="0.82%" delta={-0.4} invertDelta trend={[1.4, 1.2, 1.1, 1, 0.9, 0.85, 0.82]} icon={<AlertTriangle />} caption="Below 2% warning" />
        <MetricCard label="Click rate" value="—" loading icon={<MousePointerClick />} caption="Loading state" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader title="Basic card" description="Container for grouped content." actions={<IconButton label="More" icon={<MoreHorizontal />} size="sm" />} />
          <p className="mt-3 text-sm text-fg-muted">Cards use a 1px border and the xs shadow. Padding is 20px by default.</p>
        </Card>
        <Card interactive tabIndex={0}>
          <CardHeader title="Interactive card" description="Hover to see the lift." />
          <p className="mt-3 text-sm text-fg-muted">Use for selectable or linked items.</p>
        </Card>
        <Card selected>
          <CardHeader title="Selected card" description="Accent border + ring." />
          <p className="mt-3 text-sm text-fg-muted">Use in choice grids.</p>
        </Card>
      </div>
    </Section>
  );
}

function TableSection() {
  const [sel, setSel] = React.useState<Set<string>>(new Set(["2"]));
  const [loading, setLoading] = React.useState(false);
  return (
    <Section id="table" title="Data table" description="Sortable headers, bulk selection, sticky header, responsive column hiding, loading skeleton and empty state.">
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => setLoading((l) => !l)}>
          {loading ? "Show data" : "Show loading"}
        </Button>
      </div>
      <DataTable
        caption="Campaigns"
        columns={columns}
        rows={rows}
        rowId={(r) => r.id}
        loading={loading}
        selectable
        selected={sel}
        onSelectedChange={setSel}
        bulkActions={() => (
          <>
            <Button size="xs" variant="secondary" leadingIcon={<Copy />}>
              Duplicate
            </Button>
            <Button size="xs" variant="danger-soft" leadingIcon={<Trash2 />}>
              Delete
            </Button>
          </>
        )}
      />
      <DataTable
        caption="Empty"
        columns={columns}
        rows={[]}
        rowId={(r) => r.id}
        empty={
          <EmptyState
            compact
            icon={<Send />}
            title="No campaigns yet"
            description="Create your first campaign once a domain is verified."
            action={<Button size="sm" leadingIcon={<Plus />}>New campaign</Button>}
          />
        }
      />
    </Section>
  );
}

function BadgeSection() {
  return (
    <Section id="badges" title="Status badges" description="One badge vocabulary across the product. Dots for states; pulsing dots only for live processes.">
      <Specimen>
        <div className="flex flex-wrap gap-2">
          <Badge>Neutral</Badge>
          <Badge tone="accent">Accent</Badge>
          <Badge tone="secondary">New</Badge>
          <Badge tone="success" dot>
            Verified
          </Badge>
          <Badge tone="warning" dot>
            Pending DNS
          </Badge>
          <Badge tone="danger" dot>
            Suspended
          </Badge>
          <Badge tone="info" dot pulse>
            Verifying
          </Badge>
          <Badge tone="accent" dot pulse>
            Sending
          </Badge>
          <Badge size="sm" tone="neutral">
            Small
          </Badge>
        </div>
      </Specimen>
    </Section>
  );
}

function OverlaySection() {
  const [modal, setModal] = React.useState(false);
  const [drawer, setDrawer] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const [danger, setDanger] = React.useState(false);
  const { toast } = useToast();
  return (
    <Section id="overlays" title="Modals, drawers and confirmation dialogs" description="Focus is trapped and restored. Esc closes unless a submit is running. Destructive confirms name the object and can require typing it.">
      <Specimen>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setModal(true)}>
            Open modal
          </Button>
          <Button variant="secondary" onClick={() => setDrawer(true)}>
            Open drawer
          </Button>
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            Confirm send
          </Button>
          <Button variant="danger-soft" onClick={() => setDanger(true)}>
            Delete domain
          </Button>
        </div>
      </Specimen>
      <Modal
        open={modal}
        onOpenChange={setModal}
        title="Send a test email"
        description="Test sends use the same route and rendering as the real campaign."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>
              Cancel
            </Button>
            <Button onClick={() => setModal(false)} leadingIcon={<Send />}>
              Send test
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Send to" hint="Up to 5 addresses, comma-separated.">
            {(p) => <Input {...p} defaultValue="priya@brand.com" />}
          </Field>
          <Checkbox label="Fill merge tags with a sample contact" defaultChecked />
        </div>
      </Modal>
      <Drawer
        open={drawer}
        onOpenChange={setDrawer}
        title="Message details"
        description="msg_01JEX6K2Q8"
        footer={<Button variant="secondary" onClick={() => setDrawer(false)}>Close</Button>}
      >
        <div className="space-y-5">
          <ProviderBadge provider="ses" identity="news@mail.brand.com" />
          <CampaignActivityTimeline
            events={[
              { id: "a", kind: "started", title: "Accepted by Amazon SES", time: "10:24:02" },
              { id: "b", kind: "completed", title: "Delivered", detail: "Recipient server: gmail-smtp-in.l.google.com", time: "10:24:05" },
              { id: "c", kind: "click", title: "Clicked “See what’s new”", time: "10:41:17" },
            ]}
          />
        </div>
      </Drawer>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Send campaign now?"
        description={
          <>
            <span className="tabular font-semibold text-fg">18,420</span> emails will be sent by Amazon SES from news@mail.brand.com. This uses 18,420 credits.
          </>
        }
        confirmLabel="Send now"
        onConfirm={() => new Promise((r) => setTimeout(r, 900)).then(() => toast({ tone: "success", title: "Campaign is sending" }))}
      />
      <ConfirmDialog
        open={danger}
        onOpenChange={setDanger}
        tone="danger"
        title="Delete mail.brand.com?"
        description="Senders using this domain stop working and scheduled campaigns from it are paused. This can't be undone."
        confirmText="mail.brand.com"
        confirmLabel="Delete domain"
        onConfirm={() => new Promise((r) => setTimeout(r, 900))}
      />
    </Section>
  );
}

function FeedbackSection() {
  const { toast } = useToast();
  return (
    <Section id="feedback" title="Toasts, alerts and banners" description="Toasts confirm actions and auto-dismiss (errors persist). Alerts explain page-level conditions and offer a fix. Banners are for account-wide state.">
      <div className="overflow-hidden rounded-lg border border-line">
        <Banner tone="warning" action={<Button size="xs" variant="secondary">Review account</Button>}>
          Your account is under review. Sending is limited to a small daily volume until approved.
        </Banner>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Alert tone="info" title="DNS changes can take up to 48 hours">
          We re-check automatically every 15 minutes.
        </Alert>
        <Alert tone="success" title="mail.brand.com is verified" onDismiss={() => {}}>
          You can now send campaigns from this domain.
        </Alert>
        <Alert tone="warning" title="Complaint rate is rising" actions={<Button size="xs" variant="secondary">View report</Button>}>
          0.07% over the last 7 days. Sending pauses automatically at 0.10%.
        </Alert>
        <Alert tone="danger" title="Outlook connection expired" actions={<Button size="xs">Reconnect</Button>}>
          3 queued messages from sales@brand.com are paused.
        </Alert>
      </div>
      <Specimen label="Toasts (static + live)">
        <div className="grid gap-3 md:grid-cols-3">
          <Toast item={{ tone: "success", title: "Domain verified", description: "mail.brand.com is ready to send." }} onDismiss={() => {}} />
          <Toast item={{ tone: "info", title: "Import started", description: "We'll notify you when 12,480 rows are processed.", action: { label: "View progress", onClick: () => {} } }} />
          <Toast item={{ tone: "danger", title: "Couldn't save template", description: "Check your connection and try again." }} onDismiss={() => {}} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {(["success", "info", "warning", "danger"] as const).map((t) => (
            <Button key={t} size="sm" variant="secondary" onClick={() => toast({ tone: t, title: `${t[0]!.toUpperCase()}${t.slice(1)} toast`, description: "Triggered from the preview." })}>
              Show {t}
            </Button>
          ))}
        </div>
      </Specimen>
    </Section>
  );
}

function ProgressSection() {
  const [v, setV] = React.useState(64);
  return (
    <Section id="progress" title="Progress indicators and loading skeletons">
      <div className="grid gap-4 lg:grid-cols-2">
        <Specimen label="Progress">
          <div className="space-y-5">
            <ProgressBar value={v} label="Importing contacts" showValue />
            <ProgressBar label="Preparing recipients" />
            <ProgressBar value={88} tone="warning" size="sm" label="Monthly quota" showValue />
            <div className="flex items-center gap-5">
              <ProgressRing value={v} />
              <ProgressRing value={100} tone="success" />
              <Spinner />
              <Button size="sm" variant="secondary" onClick={() => setV((x) => (x >= 100 ? 10 : x + 18))}>
                Advance
              </Button>
            </div>
          </div>
        </Specimen>
        <Specimen label="Wizard stepper">
          <Stepper
            current={2}
            steps={[
              { id: "r", label: "Recipients", description: "12,480 contacts" },
              { id: "s", label: "Sender", description: "SES · mail.brand.com" },
              { id: "c", label: "Content" },
              { id: "v", label: "Review" },
            ]}
          />
        </Specimen>
      </div>
      <Specimen label="Skeletons mirror the final layout">
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-3 rounded-lg border border-line p-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-3 w-full" />
              <div className="flex items-center gap-2 pt-1">
                <Skeleton className="size-7" rounded="full" />
                <Skeleton className="h-3 w-28" />
              </div>
            </div>
          ))}
        </div>
      </Specimen>
    </Section>
  );
}

function ChartSection() {
  const series = [
    { name: "Delivered", values: [4200, 4800, 4600, 5200, 6100, 5900, 7200, 6800, 7400, 8100, 7900, 8600, 9200, 9800] },
    { name: "Opened", values: [1600, 1900, 1750, 2100, 2500, 2300, 2900, 2700, 3000, 3300, 3100, 3500, 3700, 4000] },
    { name: "Clicked", values: [240, 300, 280, 330, 410, 380, 480, 450, 500, 540, 520, 590, 620, 660] },
  ];
  return (
    <Section id="charts" title="Charts" description="Dependency-free SVG. Categorical palette in fixed order; hover for exact values; each chart has an accessible name and a hidden data table.">
      <Card>
        <CardHeader title="Engagement over time" description="All routes · last 14 days" actions={<ChartLegend series={series} />} />
        <div className="mt-4">
          <AreaChart title="Delivered, opened and clicked emails per day" labels={days} series={series} />
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Volume by provider" description="Last 6 weeks" actions={<ChartLegend series={[{ name: "SES", values: [] }, { name: "Mailboxes", values: [] }]} />} />
          <div className="mt-4">
            <BarChart
              title="Weekly sends by provider"
              labels={["W44", "W45", "W46", "W47", "W48", "W49"]}
              series={[
                { name: "SES", values: [21000, 24000, 23000, 28000, 31000, 33500] },
                { name: "Mailboxes", values: [420, 510, 380, 600, 560, 640] },
              ]}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Top links" description="December product update" />
          <div className="mt-4">
            <BarList
              valueLabel="Clicks per link"
              items={[
                { label: "brand.com/whats-new", value: 1840, meta: "48%" },
                { label: "brand.com/pricing", value: 920, meta: "24%" },
                { label: "brand.com/docs/imports", value: 610, meta: "16%" },
                { label: "brand.com/webinar", value: 460, meta: "12%" },
              ]}
            />
          </div>
        </Card>
      </div>
    </Section>
  );
}

function StatesSection() {
  return (
    <Section id="states" title="Empty, error and success states" description="Empty states teach the next step. Errors reassure and offer recovery. Success confirms and points forward.">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card padding="none">
          <EmptyState
            icon={<Users />}
            title="Import your first contacts"
            description="Upload a CSV or Excel file. We'll check for duplicates, invalid emails and people who unsubscribed before."
            action={<Button size="sm" leadingIcon={<Upload />}>Import contacts</Button>}
            secondaryAction={<Button size="sm" variant="ghost">Add manually</Button>}
          />
        </Card>
        <Card padding="none">
          <ErrorState onRetry={() => {}} reference="req_7f3a9c" />
        </Card>
        <Card padding="none">
          <SuccessState title="Campaign scheduled" description="18,420 emails will send on 9 Jan 2027 at 10:00 IST via Amazon SES." action={<Button size="sm" variant="secondary">View campaign</Button>} />
        </Card>
      </div>
    </Section>
  );
}

function ProviderSection() {
  const [connecting, setConnecting] = React.useState<string | null>(null);
  return (
    <Section
      id="providers"
      title="Provider logos, cards and connection status"
      description="Monogram marks are the default; official logos can be passed in via logoSrc and used under each provider's brand guidelines. Provider colour always comes with the provider name."
    >
      <Specimen label="Logos + badges">
        <div className="flex flex-wrap items-center gap-4">
          {(["ses", "gmail", "microsoft", "zoho"] as const).map((p) => (
            <ProviderLogo key={p} provider={p} size={40} />
          ))}
          <ProviderBadge provider="ses" identity="mail.brand.com" />
          <ProviderBadge provider="gmail" identity="priya@brand.com" />
          <ProviderBadge provider="microsoft" />
          <ProviderBadge provider="zoho" />
        </div>
      </Specimen>
      <Specimen label="Connection status">
        <div className="flex flex-wrap gap-2">
          {(["connected", "connecting", "verifying", "pending", "expiring", "needs_reauth", "expired", "revoked", "error", "disconnected"] as const).map((s) => (
            <ConnectionStatus key={s} state={s} />
          ))}
        </div>
      </Specimen>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ProviderCard provider="ses" state="connected" />
        {(["gmail", "microsoft", "zoho"] as const).map((p) => (
          <ProviderCard
            key={p}
            provider={p}
            state={p === "microsoft" ? "needs_reauth" : "disconnected"}
            connecting={connecting === p}
            onConnect={() => {
              setConnecting(p);
              setTimeout(() => setConnecting(null), 1500);
            }}
          />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <OAuthConnectionCard
          connection={{
            provider: "gmail",
            email: "priya@brand.com",
            state: "connected",
            connectedAt: "12 Nov 2026",
            lastUsed: "2 hours ago",
            sentToday: 132,
            dailyLimit: 400,
            scopes: [
              { scope: "gmail.send", why: "Send email as you" },
              { scope: "email, profile", why: "Know which account is connected" },
            ],
          }}
        />
        <OAuthConnectionCard
          connection={{
            provider: "microsoft",
            email: "sales@brand.com",
            state: "needs_reauth",
            connectedAt: "2 Oct 2026",
            lastUsed: "yesterday",
            sentToday: 0,
            dailyLimit: 400,
            scopes: [
              { scope: "Mail.Send", why: "Send email as you" },
              { scope: "offline_access", why: "Stay connected without signing in again" },
            ],
          }}
        />
      </div>
    </Section>
  );
}

function DomainSection() {
  const [re, setRe] = React.useState(false);
  return (
    <Section id="domains" title="Domain verification status" description="A checklist with one line per authentication record and a plain-language reason for every failure.">
      <div className="grid gap-4 xl:grid-cols-2">
        <DomainVerificationStatus
          domain="mail.brand.com"
          state="partial"
          lastChecked="4 min ago"
          rechecking={re}
          onRecheck={() => {
            setRe(true);
            setTimeout(() => setRe(false), 1500);
          }}
          checks={[
            { key: "dkim", label: "DKIM", status: "verified", required: true, detail: "3 of 3 CNAME records found. Messages are signed by your domain." },
            { key: "mf", label: "Custom MAIL FROM (SPF)", status: "pending", required: false, detail: "MX and TXT for bounce.mail.brand.com not found yet." },
            { key: "dmarc", label: "DMARC", status: "verified", required: true, detail: "p=none · reports to dmarc@brand.com" },
          ]}
        />
        <DomainVerificationStatus
          domain="news.otherbrand.in"
          state="failed"
          lastChecked="1 hour ago"
          checks={[
            { key: "dkim", label: "DKIM", status: "failed", required: true, detail: "Record value doesn't match. Remove the extra quotes your DNS host added." },
            { key: "mf", label: "Custom MAIL FROM (SPF)", status: "recommended", required: false, detail: "Optional. Aligns SPF with your domain." },
            { key: "dmarc", label: "DMARC", status: "checking", required: true, detail: "Looking up _dmarc.otherbrand.in…" },
          ]}
        />
      </div>
      <DnsRecordTable
        records={[
          { type: "CNAME", host: "abcd1234._domainkey.mail.brand.com", value: "abcd1234.dkim.amazonses.com", status: "verified", purpose: "DKIM signing (1 of 3)" },
          { type: "MX", host: "bounce.mail.brand.com", value: "feedback-smtp.ap-south-1.amazonses.com", priority: 10, status: "pending", purpose: "Custom MAIL FROM" },
          { type: "TXT", host: "bounce.mail.brand.com", value: '"v=spf1 include:amazonses.com ~all"', status: "pending", purpose: "SPF for MAIL FROM" },
          { type: "TXT", host: "_dmarc.brand.com", value: '"v=DMARC1; p=none; rua=mailto:dmarc@brand.com"', status: "verified", purpose: "DMARC policy" },
        ]}
      />
    </Section>
  );
}

function SenderSection() {
  const [sender, setSender] = React.useState("s1");
  const [route, setRoute] = React.useState("r1");
  return (
    <Section id="senders" title="Sender identity selector and sending provider selector" description="Routes are checked before sending, never after. Unavailable routes explain why and link to the fix.">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,420px)_1fr]">
        <Specimen label="Sender identity">
          <Field label="From">
            {(p) => (
              <SenderIdentitySelector
                id={p.id}
                value={sender}
                onValueChange={setSender}
                senders={[
                  { id: "s1", fromName: "Brand Newsletter", fromEmail: "news@mail.brand.com", provider: "ses" },
                  { id: "s2", fromName: "Priya Sharma", fromEmail: "priya@brand.com", provider: "gmail" },
                  { id: "s3", fromName: "Brand Sales", fromEmail: "sales@brand.com", provider: "microsoft", disabledReason: "Outlook connection expired — reconnect to use" },
                  { id: "s4", fromName: "Support", fromEmail: "support@brand.zohomail.in", provider: "zoho" },
                ]}
              />
            )}
          </Field>
        </Specimen>
        <Specimen label="Sending provider selector · Outreach campaign to 46 recipients">
          <SendingProviderSelector
            value={route}
            onValueChange={setRoute}
            recipientCount={46}
            fromAddress={route === "r1" ? "news@mail.brand.com" : "priya@brand.com"}
            routes={[
              { id: "r1", provider: "ses", identity: "mail.brand.com", eligibility: { status: "eligible", note: "Daily quota: 48,210 left" } },
              { id: "r2", provider: "gmail", identity: "priya@brand.com", eligibility: { status: "limited", remaining: 268, limit: 400 } },
              { id: "r3", provider: "microsoft", identity: "sales@brand.com", eligibility: { status: "blocked", reason: "Connection expired", fixLabel: "Reconnect Outlook" } },
              { id: "r4", provider: "zoho", identity: "support@brand.zohomail.in", eligibility: { status: "checking" } },
            ]}
          />
        </Specimen>
      </div>
    </Section>
  );
}

function CampaignSection() {
  return (
    <Section id="campaigns" title="Campaign status">
      <Specimen label="Badges">
        <div className="flex flex-wrap gap-2">
          {(["draft", "scheduled", "queued", "sending", "partially_sent", "sent", "paused", "cancelled", "failed"] as const).map((s) => (
            <CampaignStatusBadge key={s} state={s} />
          ))}
        </div>
      </Specimen>
      <div className="grid gap-4 lg:grid-cols-2">
        <Specimen label="Lifecycle · sending">
          <CampaignLifecycle state="sending" />
        </Specimen>
        <Specimen label="Lifecycle · partially sent">
          <CampaignLifecycle state="partially_sent" />
        </Specimen>
        <Specimen label="Lifecycle · paused">
          <CampaignLifecycle state="paused" stoppedAt="sending" />
        </Specimen>
      </div>
    </Section>
  );
}

function UsageSection() {
  return (
    <Section id="usage" title="Quota, usage and deliverability indicators" description="Usage turns amber at 80% and red at 100%. Deliverability shows the value against the warning and auto-pause thresholds.">
      <div className="grid gap-4 md:grid-cols-3">
        <QuotaMeter label="Emails this month" used={64200} limit={100000} period="Resets 1 Jan 2027" action={<Button variant="link" size="sm">Upgrade</Button>} />
        <QuotaMeter label="Contacts" used={9120} limit={10000} unit="contacts" period="Growth plan" />
        <QuotaMeter label="Daily cap (account review)" used={200} limit={200} period="Lifts when your account is approved" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <DeliverabilityIndicator label="Bounce rate" value={0.82} warnAt={2} criticalAt={5} sample="Last 7 days · 41,280 sends" />
        <DeliverabilityIndicator label="Complaint rate" value={0.07} warnAt={0.05} criticalAt={0.1} sample="Last 7 days · 41,280 sends" />
        <DeliverabilityIndicator label="Complaint rate (paused tenant)" value={0.14} warnAt={0.05} criticalAt={0.1} description="Sending paused automatically. Review your list sources." />
      </div>
    </Section>
  );
}

function PreviewSection() {
  return (
    <Section id="preview" title="Email preview" description="Sandboxed iframe (no scripts). Desktop, mobile and approximate dark-mode rendering, with the route shown in the inbox header.">
      <EmailPreview fromName="Brand" fromEmail="news@mail.brand.com" subject="Your December product update" previewText="Faster imports, scheduled sends and a new analytics view" html={emailHtml} provider="ses" />
    </Section>
  );
}

function TimelineSection() {
  return (
    <Section id="timeline" title="Campaign activity timeline">
      <Card className="max-w-2xl">
        <CampaignActivityTimeline
          events={[
            { id: "1", kind: "created", title: "Campaign created", time: "1 Dec, 11:02", actor: "Priya Sharma" },
            { id: "2", kind: "scheduled", title: "Scheduled for 3 Dec, 10:00 IST", detail: "18,420 recipients · Newsletter subscribers", time: "2 Dec, 16:45", actor: "Priya Sharma" },
            { id: "3", kind: "started", title: "Sending started via Amazon SES", detail: "From news@mail.brand.com", time: "3 Dec, 10:00" },
            { id: "4", kind: "bounce", title: "38 hard bounces", detail: "Added to suppression list automatically", time: "3 Dec, 10:12" },
            { id: "5", kind: "paused", title: "Paused by Rahul Verma", detail: "To fix a broken link", time: "3 Dec, 10:20" },
            { id: "6", kind: "progress", title: "Resumed — 11,280 of 18,420 sent", time: "3 Dec, 10:31" },
          ]}
        />
      </Card>
    </Section>
  );
}
