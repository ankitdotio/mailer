"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, ShieldCheck } from "lucide-react";
import { Alert, Button, Field, Input } from "@mailer/ui";
import { API_MODE } from "@/lib/api/mode";
import { adminApi } from "@/lib/admin";
import { DEMO_ADMINS } from "@/lib/admin/demo";
import { roleName } from "@/lib/admin/labels";
import { useAdmin } from "@/lib/admin/session";
import { PasswordInput } from "@/components/admin/shared";
import { asApiError } from "./kit";

/** Admin sign-in: separate from customer sign-in, always followed by MFA. */
export function AdminLoginPage() {
  const router = useRouter();
  const { state, setSession } = useAdmin();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [challenge, setChallenge] = React.useState<string | null>(null);
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (state.status === "signed_in") router.replace("/admin");
  }, [state.status, router]);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) x.email = "Enter your Mailer staff email.";
    if (!password) x.password = "Enter your password.";
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.auth.signIn(email.trim(), password);
      setChallenge(r.challengeId);
      setPassword("");
    } catch (x2) {
      setError(asApiError(x2).message);
    } finally {
      setBusy(false);
    }
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setErrs({ code: "Enter the 6-digit code from your authenticator app." });
    setBusy(true);
    setError(null);
    try {
      setSession(await adminApi.auth.verifyMfa(challenge!, code));
      router.replace("/admin");
    } catch (x2) {
      const ae = asApiError(x2);
      if (ae.code === "rate_limited" || ae.code === "code_expired") {
        setChallenge(null);
        setCode("");
      }
      setError(ae.message);
    } finally {
      setBusy(false);
    }
  };

  const reason = state.status === "signed_out" ? state.reason : undefined;
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <div className="bg-[#7C2D12] px-4 py-1.5 text-center text-xs font-medium text-white">Restricted system. For authorized Mailer staff only. Access is logged.</div>
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-lg bg-[#7C2D12] text-white"><ShieldCheck className="size-5" aria-hidden /></span>
            <div>
              <h1 className="text-lg font-semibold text-fg">Mailer Admin</h1>
              <p className="text-xs text-fg-muted">Not the customer app. Customer accounts can&apos;t sign in here.</p>
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
            {reason && !error && <Alert tone="info" title={reason} className="mb-4" />}
            {error && <Alert tone="danger" title={error} className="mb-4" onDismiss={() => setError(null)} />}
            {!challenge ? (
              <form onSubmit={signIn} className="space-y-4" noValidate>
                <Field label="Staff email" error={errs.email} required>
                  {(p) => <Input {...p} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}
                </Field>
                <Field label="Password" error={errs.password} required>
                  {(p) => <PasswordInput {...p} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
                </Field>
                <Button type="submit" className="w-full" loading={busy}>Continue</Button>
                <p className="text-xs text-fg-subtle">Admin access is granted by a super admin. Sign-in needs your authenticator app or security key every time.</p>
              </form>
            ) : (
              <form onSubmit={verify} className="space-y-4" noValidate>
                <p className="text-sm text-fg-muted">Enter the code from your authenticator app for {email}.</p>
                <Field label="Authenticator code" error={errs.code} required>
                  {(p) => <Input {...p} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => { setCode(e.target.value); setErrs({}); }} />}
                </Field>
                <Button type="submit" className="w-full" loading={busy}>Verify and sign in</Button>
                <button type="button" className="text-sm text-fg-muted hover:text-fg" onClick={() => { setChallenge(null); setCode(""); }}>Use a different account</button>
              </form>
            )}
          </div>
          {API_MODE === "demo" && (
            <div className="mt-4 rounded-xl border border-warning/40 bg-warning/5 p-4 text-xs text-fg-muted">
              <p className="mb-2 flex items-center gap-1.5 font-medium text-fg"><FlaskConical className="size-3.5" aria-hidden />Demo admin accounts</p>
              <p className="mb-2">Password <span className="font-mono">Admin#Pass2026</span>, authenticator code <span className="font-mono">123456</span>. Each role sees and can do different things.</p>
              <ul className="space-y-1">
                {DEMO_ADMINS.map((a) => (
                  <li key={a.id}>
                    <button type="button" className="text-left hover:text-fg" onClick={() => { setEmail(a.email); setPassword("Admin#Pass2026"); setChallenge(null); }}>
                      <span className="font-mono">{a.email}</span> · {roleName[a.role]}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
