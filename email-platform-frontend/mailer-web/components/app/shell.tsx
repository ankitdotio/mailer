"use client";

import { useDrawerFocus } from "@/lib/use-drawer-focus";
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Check,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUpDown,
  CreditCard,
  FileCode2,
  FlaskConical,
  Globe,
  HelpCircle,
  Keyboard,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Plug,
  Plus,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import {
  Banner,
  Button,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
  EmptyState,
  Kbd,
  Modal,
  NavItem,
  NavSection,
  ToastProvider,
  TooltipProvider,
  cn,
} from "@mailer/ui";
import { API_MODE, api, type NotificationItem } from "@/lib/api";
import { demoControls } from "@/lib/api/demo";
import type { Scenario } from "@/lib/api/demo-workspace";
import { OrgProvider, useOrg, useSession } from "@/lib/session";
import { DATA_REFRESH_EVENT, useLoad } from "@/lib/use-load";
import { DemoBanner } from "@/components/auth/shell";
import { FullPageSpinner, OrgAvatar, useRequireUser } from "@/components/onboarding/wizard";
import { Logo, LogoMark } from "@/components/marketing/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette } from "./command";
import { NotificationCenter, NOTIFICATIONS_CHANGED } from "./notifications";

/** Reads the org slug from /app/[orgSlug]/… (works in Next and in the preview router). */
export function useOrgSlug() {
  return usePathname()?.split("/")[2] ?? "";
}

/** Path segment after /app/[orgSlug]/<section>/ — e.g. a domain or campaign id. */
export function useDetailId() {
  return usePathname()?.split("/")[4] ?? "";
}

/**
 * Signed-in, org-scoped application frame. Resolves the org from the URL and
 * only renders children for organizations the user belongs to.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const slug = useOrgSlug();
  const session = useRequireUser(pathname);
  if (!session) return <FullPageSpinner />;
  const org = session.orgs.find((o) => o.slug === slug);
  if (!org) return <NoAccess />;
  return (
    <TooltipProvider>
      <ToastProvider>
        <OrgProvider org={org}>
          <Frame>{children}</Frame>
        </OrgProvider>
      </ToastProvider>
    </TooltipProvider>
  );
}

function NoAccess() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <DemoBanner />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-line bg-surface shadow-sm">
          <EmptyState
            icon={<ShieldAlert />}
            title="You don't have access to this organization"
            description="It may not exist, or you may not be a member. Ask an Owner to invite you, or choose one of your organizations."
            action={
              <Link href="/select-org" className="inline-flex h-9 items-center rounded-md bg-accent px-3.5 text-base font-medium text-white">
                Choose an organization
              </Link>
            }
          />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Navigation model                                                    */
/* ------------------------------------------------------------------ */

type NavDef = { label: string; path: string; icon: React.ReactNode; exact?: boolean };
export const navGroups: { title?: string; items: NavDef[] }[] = [
  { items: [{ label: "Overview", path: "", icon: <LayoutDashboard />, exact: true }] },
  {
    title: "Sending",
    items: [
      { label: "Integrations", path: "/integrations", icon: <Plug /> },
      { label: "Sending domains", path: "/domains", icon: <Globe /> },
      { label: "Sender identities", path: "/senders", icon: <UserRound /> },
      { label: "Sending activity", path: "/sending", icon: <Activity /> },
    ],
  },
  {
    title: "Audience & content",
    items: [
      { label: "Contacts", path: "/contacts", icon: <Users /> },
      { label: "Campaigns", path: "/campaigns", icon: <Send /> },
      { label: "Templates", path: "/templates", icon: <FileCode2 /> },
    ],
  },
  {
    title: "Insights",
    items: [
      { label: "Analytics", path: "/analytics", icon: <BarChart3 /> },
      { label: "Deliverability", path: "/deliverability", icon: <ShieldCheck /> },
    ],
  },
  {
    title: "Organization",
    items: [
      { label: "Billing", path: "/billing", icon: <CreditCard /> },
      { label: "Team", path: "/team", icon: <Users /> },
      { label: "Settings", path: "/settings", icon: <Settings /> },
    ],
  },
];

const SIDEBAR_KEY = "mailer-sidebar-collapsed"; // a display preference only

const sidebarListeners = new Set<() => void>();
let sidebarFallback = false; // used while storage is unavailable
const subscribeSidebar = (onChange: () => void) => {
  sidebarListeners.add(onChange);
  return () => void sidebarListeners.delete(onChange);
};
const readCollapsed = () => {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return sidebarFallback;
  }
};
const writeCollapsed = (v: boolean) => {
  sidebarFallback = v;
  try {
    localStorage.setItem(SIDEBAR_KEY, v ? "1" : "0");
  } catch {
    /* storage unavailable: the in-memory value still applies */
  }
  sidebarListeners.forEach((l) => l());
};

