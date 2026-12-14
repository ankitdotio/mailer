"use client";

/**
 * Pages for people who received a Mailer customer's email. No Mailer account, no cookies, no
 * tracking. Everything is authorized by the signed token in the link and decided by the API.
 */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, CheckCircle2, Clock, Link2Off, Loader2, MailCheck, RotateCw } from "lucide-react";
import { Button, Checkbox, cn, Switch, Textarea } from "@mailer/ui";
import { ApiError } from "@/lib/api";
import { recipientApi, type FeedbackReason, type RecipientContext } from "@/lib/recipient";
import { newIdempotencyKey } from "@/lib/sending";

/* ================================================================== */
/* Frame                                                               */
/* ================================================================== */

/** Follows the recipient's system light/dark setting; never Mailer's own theme preference. */
function useSystemTheme() {
  const [t, setT] = React.useState<"light" | "dark">("light");
  React.useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setT(m.matches ? "dark" : "light");
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return t;
}

function Frame({ sender, children }: { sender?: RecipientContext["sender"] | null; children: React.ReactNode }) {
  const theme = useSystemTheme();
  return (
    <div data-theme={theme} style={{ colorScheme: theme }} className="flex min-h-dvh flex-col bg-canvas text-fg">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2.5 px-4">
          {sender ? (
            <>
              <span aria-hidden className="flex size-8 items-center justify-center rounded-md bg-subtle text-sm font-semibold text-fg">{sender.name.slice(0, 1).toUpperCase()}</span>
              <span className="font-medium">{sender.name}</span>
            </>
          ) : (
            <span className="font-medium">Email preferences</span>
          )}
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-4 py-10 sm:py-14">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto max-w-xl space-y-1 px-4 py-6 text-xs text-fg-subtle">
          {sender && (
            <p>
              {sender.name}
              {sender.address ? ` · ${sender.address}` : ""}
              {sender.website && (
                <>
                  {" · "}
                  <a href={sender.website} rel="noopener noreferrer nofollow" className="underline hover:text-fg">{sender.website.replace(/^https?:\/\//, "")}</a>
                </>
              )}
            </p>
          )}
          <p>
            This page is run by Mailer, the email service {sender ? sender.name : "the sender"} uses. It doesn&apos;t use cookies or tracking.{" "}
            <Link href="/legal/privacy" className="underline hover:text-fg">Privacy</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}

/**
 * Moves focus to the heading when the step changes (keyed by `step`, not by content, so typing or
 * any re-render never pulls focus away), so screen readers announce the new state.
 */
function Heading({ children, icon, tone = "neutral", step }: { children: React.ReactNode; icon?: React.ReactNode; tone?: "neutral" | "success" | "warning" | "danger"; step: string }) {
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    ref.current?.focus();
  }, [step]);
  return (
    <div className="mb-4">
      {icon && <span aria-hidden className={cn("mb-4 flex size-11 items-center justify-center rounded-full [&>svg]:size-6", tone === "success" ? "bg-success/15 text-success" : tone === "warning" ? "bg-warning/15 text-warning" : tone === "danger" ? "bg-danger/15 text-danger" : "bg-subtle text-fg-muted")}>{icon}</span>}
      <h1 ref={ref} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.01em] text-fg outline-none">{children}</h1>
    </div>
  );
}

const P = ({ children, className }: { children: React.ReactNode; className?: string }) => <p className={cn("text-[15px] leading-relaxed text-fg-muted", className)}>{children}</p>;
const Note = ({ children }: { children: React.ReactNode }) => <p className="mt-6 rounded-lg border border-line bg-subtle px-4 py-3 text-sm text-fg-muted">{children}</p>;
const TRANSACTIONAL = "Emails about things you've done, like order confirmations, receipts and password resets, aren't marketing and will still arrive.";
const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

function useToken(depth: number) {
  const path = usePathname() ?? "";
  return decodeURIComponent(path.split("/").filter(Boolean)[depth] ?? "");
}

