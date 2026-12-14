"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { Alert, Badge, Button, Card, CardHeader, Checkbox, Field, Input, Select, Skeleton, Switch, useToast } from "@mailer/ui";
import { footerHtml, renderMergeTags } from "@/lib/email";
import { useLoad } from "@/lib/use-load";
import { api, ApiError, type OrgProfile, type OrgSettings } from "@/lib/api";
import { useOrg, useSession } from "@/lib/session";
import { BusinessFields, CompanyFields, normaliseWebsite, validateBusiness, validateCompany } from "@/components/onboarding/fields";
import { PageTitle } from "./shell";

const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

/* ------------------------------------------------------------------ */
/* Organization profile                                                */
/* ------------------------------------------------------------------ */

export function OrgProfilePage({ embedded }: { embedded?: boolean } = {}) {
  const { summary, detail, setDetail, can } = useOrg();
  const { refresh } = useSession();
  const { toast } = useToast();
  const [profile, setProfile] = React.useState<OrgProfile | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  useOnChange([detail, profile], () => {
    if (detail && !profile) setProfile(detail.profile);
  });
  const readOnly = !can("manage");

  if (!profile) return <FormSkeleton />;
  const update = (u: (prev: OrgProfile) => OrgProfile) => setProfile((prev) => (prev ? u(prev) : prev));
  return (
    <>
      {!embedded && <PageTitle title="Organization profile" description="Used for account review, invoices and the footer of your campaigns." />}
      {readOnly && <Alert tone="info" title="Only Owners and Admins can edit the profile." className="mb-6" />}
      <form
        noValidate
        className="space-y-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const errs = { ...validateCompany(profile), ...validateBusiness(profile) };
          setErrors(errs);
          if (Object.keys(errs).length) return;
          setBusy(true);
          try {
            const d = await api.orgs.updateProfile(summary.id, { ...profile, website: normaliseWebsite(profile.website) });
            setDetail(d);
            await refresh();
            toast({ tone: "success", title: "Profile saved" });
          } catch (err) {
            toast({ tone: "danger", title: "Couldn't save profile", description: errText(err) });
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={readOnly} className="space-y-6">
          <Card>
            <CardHeader title="Company" />
            <div className="mt-5">
              <CompanyFields value={profile} onChange={update} errors={errors} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Sending" />
            <div className="mt-5">
              <BusinessFields value={profile} onChange={update} errors={errors} />
            </div>
          </Card>
        </fieldset>
        {!readOnly && (
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Save profile
            </Button>
          </div>
        )}
      </form>
    </>
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

const timezones = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

export function OrgSettingsPage({ embedded }: { embedded?: boolean } = {}) {
  const { summary, detail, setDetail, can } = useOrg();
  const { toast } = useToast();
  const [s, setS] = React.useState<OrgSettings | null>(null);
  const [err, setErr] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  useOnChange([detail, s], () => {
    if (detail && !s) setS(detail.settings);
  });
  if (!s) return <FormSkeleton />;
  const readOnly = !can("manage");
  return (
    <>
      {!embedded && <PageTitle title="Settings" description={`Defaults for ${summary.name} only. Other organizations keep their own settings.`} />}
      {readOnly && <Alert tone="info" title="Only Owners and Admins can change settings." className="mb-6" />}
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (s.defaultReplyTo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.defaultReplyTo)) return setErr({ replyTo: "Enter a valid email address or leave it empty." });
          if (s.preferenceCentre.enabled && !s.preferenceCentre.listIds.length) return setErr({ prefLists: "Choose at least one list to show, or turn the preference centre off." });
          setErr({});
          setBusy(true);
          try {
            setDetail(await api.orgs.updateSettings(summary.id, s));
            toast({ tone: "success", title: "Settings saved" });
          } catch (e2) {
            toast({ tone: "danger", title: "Couldn't save settings", description: errText(e2) });
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={readOnly} className="space-y-6">
          <Card>
            <CardHeader title="Defaults" description="Used when you create campaigns." />
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Timezone" hint="Scheduling and reports use this timezone.">
                {(p) => <Select {...p} value={s.timezone} onValueChange={(v) => setS({ ...s, timezone: v })} options={timezones.map((t) => ({ value: t, label: t.replace("_", " ") }))} />}
              </Field>
              <Field label="Default from name">
                {(p) => <Input {...p} value={s.defaultFromName} onChange={(e) => setS({ ...s, defaultFromName: e.target.value })} />}
              </Field>
              <Field label="Default reply-to" optional error={err.replyTo}>
                {(p) => <Input {...p} type="email" value={s.defaultReplyTo} onChange={(e) => setS({ ...s, defaultReplyTo: e.target.value })} placeholder="hello@yourbrand.com" />}
              </Field>
            </div>
          </Card>
          <Card>
            <CardHeader title="Tracking" description="Applies to new campaigns. You can change it per campaign." />
            <div className="mt-5 space-y-5">
              <Switch checked={s.trackOpens} onCheckedChange={(v) => setS({ ...s, trackOpens: v })} label="Track opens" description="Adds a 1×1 image. Open rates are approximate because some apps preload images." />
              <Switch checked={s.trackClicks} onCheckedChange={(v) => setS({ ...s, trackClicks: v })} label="Track clicks" description="Rewrites links through your tracking domain." />
            </div>
          </Card>
          <RecipientCard s={s} setS={(x) => { setS(x); setErr({}); }} error={err.prefLists} />
        </fieldset>
        {!readOnly && (
          <div className="mt-6 flex justify-end">
            <Button type="submit" loading={busy}>
              Save settings
            </Button>
          </div>
        )}
      </form>
    </>
  );
}

/** Unsubscribe, preference centre and footer: what recipients see. Applies on every sending route. */
function RecipientCard({ s, setS, error }: { s: OrgSettings; setS: (s: OrgSettings) => void; error?: string }) {
  const { summary, detail } = useOrg();
  const base = `/app/${summary.slug}`;
  const lists = useLoad(() => api.lists.list(summary.id), [summary.id]);
  const pc = s.preferenceCentre;
  const address = detail?.profile.address?.trim();
  const footer = renderMergeTags(footerHtml({ preferences: pc.enabled }), { contact: null, fields: [], org: { name: detail?.profile.name ?? summary.name, address: address || "Business address missing" }, useSamples: true }).html;
  return (
    <Card>
      <CardHeader title="Unsubscribe and email preferences" description="What recipients see. The same rules apply on Amazon SES and on every connected Gmail, Outlook or Zoho mailbox." />
      <div className="mt-5 space-y-5">
        <div className="rounded-lg border border-line-subtle bg-subtle p-4 text-sm text-fg-muted">
          <p className="font-medium text-fg">Marketing and transactional email are handled differently</p>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            <li><span className="text-fg">Campaigns are always marketing:</span> sent only to contacts with recorded consent who haven&apos;t unsubscribed or been suppressed, with your footer, an unsubscribe link and one-click unsubscribe headers where the route supports them.</li>
            <li><span className="text-fg">Transactional email</span> (receipts, password resets, account notices) goes through the API marked as transactional. It doesn&apos;t need marketing consent and isn&apos;t stopped by a marketing unsubscribe, but bounces, complaints and Mailer-wide suppressions still block it. It mustn&apos;t contain promotions.</li>
            <li>Unsubscribes take effect before any route is chosen, so switching provider or mailbox never reaches someone who opted out.</li>
          </ul>
        </div>
        {!address && (
          <Alert tone="warning" title="Your footer has no business address">
            Marketing email must include a postal address. Campaigns can&apos;t launch until you add one in <Link href={`${base}/settings`} className="underline">Organization profile</Link>.
          </Alert>
        )}
        <Switch checked={pc.enabled} onCheckedChange={(v) => setS({ ...s, preferenceCentre: { ...pc, enabled: v } })} label="Preference centre" description="Footers also link to a page where recipients can leave individual lists instead of unsubscribing from everything." />
        {pc.enabled && (
          <fieldset className="space-y-3 rounded-lg border border-line p-4" aria-describedby={error ? "pref-lists-err" : undefined}>
            <legend className="px-1 text-sm font-medium text-fg">Lists recipients can choose</legend>
            <p className="text-xs text-fg-muted">Recipients see these list names and descriptions, and only the lists they&apos;re on. Pick lists with clear, public names.</p>
            {lists.error && !lists.data && <p role="alert" className="text-sm text-danger-fg">Couldn&apos;t load your lists. <button type="button" className="underline" onClick={lists.reload}>Try again</button></p>}
            {lists.data && lists.data.length === 0 && <p className="text-sm text-fg-muted">You have no lists yet. Recipients will only see the all-marketing choice.</p>}
            {lists.loading && !lists.data ? <Skeleton className="h-20" /> : (lists.data ?? []).map((l) => (
              <Checkbox key={l.id} label={l.name} description={l.description ?? "No description"} checked={pc.listIds.includes(l.id)} onCheckedChange={(v) => setS({ ...s, preferenceCentre: { ...pc, listIds: v ? [...pc.listIds, l.id] : pc.listIds.filter((x) => x !== l.id) } })} />
            ))}
            {error && <p id="pref-lists-err" role="alert" className="text-sm text-danger-fg">{error}</p>}
          </fieldset>
        )}
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-fg">Footer Mailer adds <Badge size="sm" tone="neutral">Preview</Badge></p>
          <div className="overflow-hidden rounded-lg border border-line bg-white" aria-label="Footer preview" dangerouslySetInnerHTML={{ __html: footer }} />
          <p className="mt-2 text-xs text-fg-subtle">Added to every campaign unless your email already contains both {"{{unsubscribe_url}}"} and {"{{company_address}}"}. Each recipient gets their own signed links.</p>
        </div>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Plans and billing                                                   */
/* ------------------------------------------------------------------ */
