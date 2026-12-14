"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Building2, ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { Alert, Badge, Button, Checkbox, Spinner, Stepper, cn } from "@mailer/ui";
import { api, ApiError, type OrgProfile, type PolicyAcceptance } from "@/lib/api";
import { useSession } from "@/lib/session";
import { AuthShell, DemoBanner } from "@/components/auth/shell";
import { Logo } from "@/components/marketing/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { BusinessFields, CompanyFields, countries, emptyProfile, industries, normaliseWebsite, validateBusiness, validateCompany, volumes } from "./fields";

/** Sends signed-out visitors to sign in, and unverified ones to verification. */
export function useRequireUser(nextPath: string) {
  const { state } = useSession();
  const router = useRouter();
  React.useEffect(() => {
    if (state.status === "signed_out") router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
    else if (state.status === "signed_in" && !state.session.user.emailVerified)
      router.replace(`/verify-email?email=${encodeURIComponent(state.session.user.email)}&pending=1`);
  }, [state, router, nextPath]);
  return state.status === "signed_in" && state.session.user.emailVerified ? state.session : null;
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas text-accent">
      <Spinner size={24} label="Loading your account" />
    </div>
  );
}

const steps = [
  { id: "company", label: "Company", description: "Who you are" },
  { id: "business", label: "Sending", description: "What you'll send" },
  { id: "policies", label: "Policies", description: "Review and accept" },
];