function useContext(token: string) {
  const [state, set] = React.useState<{ ctx: RecipientContext | null; error: ApiError | null; loading: boolean }>({ ctx: null, error: null, loading: true });
  const fetchContext = React.useCallback(() => {
    recipientApi.context(token).then(
      (ctx) => set({ ctx, error: null, loading: false }),
      (e) => set({ ctx: null, error: e instanceof ApiError ? e : new ApiError("server", "Something went wrong."), loading: false }),
    );
  }, [token]);
  const load = React.useCallback(() => {
    set((s) => ({ ...s, loading: true, error: null }));
    fetchContext();
  }, [fetchContext]);
  useOnChange([token], () => set((s) => ({ ...s, loading: true, error: null })));
  React.useEffect(fetchContext, [fetchContext]);
  return { ...state, reload: load, setCtx: (ctx: RecipientContext) => set({ ctx, error: null, loading: false }) };
}

function Loading() {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 py-10 text-fg-muted">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      Loading your email preferences…
    </div>
  );
}

/** Invalid, expired and error states shared by both pages. */
function LinkProblem({ error, token, onRetry }: { error: ApiError; token: string; onRetry: () => void }) {
  const [sent, setSent] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  if (error.code === "token_invalid")
    return (
      <>
        <Heading step="invalid" icon={<Link2Off />} tone="warning">This link doesn&apos;t work</Heading>
        <P>The link may be incomplete. Some email apps break long links across lines. Try opening it again from the original email, or use the unsubscribe option your email app shows next to the sender&apos;s name.</P>
        <Note>If you keep getting emails you didn&apos;t ask for, you can mark them as spam. That also stops them.</Note>
      </>
    );
  if (error.code === "token_expired")
    return (
      <>
        <Heading step="expired" icon={<Clock />} tone="warning">This link has expired</Heading>
        {sent ? (
          <div role="status">
            <P>We&apos;ve sent a new link to <span className="font-medium text-fg">{sent}</span>. It may take a few minutes to arrive.</P>
          </div>
        ) : (
          <>
            <P>For your security, unsubscribe links stop working after a while. We can email a fresh link to the address this email was sent to.</P>
            {err && <p role="alert" className="mt-3 text-sm text-danger-fg">{err}</p>}
            <Button className="mt-6" loading={busy} onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                setSent((await recipientApi.requestNewLink(token)).sentTo);
              } catch (e) {
                setErr(e instanceof ApiError ? e.message : "Couldn't send a new link. Try again later.");
              } finally {
                setBusy(false);
              }
            }}>Email me a new link</Button>
            <Note>You can also use the unsubscribe option your email app shows next to the sender&apos;s name, or open the link in a newer email from this sender.</Note>
          </>
        )}
      </>
    );
  return (
    <>
      <Heading step="error" icon={<AlertCircle />} tone="danger">Something went wrong</Heading>
      <P>{error.code === "network" ? error.message : error.code === "rate_limited" ? "Too many attempts. Wait a minute, then try again." : "We couldn't load your email preferences. Nothing has changed. Please try again."}</P>
      <Button className="mt-6" variant="secondary" leadingIcon={<RotateCw />} onClick={onRetry}>Try again</Button>
    </>
  );
}

/* ================================================================== */
/* Unsubscribe                                                         */
/* ================================================================== */

type Step = "landing" | "confirm" | "done" | "resubscribed";
const REASONS: { value: FeedbackReason; label: string }[] = [
  { value: "too_many", label: "I get too many emails" },
  { value: "not_relevant", label: "The emails aren't relevant to me" },
  { value: "never_signed_up", label: "I never signed up for these" },
  { value: "other", label: "Something else" },
];

