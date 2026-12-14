import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { demoOrgForRecipient } from "@/lib/api/demo";
import { bulkContacts, contactRecords, eligibleContacts, optedOut, updateContact } from "@/lib/api/demo-audience";
import { demoContactIdFor, demoOneClick, demoRecipientApi as api } from "@/lib/recipient/demo";

const org = () => demoOrgForRecipient("org_acme")!;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return (e as ApiError).code;
  }
};
const contactFor = async (token: string) => {
  await api.context(token);
  const id = demoContactIdFor(token);
  return contactRecords(org()).find((c) => c.id === id)!;
};

describe("recipient links", () => {
  it("separates invalid, expired and server errors", async () => {
    expect(await code(api.context("demo-invalid"))).toBe("token_invalid");
    expect(await code(api.context("not-a-demo-token"))).toBe("token_invalid");
    expect(await code(api.context("demo-expired"))).toBe("token_expired");
    expect(await code(api.context("demo-error"))).toBe("server");
  });
  it("never reveals the full address", async () => {
    const ctx = await api.context("demo-unit-mask");
    expect(ctx.email).toMatch(/^.•+@/);
  });
});

describe("unsubscribe", () => {
  it("withdraws consent, suppresses and excludes the contact from every audience", async () => {
    const c = await contactFor("demo-unit-all");
    const res = await api.unsubscribe("demo-unit-all", { scope: "all", idempotencyKey: "u-all-1" });
    expect(res.status).toBe("unsubscribed");
    const rec = contactRecords(org()).find((x) => x.id === c.id)!;
    expect(rec.consent.status).toBe("withdrawn");
    expect(rec.suppression?.reason).toBe("unsubscribed");
    expect(rec.suppression?.liftable).toBe(false);
    for (const l of ["lst_news", "lst_cust", "lst_web", "lst_ret"]) expect(eligibleContacts(org(), { listIds: [l], segmentIds: [] }).some((x) => x.id === c.id)).toBe(false);
  });
  it("is idempotent for a repeated request", async () => {
    const a = await api.unsubscribe("demo-unit-idem", { scope: "all", idempotencyKey: "u-idem" });
    const b = await api.unsubscribe("demo-unit-idem", { scope: "all", idempotencyKey: "u-idem" });
    expect(b).toEqual(a);
  });
  it("one-click unsubscribes without any page interaction", async () => {
    const c = await contactFor("demo-unit-oneclick");
    demoOneClick("demo-unit-oneclick");
    const rec = contactRecords(org()).find((x) => x.id === c.id)!;
    expect(rec.suppression?.source).toBe("One-click unsubscribe");
  });
  it("list opt-outs can't be undone by the customer", async () => {
    const c = await contactFor("demo-unit-list");
    await api.unsubscribe("demo-unit-list", { scope: "lists", listIds: ["lst_news"], idempotencyKey: "u-list" });
    expect(optedOut(org(), c.id, "lst_news")).toBe(true);
    const rec = contactRecords(org()).find((x) => x.id === c.id)!;
    const actor = { id: "u_demo", name: "Priya Sharma" };
    expect(await code(updateContact(org(), actor, c.id, { email: rec.email, firstName: rec.firstName, lastName: rec.lastName, phone: rec.phone, fields: rec.fields, listIds: [...rec.listIds, "lst_news"] }))).toBe("validation");
    const bulk = await bulkContacts(org(), actor, { ids: [c.id] }, { action: "add_to_list", listId: "lst_news" });
    expect(bulk.optedOut).toBe(1);
    expect(contactRecords(org()).find((x) => x.id === c.id)!.listIds).not.toContain("lst_news");
  });
  it("only lists offered in the preference centre can be left", async () => {
    expect(await code(api.unsubscribe("demo-unit-offered", { scope: "lists", listIds: ["lst_ret"], idempotencyKey: "u-off" }))).toBe("validation");
  });
  it("a recipient who complained can't opt back in", async () => {
    expect(await code(api.resubscribe("demo-complained", { idempotencyKey: "u-c" }))).toBe("forbidden");
    expect(await code(api.updatePreferences("demo-complained", { marketing: true, listIds: ["lst_news"], idempotencyKey: "u-c2" }))).not.toBe("ok");
  });
});