function useCollapsed(): [boolean, (v: boolean) => void] {
  return [React.useSyncExternalStore(subscribeSidebar, readCollapsed, () => false), writeCollapsed];
}

/* ------------------------------------------------------------------ */
/* Frame                                                               */
/* ------------------------------------------------------------------ */

function Frame({ children }: { children: React.ReactNode }) {
  const { summary, detail } = useOrg();
  const [mobile, setMobile] = React.useState(false);
  const closeMobile = React.useCallback(() => setMobile(false), []);
  const drawerRef = useDrawerFocus(mobile, closeMobile);
  const [collapsed, setCollapsed] = useCollapsed();
  const [search, setSearch] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [shortcuts, setShortcuts] = React.useState(false);
  const pathname = usePathname();
  const notifications = useLoad(() => api.workspace.notifications(summary.id), [summary.id]);
  const unread = notifications.data?.filter((n) => !n.read).length ?? 0;
  const reloadNotifications = notifications.reload;
  React.useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED, reloadNotifications);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, reloadNotifications);
  }, [reloadNotifications]);

  useOnChange([pathname], () => setMobile(false));
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      } else if (e.key === "?" && !typing) {
        setShortcuts(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <DemoBanner />
      {summary.status === "under_review" && (
        <Banner tone="info">
          Your organization is under review. You can send up to {detail?.review.dailyCap ?? "a limited number of"} emails a day until it&apos;s approved.
        </Banner>
      )}
      {summary.status === "suspended" && (
        <Banner tone="danger" action={<Link href={`/app/${summary.slug}/deliverability`} className="text-sm font-medium underline">See why</Link>}>
          Sending is paused for this organization.
        </Banner>
      )}
      <div className="flex min-h-0 flex-1">
        <aside
          className={cn(
            "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-subtle transition-[width] duration-200 ease-[var(--ease-standard)] lg:flex",
            collapsed ? "w-[68px]" : "w-[248px]",
          )}
          aria-label="Sidebar"
        >
          <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
        </aside>
        {mobile && (
          <div ref={drawerRef} className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <div aria-hidden="true" className="absolute inset-0 animate-fade-in bg-overlay" onClick={() => setMobile(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-[280px] animate-slide-up flex-col border-r border-line bg-subtle shadow-xl">
              <button onClick={() => setMobile(false)} aria-label="Close navigation" className="absolute right-3 top-3.5 z-10 flex size-8 items-center justify-center rounded-md text-fg-muted hover:bg-hover">
                <X className="size-4" />
              </button>
              <Sidebar collapsed={false} />
            </aside>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-canvas/85 px-3 backdrop-blur-md sm:px-5">
            <button onClick={() => setMobile(true)} aria-label="Open navigation" className="flex size-9 shrink-0 items-center justify-center rounded-md text-fg hover:bg-hover lg:hidden">
              <Menu className="size-5" />
            </button>
            <OrgSwitcher />
            <button
              onClick={() => setSearch(true)}
              className="ml-1 hidden h-9 w-full max-w-[360px] items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm text-fg-placeholder shadow-xs outline-none transition-colors hover:border-line-strong focus-visible:shadow-[var(--ring-focus)] md:flex"
            >
              <Search className="size-4" aria-hidden />
              <span className="flex-1 text-left">Search campaigns, domains, pages…</span>
              <Kbd>Ctrl K</Kbd>
            </button>
            <div className="ml-auto flex items-center gap-1">
              <button onClick={() => setSearch(true)} aria-label="Search" className="flex size-9 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg md:hidden">
                <Search className="size-4" />
              </button>
              {API_MODE === "demo" && <DemoMenu />}
              <HelpMenu onShortcuts={() => setShortcuts(true)} />
              <button
                onClick={() => setNotifOpen(true)}
                aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
                className="relative flex size-9 items-center justify-center rounded-md text-fg-muted outline-none hover:bg-hover hover:text-fg focus-visible:shadow-[var(--ring-focus)]"
              >
                <Bell className="size-4" />
                {unread > 0 && (
                  <span className="tabular absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">{unread}</span>
                )}
              </button>
              <ThemeToggle />
              <UserMenu />
            </div>
          </header>
          <main id="main" className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
            {children}
          </main>
        </div>
      </div>
      <CommandPalette open={search} onOpenChange={setSearch} />
      <NotificationCenter open={notifOpen} onOpenChange={setNotifOpen} items={notifications} />
      <ShortcutsDialog open={shortcuts} onOpenChange={setShortcuts} />
    </div>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle?: () => void }) {
  const { summary } = useOrg();
  const pathname = (usePathname() ?? "").replace(/\/$/, "");
  const base = `/app/${summary.slug}`;
  const active = (n: NavDef) => (n.exact ? pathname === base + n.path : pathname.startsWith(base + n.path));
  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 shrink-0 items-center border-b border-line", collapsed ? "justify-center" : "px-4")}>
        <Link href={base} aria-label="Mailer: go to overview" className="rounded-md outline-none focus-visible:shadow-[var(--ring-focus)]">
          {collapsed ? <LogoMark size={26} /> : <Logo />}
        </Link>
      </div>
      <nav aria-label="Primary" className={cn("flex-1 space-y-3 overflow-y-auto py-3", collapsed ? "px-2.5" : "px-3")}>
        {navGroups.map((g, i) => (
          <NavSection key={i} title={collapsed ? undefined : g.title}>
            {collapsed && i > 0 && <div className="mx-auto my-2 h-px w-6 bg-line" aria-hidden />}
            {g.items.map((n) => (
              <NavItem key={n.path} href={base + n.path} icon={n.icon} label={n.label} active={active(n)} collapsed={collapsed} />
            ))}
          </NavSection>
        ))}
      </nav>
      <div className={cn("space-y-1 border-t border-line py-3", collapsed ? "px-2.5" : "px-3")}>
        <NavItem href={`${base}/help`} icon={<LifeBuoy />} label="Help and support" active={pathname.startsWith(`${base}/help`)} collapsed={collapsed} />
        {onToggle && (
          <button
            onClick={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-base font-medium text-fg-muted outline-none transition-colors hover:bg-hover hover:text-fg focus-visible:shadow-[var(--ring-focus)]",
              collapsed && "justify-center px-0",
            )}
          >
            {collapsed ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
            {!collapsed && "Collapse"}
          </button>
        )}
      </div>
    </div>
  );
}

function OrgSwitcher() {
  const { state } = useSession();
  const { summary } = useOrg();
  const router = useRouter();
  const orgs = state.status === "signed_in" ? state.session.orgs : [];
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button
          className="flex min-w-0 max-w-[220px] items-center gap-2 rounded-md px-1.5 py-1 text-left outline-none transition-colors hover:bg-hover focus-visible:shadow-[var(--ring-focus)]"
        >
          <OrgAvatar name={summary.name} size={26} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-fg">{summary.name}</span>
            <span className="hidden text-2xs capitalize text-fg-subtle sm:block">
              {summary.plan} plan · {summary.role}
            </span>
            <span className="sr-only">. Current organization; switch organization</span>
          </span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-fg-subtle" aria-hidden />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start">
        <DropdownLabel>Organizations</DropdownLabel>
        {orgs.map((o) => (
          <DropdownItem key={o.id} onSelect={() => router.push(`/app/${o.slug}`)} icon={<OrgAvatar name={o.name} size={20} />}>
            <span className="flex items-center gap-2">
              <span className="truncate">{o.name}</span>
              {o.id === summary.id && <Check className="!size-3.5 !text-accent" aria-label="Current" />}
            </span>
          </DropdownItem>
        ))}
        <DropdownSeparator />
        <DropdownItem icon={<Plus />} onSelect={() => router.push("/onboarding")}>
          Create organization
        </DropdownItem>
        <DropdownItem icon={<Building2 />} onSelect={() => router.push("/select-org")}>
          All organizations
        </DropdownItem>
      </DropdownContent>
    </DropdownMenu>
  );
}

function HelpMenu({ onShortcuts }: { onShortcuts: () => void }) {
  const { summary } = useOrg();
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button aria-label="Help" className="flex size-9 items-center justify-center rounded-md text-fg-muted outline-none hover:bg-hover hover:text-fg focus-visible:shadow-[var(--ring-focus)]">
          <HelpCircle className="size-4" />
        </button>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownItem icon={<LifeBuoy />} onSelect={() => router.push(`/app/${summary.slug}/help`)}>
          Help and support
        </DropdownItem>
        <DropdownItem icon={<BookOpen />} onSelect={() => router.push("/docs")}>
          Documentation
        </DropdownItem>
        <DropdownItem icon={<Keyboard />} shortcut="?" onSelect={onShortcuts}>
          Keyboard shortcuts
        </DropdownItem>
      </DropdownContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const { state } = useSession();
  const { summary } = useOrg();
  const router = useRouter();
  if (state.status !== "signed_in") return null;
  const u = state.session.user;
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <button className="ml-1 flex items-center rounded-full p-0.5 outline-none focus-visible:shadow-[var(--ring-focus)]">
          <span className="sr-only">Account menu for {u.name}</span>
          <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent-fg ring-1 ring-accent-border">
            {u.name
              .split(" ")
              .map((p) => p[0])
              .slice(0, 2)
              .join("")}
          </span>
        </button>
      </DropdownTrigger>
      <DropdownContent>
        <div className="px-2 py-1.5">
          <p className="text-sm font-medium text-fg">{u.name}</p>
          <p className="text-xs text-fg-subtle">{u.email}</p>
          <p className="mt-0.5 text-xs capitalize text-fg-subtle">
            {summary.role} · {summary.name}
          </p>
        </div>
        <DropdownSeparator />
        <DropdownItem icon={<UserRound />} onSelect={() => router.push(`/app/${summary.slug}/account`)}>
          Personal settings
        </DropdownItem>
        <DropdownItem icon={<Settings />} onSelect={() => router.push(`/app/${summary.slug}/settings`)}>
          Organization settings
        </DropdownItem>
        <DropdownItem icon={<Building2 />} onSelect={() => router.push("/select-org")}>
          Switch organization
        </DropdownItem>
        <DropdownSeparator />
        <DropdownItem icon={<LogOut />} onSelect={() => router.push("/logout")}>
          Sign out
        </DropdownItem>
      </DropdownContent>
    </DropdownMenu>
  );
}

const scenarioLabels: [Scenario, string][] = [
  ["auto", "Default for this organization"],
  ["new", "New account"],
  ["active", "Active account"],
  ["no_provider", "No provider connected"],
  ["no_domain", "No verified domain"],
  ["low_quota", "Low quota"],
  ["restricted", "Restricted (sending paused)"],
  ["loading", "Loading"],
  ["error", "Error loading data"],
];

/** Demo-only controls to reach states a real backend would produce. */
function DemoMenu() {
  const { summary, reload } = useOrg();
  const { refresh } = useSession();
  const router = useRouter();
  const [, force] = React.useReducer((x: number) => x + 1, 0);
  const current = demoControls.getScenario(summary.id);
  const apply = async (s: Scenario) => {
    demoControls.setScenario(summary.id, s);
    force();
    await refresh();
    await reload().catch(() => {});
    window.dispatchEvent(new Event(DATA_REFRESH_EVENT));
  };
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <Button variant="outline" size="sm" leadingIcon={<FlaskConical />} aria-label="Demo controls">
          <span className="hidden sm:inline">Demo</span>
        </Button>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownLabel>Dashboard state (demo data)</DropdownLabel>
        {scenarioLabels.map(([s, label]) => (
          <DropdownItem key={s} onSelect={() => void apply(s)} icon={current === s ? <Check className="!text-accent" /> : <span className="size-4" />}>
            {label}
          </DropdownItem>
        ))}
        <DropdownSeparator />
        <DropdownItem
          disabled={summary.status !== "under_review"}
          onSelect={async () => {
            demoControls.approveReview(summary.id);
            await refresh();
            await reload();
          }}
        >
          Approve account review
        </DropdownItem>
        <DropdownItem
          onSelect={() => {
            demoControls.expireSession();
            router.push(`/session-expired?next=${encodeURIComponent(`/app/${summary.slug}`)}`);
          }}
        >
          Expire my session
        </DropdownItem>
      </DropdownContent>
    </DropdownMenu>
  );
}

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const rows: [string[], string][] = [
    [["Ctrl", "K"], "Search"],
    [["?"], "Show keyboard shortcuts"],
    [["Esc"], "Close dialogs and menus"],
  ];
  return (
    <Modal open={open} onOpenChange={onOpenChange} size="sm" title="Keyboard shortcuts" description="On a Mac, use ⌘ instead of Ctrl.">
      <dl className="divide-y divide-line-subtle">
        {rows.map(([keys, label]) => (
          <div key={label} className="flex items-center justify-between py-2.5">
            <dt className="text-sm text-fg">{label}</dt>
            <dd className="flex gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function PageTitle({ title, description, actions, badge }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-8">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">{title}</h1>
          {badge}
        </div>
        {description && <p className="mt-1 text-base text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export type { NotificationItem };