export function UnsubscribePage() {
  const token = useToken(1);
  const { ctx, error, loading, reload, setCtx } = useContext(token);
  const [step, setStep] = React.useState<Step>("landing");
  const [scope, setScope] = React.useState<"all" | "lists">("all");
  const [lists, setLists] = React.useState<string[]>([]);
  const [reason, setReason] = React.useState<FeedbackReason | "">("");
  const [comment, setComment] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [submitErr, setSubmitErr] = React.useState<string | null>(null);
  const [fieldErr, setFieldErr] = React.useState<string | null>(null);
  const [left, setLeft] = React.useState<string[]>([]);
  const key = React.useRef(newIdempotencyKey("unsub"));
  const prefs = `/u/${encodeURIComponent(token)}/preferences/`;

  if (loading && !ctx) return <Frame><Loading /></Frame>;
  if (error || !ctx) return <Frame><LinkProblem error={error ?? new ApiError("server", "")} token={token} onRetry={reload} /></Frame>;

  const subscribedLists = ctx.preferenceCentre.lists.filter((l) => l.subscribed);
  const canChooseLists = ctx.preferenceCentre.enabled && subscribedLists.length > 1;

  const submit = async () => {
    if (scope === "lists" && !lists.length) return setFieldErr("Choose at least one list, or choose all marketing email.");
    setBusy(true);
    setSubmitErr(null);
    try {
      const feedback = reason ? { reason, comment: comment.trim() || undefined } : undefined;
      const next = await recipientApi.unsubscribe(token, scope === "all" ? { scope: "all", feedback, idempotencyKey: key.current } : { scope: "lists", listIds: lists, feedback, idempotencyKey: key.current });
      setLeft(scope === "lists" ? subscribedLists.filter((l) => lists.includes(l.id)).map((l) => l.name) : []);
      setCtx(next);
      setStep("done");
    } catch (e) {
      // Same key on retry: if the first request did reach the API, it isn't applied twice.
      setSubmitErr(e instanceof ApiError && e.code !== "server" ? e.message : "We couldn't unsubscribe you just now. Nothing has changed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  // Already unsubscribed (and not just now)
  if (ctx.status === "unsubscribed" && step !== "done" && step !== "resubscribed")
    return (
      <Frame sender={ctx.sender}>
        <Heading step="already" icon={<MailCheck />} tone="success">You&apos;re already unsubscribed</Heading>
        <P>{ctx.sender.name} doesn&apos;t send marketing email to <span className="font-medium text-fg">{ctx.email}</span>{ctx.unsubscribedAt ? ` (since ${fmt(ctx.unsubscribedAt)})` : ""}. There&apos;s nothing else you need to do.</P>
        <Note>{TRANSACTIONAL}</Note>
        {ctx.canResubscribe && <Resubscribe token={token} sender={ctx.sender.name} onDone={(c) => { setCtx(c); setStep("resubscribed"); }} />}
      </Frame>
    );

  if (step === "resubscribed")
    return (
      <Frame sender={ctx.sender}>
        <Heading step="resubscribed" icon={<CheckCircle2 />} tone="success">You&apos;re subscribed again</Heading>
        <P>{ctx.sender.name} can send you marketing email at <span className="font-medium text-fg">{ctx.email}</span> again. You can unsubscribe any time from the link in their emails.</P>
        {ctx.preferenceCentre.enabled && <Link href={prefs} className="mt-6 inline-block text-sm font-medium text-accent-fg underline">Choose which emails you get</Link>}
      </Frame>
    );

  if (step === "done")
    return (
      <Frame sender={ctx.sender}>
        <Heading step="done" icon={<CheckCircle2 />} tone="success">{left.length ? "Your preferences are updated" : "You've been unsubscribed"}</Heading>
        <div role="status">
          {left.length ? (
            <P>You won&apos;t get <span className="font-medium text-fg">{left.join(", ")}</span> emails from {ctx.sender.name} at {ctx.email} any more. You&apos;re still subscribed to their other emails.</P>
          ) : (
            <P>{ctx.sender.name} won&apos;t send marketing email to <span className="font-medium text-fg">{ctx.email}</span> any more. An email that was already on its way when you unsubscribed may still arrive.</P>
          )}
        </div>
        <Note>{TRANSACTIONAL}</Note>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {ctx.preferenceCentre.enabled && <Link href={prefs} className="font-medium text-accent-fg underline">Manage your email preferences</Link>}
        </div>
        {!left.length && ctx.canResubscribe && <Resubscribe token={token} sender={ctx.sender.name} mistake onDone={(c) => { setCtx(c); setStep("resubscribed"); }} />}
      </Frame>
    );

  if (step === "confirm")
    return (
      <Frame sender={ctx.sender}>
        <Heading step="confirm">Confirm unsubscribe</Heading>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {canChooseLists ? (
            <fieldset>
              <legend className="mb-3 text-[15px] text-fg-muted">What would you like to stop?</legend>
              <div className="space-y-2">
                <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-4", scope === "all" ? "border-accent bg-accent/5" : "border-line")}>
                  <input type="radio" name="scope" aria-labelledby="scope-all-l" aria-describedby="scope-all-d" className="mt-1 accent-[var(--accent)]" checked={scope === "all"} onChange={() => { setScope("all"); setFieldErr(null); }} />
                  <span><span id="scope-all-l" className="block font-medium text-fg">All marketing email from {ctx.sender.name}</span><span id="scope-all-d" className="block text-sm text-fg-muted">Newsletters, offers and announcements.</span></span>
                </label>
                <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-4", scope === "lists" ? "border-accent bg-accent/5" : "border-line")}>
                  <input type="radio" name="scope" aria-labelledby="scope-lists-l" aria-describedby="scope-lists-d" className="mt-1 accent-[var(--accent)]" checked={scope === "lists"} onChange={() => setScope("lists")} />
                  <span><span id="scope-lists-l" className="block font-medium text-fg">Only some of them</span><span id="scope-lists-d" className="block text-sm text-fg-muted">Keep the ones you still want.</span></span>
                </label>
              </div>
              {scope === "lists" && (
                <fieldset className="mt-4 space-y-3 pl-1" aria-describedby={fieldErr ? "lists-err" : undefined}>
                  <legend className="mb-2 text-sm font-medium text-fg">Stop these emails</legend>
                  {subscribedLists.map((l) => (
                    <Checkbox key={l.id} label={l.name} description={l.description ?? undefined} checked={lists.includes(l.id)} onCheckedChange={(v) => { setFieldErr(null); setLists(v ? [...lists, l.id] : lists.filter((x) => x !== l.id)); }} />
                  ))}
                  {fieldErr && <p id="lists-err" role="alert" className="text-sm text-danger-fg">{fieldErr}</p>}
                  {lists.length === subscribedLists.length && (
                    <p className="text-sm text-fg-muted">
                      That&apos;s every list you&apos;re on. {ctx.sender.name} may still send other marketing email.{" "}
                      <button type="button" className="font-medium text-accent-fg underline" onClick={() => setScope("all")}>Stop all marketing email instead</button>
                    </p>
                  )}
                </fieldset>
              )}
            </fieldset>
          ) : (
            <P>{ctx.sender.name} will stop sending marketing email to <span className="font-medium text-fg">{ctx.email}</span>.</P>
          )}
          <fieldset className="mt-8">
            <legend className="text-sm font-medium text-fg">Tell {ctx.sender.name} why <span className="font-normal text-fg-subtle">(optional)</span></legend>
            <div className="mt-3 space-y-2">
              {REASONS.map((r) => (
                <label key={r.value} className="flex cursor-pointer items-center gap-3 text-[15px] text-fg">
                  <input type="radio" name="reason" className="accent-[var(--accent)]" checked={reason === r.value} onChange={() => setReason(r.value)} />
                  {r.label}
                </label>
              ))}
            </div>
            {reason === "other" && <Textarea className="mt-3" aria-label="Your reason" rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />}
            {reason === "never_signed_up" && <p className="mt-3 text-sm text-fg-muted">Thanks. Mailer reviews senders whose recipients report this.</p>}
          </fieldset>
          {submitErr && <p role="alert" className="mt-6 rounded-lg border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger-fg">{submitErr}</p>}
          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row">
            <Button type="button" variant="secondary" size="lg" onClick={() => setStep("landing")} disabled={busy}>Go back</Button>
            <Button type="submit" size="lg" loading={busy}>{scope === "lists" ? "Update my preferences" : "Unsubscribe"}</Button>
          </div>
        </form>
      </Frame>
    );

  return (
    <Frame sender={ctx.sender}>
      <Heading step="landing">Unsubscribe from {ctx.sender.name}?</Heading>
      <P>
        You&apos;re getting marketing email from {ctx.sender.name} at <span className="font-medium text-fg">{ctx.email}</span>
        {ctx.message ? <>. This link came from &ldquo;{ctx.message.subject}&rdquo;, sent {fmt(ctx.message.sentAt)}.</> : "."}
      </P>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button size="lg" onClick={() => { setStep("confirm"); setScope("all"); }}>Unsubscribe</Button>
        {ctx.preferenceCentre.enabled && <Link href={prefs} className="inline-flex h-11 items-center justify-center rounded-lg border border-line px-5 text-[15px] font-medium text-fg hover:bg-hover">Manage preferences instead</Link>}
      </div>
      <Note>{TRANSACTIONAL}</Note>
    </Frame>
  );
}

function Resubscribe({ token, sender, onDone, mistake }: { token: string; sender: string; onDone: (c: RecipientContext) => void; mistake?: boolean }) {
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const key = React.useRef(newIdempotencyKey("resub"));
  return (
    <div className="mt-8 border-t border-line pt-6">
      <p className="text-sm text-fg-muted">{mistake ? "Unsubscribed by mistake?" : `Want to hear from ${sender} again?`}</p>
      {err && <p role="alert" className="mt-2 text-sm text-danger-fg">{err}</p>}
      <Button className="mt-3" variant="secondary" loading={busy} onClick={async () => {
        setBusy(true);
        setErr(null);
        try {
          onDone(await recipientApi.resubscribe(token, { idempotencyKey: key.current }));
        } catch (e) {
          setErr(e instanceof ApiError && e.code !== "server" ? e.message : "That didn't work. Please try again.");
        } finally {
          setBusy(false);
        }
      }}>Subscribe again</Button>
    </div>
  );
}

/* ================================================================== */
/* Preference centre                                                   */
/* ================================================================== */

export function PreferencesPage() {
  const token = useToken(1);
  const { ctx, error, loading, reload, setCtx } = useContext(token);
  const [marketing, setMarketing] = React.useState(true);
  const [lists, setLists] = React.useState<string[]>([]);
  const [step, setStep] = React.useState<"edit" | "confirm" | "saved">("edit");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [fieldErr, setFieldErr] = React.useState<string | null>(null);
  const [savedSummary, setSavedSummary] = React.useState<string>("");
  const key = React.useRef(newIdempotencyKey("prefs"));
  const init = React.useCallback((c: RecipientContext) => {
    setMarketing(c.status === "subscribed");
    setLists(c.preferenceCentre.lists.filter((l) => l.subscribed).map((l) => l.id));
  }, []);
  // Only when the loaded record changes.
  useOnChange([ctx], () => {
    if (ctx && step === "edit") init(ctx);
  });
  const unsubHref = `/u/${encodeURIComponent(token)}/`;

  if (loading && !ctx) return <Frame><Loading /></Frame>;
  if (error || !ctx) return <Frame><LinkProblem error={error ?? new ApiError("server", "")} token={token} onRetry={reload} /></Frame>;

  if (!ctx.preferenceCentre.enabled)
    return (
      <Frame sender={ctx.sender}>
        <Heading step="no-centre">Email preferences</Heading>
        <P>{ctx.sender.name} doesn&apos;t offer a choice of email types. You can stop all their marketing email instead.</P>
        {ctx.status === "unsubscribed" ? <Note>You&apos;re already unsubscribed from {ctx.sender.name}&apos;s marketing email.</Note> : <Link href={unsubHref} className="mt-6 inline-flex h-11 items-center rounded-lg bg-accent px-5 text-[15px] font-medium text-fg-on-accent hover:bg-accent-hover">Unsubscribe from all marketing</Link>}
      </Frame>
    );

  const orig = { marketing: ctx.status === "subscribed", lists: ctx.preferenceCentre.lists.filter((l) => l.subscribed).map((l) => l.id) };
  const dirty = marketing !== orig.marketing || (marketing && (lists.length !== orig.lists.length || lists.some((l) => !orig.lists.includes(l))));
  const name = (id: string) => ctx.preferenceCentre.lists.find((l) => l.id === id)?.name ?? id;
  const leaving = marketing ? orig.lists.filter((l) => !lists.includes(l)) : [];
  const joining = marketing ? lists.filter((l) => !orig.lists.includes(l)) : [];
  const blockedOptIn = ctx.status === "unsubscribed" && !ctx.canResubscribe;
  const hasLists = ctx.preferenceCentre.lists.length > 0;

  const review = (e: React.FormEvent) => {
    e.preventDefault();
    if (marketing && hasLists && !lists.length) return setFieldErr("Choose at least one type of email, or turn off all marketing email.");
    setStep("confirm");
  };
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const next = await recipientApi.updatePreferences(token, { marketing, listIds: marketing ? lists : [], idempotencyKey: key.current });
      setSavedSummary(!marketing ? `You won't get marketing email from ${ctx.sender.name}.` : hasLists ? `You'll get: ${lists.map(name).join(", ")}.` : `You'll get marketing email from ${ctx.sender.name}.`);
      setCtx(next);
      init(next);
      key.current = newIdempotencyKey("prefs");
      setStep("saved");
    } catch (e2) {
      setErr(e2 instanceof ApiError && e2.code !== "server" ? e2.message : "We couldn't save your preferences. Nothing has changed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (step === "saved")
    return (
      <Frame sender={ctx.sender}>
        <Heading step="saved" icon={<CheckCircle2 />} tone="success">Preferences saved</Heading>
        <div role="status"><P>{savedSummary}</P></div>
        <Note>{TRANSACTIONAL}</Note>
        <Button className="mt-6" variant="secondary" onClick={() => setStep("edit")}>Change again</Button>
      </Frame>
    );

  if (step === "confirm")
    return (
      <Frame sender={ctx.sender}>
        <Heading step="prefs-confirm">Confirm your changes</Heading>
        <ul className="space-y-2 text-[15px] text-fg">
          {!marketing && <li>Stop all marketing email from {ctx.sender.name}.</li>}
          {marketing && !orig.marketing && <li>Start getting marketing email from {ctx.sender.name} again.</li>}
          {leaving.length > 0 && <li>Stop: {leaving.map(name).join(", ")}</li>}
          {joining.length > 0 && <li>Start: {joining.map(name).join(", ")}</li>}
          {marketing && hasLists && <li className="text-fg-muted">Keep getting: {lists.filter((l) => !joining.includes(l)).map(name).join(", ") || "nothing else"}</li>}
        </ul>
        {err && <p role="alert" className="mt-6 rounded-lg border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger-fg">{err}</p>}
        <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row">
          <Button variant="secondary" size="lg" onClick={() => setStep("edit")} disabled={busy}>Go back</Button>
          <Button size="lg" loading={busy} onClick={save}>Confirm changes</Button>
        </div>
      </Frame>
    );

  return (
    <Frame sender={ctx.sender}>
      <Heading step="prefs-edit">Email preferences</Heading>
      <P>Choose what {ctx.sender.name} sends to <span className="font-medium text-fg">{ctx.email}</span>.</P>
      <form className="mt-8" noValidate onSubmit={review}>
        <div className="rounded-xl border border-line p-5">
          <Switch label={`Marketing email from ${ctx.sender.name}`} description={blockedOptIn ? "You can't opt back in from this link. Contact the sender if you'd like to hear from them again." : marketing ? "Turn off to stop all of it." : ctx.status === "unsubscribed" ? "You're unsubscribed. Turn on to opt back in." : "Off: you won't get any marketing email."} checked={marketing} disabled={blockedOptIn} onCheckedChange={(v) => { setMarketing(v); setFieldErr(null); if (v && !lists.length) setLists(ctx.preferenceCentre.lists.map((l) => l.id)); }} />
          <fieldset className="mt-5 space-y-4 border-t border-line pt-5" disabled={!marketing} aria-describedby={fieldErr ? "pref-err" : undefined}>
            <legend className="sr-only">Types of email</legend>
            {!hasLists && <p className="text-sm text-fg-muted">{ctx.sender.name} doesn&apos;t offer separate types of email for your address, so this setting covers all of their marketing email.</p>}
            {ctx.preferenceCentre.lists.map((l) => (
              <Checkbox key={l.id} label={l.name} description={l.description ?? undefined} disabled={!marketing} checked={marketing && lists.includes(l.id)} onCheckedChange={(v) => { setFieldErr(null); setLists(v ? [...lists, l.id] : lists.filter((x) => x !== l.id)); }} />
            ))}
            {fieldErr && <p id="pref-err" role="alert" className="text-sm text-danger-fg">{fieldErr}</p>}
          </fieldset>
        </div>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button type="submit" size="lg" disabled={!dirty}>Save preferences</Button>
          {!dirty && <span className="text-sm text-fg-subtle">No changes yet</span>}
        </div>
      </form>
      <Note>{TRANSACTIONAL}</Note>
    </Frame>
  );
}
