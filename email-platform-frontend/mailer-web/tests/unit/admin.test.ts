import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { demoAdminApi as api } from "@/lib/admin/demo";

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return (e as ApiError).code;
  }
};
const signIn = async (email: string) => {
  await api.auth.signOut();
  const c = await api.auth.signIn(email, "Admin#Pass2026");
  return api.auth.verifyMfa(c.challengeId, "123456");
};
const key = () => `k-${Math.random()}`;
const reason = "Unit test: verifying the rule holds.";

describe("admin sessions", () => {
  beforeEach(async () => {
    await api.auth.signOut();
  });
  it("needs a password and MFA", async () => {
    expect(await code(api.auth.signIn("meera.nair@mailer.example", "wrong"))).toBe("invalid_credentials");
    const c = await api.auth.signIn("meera.nair@mailer.example", "Admin#Pass2026");
    expect(c.mfaRequired).toBe(true);
    expect(await code(api.overview())).toBe("session_expired");
    expect(await code(api.auth.verifyMfa(c.challengeId, "000000"))).toBe("code_invalid");
    const s = await api.auth.verifyMfa(c.challengeId, "123456");
    expect(s.admin.role).toBe("super_admin");
  });
  it("never returns provider tokens in organization records", async () => {
    await signIn("meera.nair@mailer.example");
    const o = await api.orgs.get("org_acme");
    expect(JSON.stringify(o)).not.toMatch(/access_?token|refresh_?token|client_secret|ya29\./i);
    expect(o.ownerEmail).toContain("•");
  });
});

describe("RBAC, step-up, reasons", () => {
  it("refuses a support admin and audits the denial", async () => {
    await signIn("divya.shah@mailer.example");
    expect(await code(api.orgs.addRestriction("org_saffron", { type: "pause_all", expiresAt: null, reason, idempotencyKey: key() }))).toBe("forbidden");
    const log = await api.audit.list({ action: "access.denied", page: 1, pageSize: 5 });
    expect(log.items[0]!.admin.email).toBe("divya.shah@mailer.example");
  });
  it("needs step-up for high-risk actions, then allows them", async () => {
    await signIn("kavya.menon@mailer.example");
    const input = { type: "block_marketing" as const, expiresAt: null, reason, idempotencyKey: key() };
    expect(await code(api.orgs.addRestriction("org_saffron", input))).toBe("step_up_required");
    await api.auth.stepUp("123456");
    expect(await code(api.orgs.addRestriction("org_saffron", input))).toBe("ok");
  });
  it("needs a reason of at least 10 characters", async () => {
    await signIn("meera.nair@mailer.example");
    await api.auth.stepUp("123456");
    expect(await code(api.orgs.setStatus("org_saffron", { status: "suspended", reason: "short", idempotencyKey: key() }))).toBe("validation");
  });
  it("suppression releases need two different admins", async () => {
    await signIn("kavya.menon@mailer.example");
    await api.auth.stepUp("123456");
    const s = await api.suppressions.add({ email: "unit@two.example", reasonCode: "manual", scope: "global", reason, idempotencyKey: key() });
    await api.suppressions.requestRelease(s.id, { reason, idempotencyKey: key() });
    expect(await code(api.suppressions.release(s.id, { reason, idempotencyKey: key() }))).toBe("forbidden");
    await signIn("meera.nair@mailer.example");
    await api.auth.stepUp("123456");
    expect(await code(api.suppressions.release(s.id, { reason, idempotencyKey: key() }))).toBe("ok");
  });
  it("refunds can't exceed what's left and stay pending until Razorpay confirms", async () => {
    await signIn("sanjay.gupta@mailer.example");
    await api.auth.stepUp("123456");
    const b = await api.billing.ops();
    const p = b.payments.find((x) => x.status === "succeeded")!;
    expect(await code(api.billing.refund(p.id, { amountPaise: p.amountPaise + 1, reason, idempotencyKey: key() }))).toBe("validation");
    const adj = await api.billing.refund(p.id, { amountPaise: 100, reason, idempotencyKey: key() });
    expect(adj.status).toBe("pending");
  });
});
