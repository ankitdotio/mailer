"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Clock, LogOut, MailCheck, MailOpen, RefreshCw, ShieldCheck } from "lucide-react";
import { Alert, Button, Checkbox, Field, Input, Spinner } from "@mailer/ui";
import { api, ApiError, API_MODE } from "@/lib/api";
import { demoControls } from "@/lib/api/demo";
import { landingPath, useSession } from "@/lib/session";
import { AuthShell, Divider, FormError, GoogleButton, PasswordInput, PasswordStrength, emailOk, passwordRules } from "./shell";
import { CodeInput, useCooldown } from "./code-input";

const msg = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

/* ------------------------------------------------------------------ */
/* Signup                                                              */
/* ------------------------------------------------------------------ */

export function SignupScreen() {
  const router = useRouter();
  const [v, setV] = React.useState({ name: "", email: "", password: "", confirm: "" });
  const [agree, setAgree] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<React.ReactNode>(null);
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (v.name.trim().length < 2) next.name = "Enter your full name.";
    if (!emailOk(v.email)) next.email = "Enter a valid work email, like you@company.com.";
    if (!passwordRules(v.password, v.email).every((r) => r.ok)) next.password = "Choose a stronger password that meets all four rules.";
    if (v.confirm !== v.password) next.confirm = "Passwords don't match.";
    if (!agree) next.agree = "Agree to the terms and privacy policy to continue.";
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) {
      (e.currentTarget.querySelector("[aria-invalid='true']") as HTMLElement | null)?.focus();
      return;
    }
    setBusy(true);
    try {
      const { email } = await api.auth.signup({ name: v.name, email: v.email, password: v.password, acceptTerms: true });
      router.push(`/verify-email?email=${encodeURIComponent(email)}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "email_taken") {
        setErrors({ email: "This email is already registered." });
        setFormError(
          <>
            An account with this email already exists.{" "}
            <Link href={`/login?email=${encodeURIComponent(v.email)}`} className="font-semibold underline">
              Sign in instead
            </Link>{" "}
            or{" "}
            <Link href="/forgot-password" className="font-semibold underline">
              reset your password
            </Link>
            .
          </>,
        );
      } else {
        setErrors(err instanceof ApiError && err.fields ? err.fields : {});
        setFormError(msg(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Create your Mailer account"
      description="Start free. Verify a domain and send your first campaign today."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            Sign in
          </Link>
        </>
      }
    >
      <GoogleButton label="Sign up with Google" href={api.auth.googleStartUrl("/onboarding")} />
      <Divider label="or with email" />
      {formError && <Alert tone="danger" title={formError} className="mb-5" />}
      <form noValidate onSubmit={submit} className="space-y-4">
        <Field label="Full name" error={errors.name}>
          {(p) => <Input {...p} autoComplete="name" value={v.name} onChange={set("name")} />}
        </Field>
        <Field label="Work email" error={errors.email}>
          {(p) => <Input {...p} type="email" autoComplete="email" value={v.email} onChange={set("email")} placeholder="you@company.com" />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(p) => (
            <>
              <PasswordInput {...p} newPassword value={v.password} onChange={set("password")} />
              <PasswordStrength password={v.password} email={v.email} />
            </>
          )}
        </Field>
        <Field label="Confirm password" error={errors.confirm} success={v.confirm && v.confirm === v.password ? "Passwords match" : undefined}>
          {(p) => <PasswordInput {...p} newPassword value={v.confirm} onChange={set("confirm")} />}
        </Field>
        <div>
          <Checkbox
            checked={agree}
            onCheckedChange={(c) => setAgree(c === true)}
            invalid={!!errors.agree}
            label={
              <>
                I agree to the{" "}
                <Link href="/legal/terms" className="text-accent-fg underline">
                  Terms
                </Link>{" "}
                and{" "}
                <Link href="/legal/privacy" className="text-accent-fg underline">
                  Privacy policy
                </Link>
                .
              </>
            }
          />
          {errors.agree && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-danger-fg">
              {errors.agree}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" fullWidth loading={busy}>
          Create account
        </Button>
      </form>
    </AuthShell>
  );
}

/* ------------------------------------------------------------------ */
/* Login                                                               */
/* ------------------------------------------------------------------ */

export function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { setSession } = useSession();
  const [email, setEmail] = React.useState(params.get("email") ?? "");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErr, setFieldErr] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const next = params.get("next");
  const reason = params.get("reason");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const f: Record<string, string> = {};
    if (!emailOk(email)) f.email = "Enter the email you signed up with.";
    if (!password) f.password = "Enter your password.";
    setFieldErr(f);
    setError(null);
    if (Object.keys(f).length) return;
    setBusy(true);
    try {
      const r = await api.auth.login({ email, password });
      if (r.status === "signed_in") {
        setSession(r.session);
        router.push(landingPath(r.session, next));
      } else if (r.status === "otp_required") {
        router.push(`/login/verify?c=${encodeURIComponent(r.challengeId)}&hint=${encodeURIComponent(r.emailHint)}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
      } else {
        router.push(`/verify-email?email=${encodeURIComponent(r.email)}&pending=1`);
      }
    } catch (err) {
      setError(msg(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to manage your domains, mailboxes and campaigns."
      footer={
        <>
          New to Mailer?{" "}
          <Link href="/signup" className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            Create an account
          </Link>
        </>
      }
    >
      {reason === "expired" && <Alert tone="info" title="Your session ended. Sign in to pick up where you left off." className="mb-5" />}
      {reason === "reset" && <Alert tone="success" title="Password updated. Sign in with your new password." className="mb-5" />}
      {reason === "logout" && <Alert tone="success" title="You've signed out." className="mb-5" />}
      <GoogleButton href={api.auth.googleStartUrl(next ?? undefined)} />
      <Divider label="or with email" />
      <FormError error={error} />
      <form noValidate onSubmit={submit} className="space-y-4">
        <Field label="Work email" error={fieldErr.email}>
          {(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!fieldErr.email || !!error || undefined} />}
        </Field>
        <div>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label htmlFor="login-password" className="text-sm font-medium text-fg">
              Password
            </label>
            <Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`} className="text-sm text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
              Forgot password?
            </Link>
          </div>
          <PasswordInput id="login-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!fieldErr.password || !!error || undefined} />
          {fieldErr.password && <p className="mt-1.5 text-xs font-medium text-danger-fg">{fieldErr.password}</p>}
        </div>
        <Button type="submit" size="lg" fullWidth loading={busy}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}

/* ------------------------------------------------------------------ */
/* Login OTP                                                           */
/* ------------------------------------------------------------------ */

export function LoginOtpScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { setSession } = useSession();
  const challenge = params.get("c") ?? "";
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const cd = useCooldown(30);

  async function verify(c = code) {
    if (c.length !== 6) return setError(new ApiError("code_invalid", "Enter all 6 digits."));
    setBusy(true);
    setError(null);
    try {
      const s = await api.auth.verifyLoginOtp(challenge, c);
      setSession(s);
      router.push(landingPath(s, params.get("next")));
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("server", msg(e)));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Enter your sign-in code"
      description={
        <>
          We sent a 6-digit code to <span className="font-medium text-fg">{params.get("hint") ?? "your email"}</span>. It expires in 10 minutes.
        </>
      }
      footer={
        <Link href="/login" className="inline-flex items-center gap-1 font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          <ArrowLeft className="size-3.5" /> Use a different account
        </Link>
      }
    >
      {error && (
        <Alert
          tone="danger"
          title={error.message}
          className="mb-5"
          actions={
            error.code === "code_expired" ? (
              <Button
                size="xs"
                variant="secondary"
                onClick={async () => {
                  await api.auth.resendLoginOtp(challenge);
                  cd.restart();
                  setError(null);
                }}
              >
                Send a new code
              </Button>
            ) : undefined
          }
        />
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
        className="space-y-5"
      >
        <CodeInput value={code} onChange={setCode} onComplete={(c) => void verify(c)} invalid={!!error} disabled={busy} />
        <Button type="submit" size="lg" fullWidth loading={busy} leadingIcon={<ShieldCheck />}>
          Verify and sign in
        </Button>
      </form>
      <ResendRow cooldown={cd} onResend={() => api.auth.resendLoginOtp(challenge)} />
    </AuthShell>
  );
}

function ResendRow({ cooldown, onResend }: { cooldown: ReturnType<typeof useCooldown>; onResend: () => Promise<void> }) {
  const [sent, setSent] = React.useState(false);
  return (
    <p className="mt-5 text-center text-sm text-fg-muted" aria-live="polite">
      {sent && cooldown.left > 0 ? "New code sent. " : "Didn't get it? "}
      {cooldown.left > 0 ? (
        <span className="tabular">Resend in {cooldown.left}s</span>
      ) : (
        <button
          className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg"
          onClick={async () => {
            await onResend();
            setSent(true);
            cooldown.restart();
          }}
        >
          Resend code
        </button>
      )}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Email verification                                                  */
/* ------------------------------------------------------------------ */

export function VerifyEmailScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { setSession } = useSession();
  const email = params.get("email") ?? "";
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<null | string>(null);
  const cd = useCooldown(30);

  async function verify(c = code) {
    if (c.length !== 6) return setError(new ApiError("code_invalid", "Enter all 6 digits."));
    setBusy(true);
    setError(null);
    try {
      const s = await api.auth.verifyEmail(email, c);
      setSession(s);
      setDone(landingPath(s));
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("server", msg(e)));
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthShell title="Email verified" description="Your email address is confirmed. Next, tell us about your business so we can set up your organization.">
        <div className="flex flex-col items-center rounded-xl border border-success-border bg-success-soft p-6 text-center">
          <span className="flex size-12 animate-pop-in items-center justify-center rounded-full bg-success text-white">
            <MailCheck className="size-6" />
          </span>
          <p className="mt-3 text-sm text-fg">{email}</p>
        </div>
        <Button size="lg" fullWidth className="mt-6" onClick={() => router.push(done)} trailingIcon={<span aria-hidden>→</span>}>
          Continue
        </Button>
      </AuthShell>
    );
  }

  if (!email) {
    return (
      <AuthShell title="Check your inbox" description="Open the verification email we sent you, or start again if you can't find it.">
        <Link href="/signup" className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          Back to sign up
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Verify your email"
      description={
        <>
          We sent a 6-digit code to <span className="font-medium text-fg">{email}</span>. Enter it below, or click the link in the email.
        </>
      }
      footer={
        <>
          Wrong email?{" "}
          <Link href="/signup" className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            Start again
          </Link>
        </>
      }
    >
      {params.get("pending") && !error && (
        <Alert tone="warning" title="Verify your email to sign in" className="mb-5">
          Your account is waiting for email verification.
        </Alert>
      )}
      {!params.get("pending") && !error && (
        <div className="mb-6 flex items-center gap-3 rounded-lg border border-line bg-subtle p-3.5 text-sm text-fg-muted">
          <MailOpen className="size-5 shrink-0 text-accent" aria-hidden />
          <span>
            <span className="font-medium text-fg">Verification pending.</span> The email can take a minute. Check spam if you don&apos;t see it.
          </span>
        </div>
      )}
      {error && (
        <Alert
          tone="danger"
          title={error.message}
          className="mb-5"
          actions={
            error.code === "code_expired" ? (
              <Button
                size="xs"
                variant="secondary"
                leadingIcon={<RefreshCw />}
                onClick={async () => {
                  await api.auth.resendVerification(email);
                  cd.restart();
                  setError(null);
                }}
              >
                Send a new code
              </Button>
            ) : undefined
          }
        />
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
        className="space-y-5"
      >
        <CodeInput value={code} onChange={setCode} onComplete={(c) => void verify(c)} invalid={!!error} disabled={busy} />
        <Button type="submit" size="lg" fullWidth loading={busy}>
          Verify email
        </Button>
      </form>
      <ResendRow cooldown={cd} onResend={() => api.auth.resendVerification(email)} />
    </AuthShell>
  );
}

/* ------------------------------------------------------------------ */
/* Forgot / reset password                                             */
/* ------------------------------------------------------------------ */

export function ForgotPasswordScreen() {
  const params = useSearchParams();
  const [email, setEmail] = React.useState(params.get("email") ?? "");
  const [err, setErr] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  return (
    <AuthShell
      title={sent ? "Check your email" : "Reset your password"}
      description={
        sent ? (
          <>
            If an account exists for <span className="font-medium text-fg">{email}</span>, we&apos;ve sent a link to reset its password. The link works for 30 minutes.
          </>
        ) : (
          "Enter the email you use for Mailer and we'll send you a reset link."
        )
      }
      footer={
        <Link href="/login" className="inline-flex items-center gap-1 font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          <ArrowLeft className="size-3.5" /> Back to sign in
        </Link>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg border border-line bg-subtle p-4 text-sm text-fg-muted">
            <MailOpen className="size-5 shrink-0 text-accent" aria-hidden /> Didn&apos;t get it? Check spam, or try again in a minute.
          </div>
          {API_MODE === "demo" && (
            <Alert tone="warning" title="Demo mode: no email was sent">
              <Link href="/reset-password?token=demo-reset-token" className="font-medium underline">
                Open the demo reset link
              </Link>{" "}
              or try an{" "}
              <Link href="/reset-password?token=expired" className="font-medium underline">
                expired link
              </Link>
              .
            </Alert>
          )}
          <Button variant="secondary" fullWidth onClick={() => setSent(false)}>
            Use a different email
          </Button>
        </div>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!emailOk(email)) return setErr("Enter a valid email address.");
            setErr(undefined);
            setBusy(true);
            try {
              await api.auth.forgotPassword(email);
              setSent(true);
            } catch (e2) {
              setErr(msg(e2));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Work email" error={err}>
            {(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <Button type="submit" size="lg" fullWidth loading={busy}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = React.useState<"checking" | "ready" | "expired">("checking");
  const [email, setEmail] = React.useState("");
  const [pw, setPw] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    api.auth
      .checkResetToken(token)
      .then((r) => {
        setEmail(r.email);
        setState("ready");
      })
      .catch(() => setState("expired"));
  }, [token]);

  if (state === "checking")
    return (
      <AuthShell title="Checking your link…">
        <div className="flex justify-center py-6 text-accent">
          <Spinner size={24} />
        </div>
      </AuthShell>
    );

  if (state === "expired")
    return (
      <AuthShell title="This link has expired" description="Reset links work once and for 30 minutes. Request a new one to continue.">
        <div className="flex flex-col items-center rounded-xl border border-warning-border bg-warning-soft p-6">
          <Clock className="size-8 text-warning" aria-hidden />
        </div>
        <Button size="lg" fullWidth className="mt-6" onClick={() => router.push("/forgot-password")}>
          Request a new link
        </Button>
      </AuthShell>
    );

  return (
    <AuthShell title="Choose a new password" description={<>For <span className="font-medium text-fg">{email}</span>. You&apos;ll be signed out of other devices.</>}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f: Record<string, string> = {};
          if (!passwordRules(pw, email).every((r) => r.ok)) f.pw = "Choose a stronger password that meets all four rules.";
          if (pw !== confirm) f.confirm = "Passwords don't match.";
          setErrors(f);
          if (Object.keys(f).length) return;
          setBusy(true);
          try {
            await api.auth.resetPassword(token, pw);
            router.push("/login?reason=reset");
          } catch (e2) {
            if (e2 instanceof ApiError && e2.code === "token_expired") setState("expired");
            else setErrors({ pw: msg(e2) });
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="New password" error={errors.pw}>
          {(p) => (
            <>
              <PasswordInput {...p} newPassword value={pw} onChange={(e) => setPw(e.target.value)} />
              <PasswordStrength password={pw} email={email} />
            </>
          )}
        </Field>
        <Field label="Confirm new password" error={errors.confirm}>
          {(p) => <PasswordInput {...p} newPassword value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        </Field>
        <Button type="submit" size="lg" fullWidth loading={busy}>
          Update password
        </Button>
      </form>
    </AuthShell>
  );
}

/* ------------------------------------------------------------------ */
/* Google callback, logout, session expired                            */
/* ------------------------------------------------------------------ */

export function GoogleCallbackScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { setSession, refresh } = useSession();
  const [error, setError] = React.useState<string | null>(params.get("error") ? "Google sign-in was cancelled or failed. Try again or use email." : null);

  React.useEffect(() => {
    if (error) return;
    (async () => {
      // Real mode: the API finished OAuth (state + PKCE checked server-side) and set the session cookie before redirecting here.
      const s = API_MODE === "demo" ? demoControls.googleSignIn() : await refresh();
      if (!s) return setError("We couldn't complete Google sign-in. Try again or use email.");
      setSession(s);
      router.replace(landingPath(s, params.get("next")));
    })();
  }, [error, params, refresh, router, setSession]);

  return (
    <AuthShell title={error ? "Google sign-in didn't finish" : "Signing you in with Google…"}>
      {error ? (
        <>
          <Alert tone="danger" title={error} />
          <Button size="lg" fullWidth variant="secondary" className="mt-6" onClick={() => router.push("/login")}>
            Back to sign in
          </Button>
        </>
      ) : (
        <div className="flex justify-center py-6 text-accent">
          <Spinner size={24} />
        </div>
      )}
    </AuthShell>
  );
}

export function LogoutScreen() {
  const router = useRouter();
  const { setSession } = useSession();
  const [error, setError] = React.useState(false);
  React.useEffect(() => {
    api.auth
      .logout()
      .then(() => {
        setSession(null);
        router.replace("/login?reason=logout");
      })
      .catch(() => setError(true));
  }, [router, setSession]);
  return (
    <AuthShell title={error ? "Couldn't sign you out" : "Signing you out…"}>
      {error ? (
        <Button size="lg" fullWidth leadingIcon={<LogOut />} onClick={() => location.reload()}>
          Try again
        </Button>
      ) : (
        <div className="flex justify-center py-6 text-accent">
          <Spinner size={24} />
        </div>
      )}
    </AuthShell>
  );
}

export function SessionExpiredScreen() {
  const params = useSearchParams();
  const next = params.get("next");
  return (
    <AuthShell title="Your session has expired" description="For your security, we sign you out after a period of inactivity or when you sign out elsewhere. Nothing you saved was lost.">
      <div className="flex flex-col items-center rounded-xl border border-line bg-subtle p-6">
        <Clock className="size-8 text-fg-subtle" aria-hidden />
      </div>
      <Link
        href={`/login?reason=expired${next ? `&next=${encodeURIComponent(next)}` : ""}`}
        className="mt-6 flex h-11 w-full items-center justify-center rounded-lg bg-accent text-md font-medium text-white hover:bg-accent-hover"
      >
        Sign in again
      </Link>
    </AuthShell>
  );
}