export function CreateOrgWizard() {
  const session = useRequireUser("/onboarding");
  const { setSession, refresh } = useSession();
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [profile, setProfile] = React.useState<OrgProfile>(emptyProfile);
  const [policies, setPolicies] = React.useState<PolicyAcceptance>({ terms: false, privacy: false, antiSpam: false });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => headingRef.current?.focus(), [step]);

  if (!session) return <FullPageSpinner />;
  const first = session.user.name.split(" ")[0];
  const hasOrgs = session.orgs.length > 0;

  function next() {
    const e = step === 0 ? validateCompany(profile) : step === 1 ? validateBusiness(profile) : {};
    setErrors(e);
    if (Object.keys(e).length) return;
    setStep((s) => s + 1);
  }

  async function submit() {
    if (!policies.terms || !policies.privacy || !policies.antiSpam) {
      setErrors({ policies: "Accept all three to continue." });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const org = await api.orgs.create({ profile: { ...profile, website: normaliseWebsite(profile.website), gstin: profile.gstin?.trim() || undefined }, policies });
      const s = await refresh();
      if (s) setSession(s);
      router.push(`/app/${org.slug}?welcome=1`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "We couldn't create your organization. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const titles = [
    [`Welcome${first ? `, ${first}` : ""}. Let's set up your organization`, "Your organization holds your domains, contacts, campaigns and team. You can create more later."],
    ["How will you use Mailer?", "This sets sensible limits and helps our team review your account quickly."],
    ["Review and accept our policies", "Everyone sending through Mailer shares the same reputation. These rules protect it."],
  ] as const;

  return (
    <div className="min-h-dvh bg-canvas">
      <DemoBanner />
      <header className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          {hasOrgs && (
            <Link href="/select-org" className="text-sm text-fg-muted hover:text-fg">
              Cancel
            </Link>
          )}
          <ThemeToggle />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[680px] px-5 py-10 sm:py-14">
        <Stepper steps={steps} current={step} />
        <div key={step} className="mt-10 animate-slide-up">
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.02em] text-fg outline-none">
            {titles[step][0]}
          </h1>
          <p className="mt-2 text-base text-fg-muted">{titles[step][1]}</p>
          <div className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
            {step === 0 && <CompanyFields value={profile} onChange={setProfile} errors={errors} />}
            {step === 1 && <BusinessFields value={profile} onChange={setProfile} errors={errors} />}
            {step === 2 && (
              <div className="space-y-6">
                <ReviewSummary profile={profile} onEdit={setStep} />
                <div className="space-y-4 border-t border-line-subtle pt-6">
                  <Checkbox
                    checked={policies.terms}
                    onCheckedChange={(c) => setPolicies((p) => ({ ...p, terms: c === true }))}
                    label={<>I accept the <Link href="/legal/terms" className="text-accent-fg underline">Terms and conditions</Link></>}
                  />
                  <Checkbox
                    checked={policies.privacy}
                    onCheckedChange={(c) => setPolicies((p) => ({ ...p, privacy: c === true }))}
                    label={<>I accept the <Link href="/legal/privacy" className="text-accent-fg underline">Privacy policy</Link></>}
                  />
                  <Checkbox
                    checked={policies.antiSpam}
                    onCheckedChange={(c) => setPolicies((p) => ({ ...p, antiSpam: c === true }))}
                    label={<>I&apos;ll follow the <Link href="/legal/acceptable-use" className="text-accent-fg underline">Anti-spam and acceptable-use policy</Link></>}
                    description="Only email people who agreed to hear from you. No bought, rented or scraped lists."
                  />
                  {errors.policies && (
                    <p role="alert" className="text-xs font-medium text-danger-fg">
                      {errors.policies}
                    </p>
                  )}
                </div>
                <Alert tone="info" title="What happens next">
                  We review new organizations, usually within one business day. Until then you can set everything up, and sending is limited to a small daily volume.
                </Alert>
              </div>
            )}
          </div>
          {error && <Alert tone="danger" title={error} className="mt-5" />}
          <div className="mt-6 flex items-center justify-between gap-3">
            {step > 0 ? (
              <Button variant="ghost" leadingIcon={<ArrowLeft />} onClick={() => setStep((s) => s - 1)} disabled={busy}>
                Back
              </Button>
            ) : (
              <span />
            )}
            {step < 2 ? (
              <Button size="lg" trailingIcon={<ArrowRight />} onClick={next}>
                Continue
              </Button>
            ) : (
              <Button size="lg" leadingIcon={<ShieldCheck />} loading={busy} onClick={submit}>
                Create organization
              </Button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function ReviewSummary({ profile, onEdit }: { profile: OrgProfile; onEdit: (s: number) => void }) {
  const rows: [string, string, number][] = [
    ["Company", profile.name, 0],
    ["Website", normaliseWebsite(profile.website), 0],
    ["Industry", industries.find((i) => i.value === profile.industry)?.label ?? "", 0],
    ["Country", countries.find((c) => c.value === profile.country)?.label ?? "", 0],
    ["GSTIN", profile.gstin || "Not provided", 0],
    ["Monthly volume", volumes.find((v) => v.value === profile.monthlyVolume)?.label ?? "", 1],
  ];
  return (
    <dl className="divide-y divide-line-subtle rounded-lg border border-line">
      {rows.map(([k, v, s]) => (
        <div key={k} className="flex items-center gap-3 px-4 py-2.5 text-sm">
          <dt className="w-32 shrink-0 text-fg-subtle">{k}</dt>
          <dd className="min-w-0 flex-1 truncate text-fg">{v}</dd>
          <button className="text-xs font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg" onClick={() => onEdit(s)} aria-label={`Edit ${k}`}>
            Edit
          </button>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ */
/* Organization selection                                              */
/* ------------------------------------------------------------------ */

export function SelectOrgScreen() {
  const session = useRequireUser("/select-org");
  const router = useRouter();
  const none = !!session && session.orgs.length === 0;
  React.useEffect(() => {
    if (none) router.replace("/onboarding");
  }, [none, router]);
  if (!session || none) return <FullPageSpinner />;
  return (
    <AuthShell title="Choose an organization" description={`Signed in as ${session.user.email}`} footer={<Link href="/logout" className="hover:text-fg">Sign out</Link>}>
      <ul className="space-y-2">
        {session.orgs.map((o) => (
          <li key={o.id}>
            <Link
              href={`/app/${o.slug}`}
              className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs outline-none transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-sm focus-visible:shadow-[var(--ring-focus)]"
            >
              <OrgAvatar name={o.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-medium text-fg">{o.name}</span>
                <span className="block text-sm capitalize text-fg-subtle">
                  {o.role} · {o.plan} plan
                </span>
              </span>
              {o.status === "under_review" && <Badge tone="warning" dot>Under review</Badge>}
              <ChevronRight className="size-4 text-fg-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <Button variant="secondary" fullWidth className="mt-4" leadingIcon={<Plus />} onClick={() => router.push("/onboarding")}>
        Create organization
      </Button>
    </AuthShell>
  );
}

export function OrgAvatar({ name, size = 40 }: { name: string; size?: number }) {
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center rounded-lg font-semibold text-white")}
      style={{ width: size, height: size, fontSize: size * 0.42, background: `linear-gradient(135deg, oklch(0.55 0.16 ${hue}), oklch(0.45 0.16 ${(hue + 40) % 360}))` }}
    >
      {name.trim()[0]?.toUpperCase() ?? <Building2 />}
    </span>
  );
}

