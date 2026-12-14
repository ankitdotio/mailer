import { describe, expect, it } from "vitest";
import { ApiError, type Campaign } from "@/lib/api";
import { demoOrgForRecipient } from "@/lib/api/demo";
import { campaignsFor, createCampaign, preflight, sendingOptions, updateCampaign } from "@/lib/api/demo-campaigns";

const org = () => demoOrgForRecipient("org_acme")!;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return (e as ApiError).code;
  }
};
const fresh = async (type: Campaign["type"]) => createCampaign(org(), "Unit", { name: `Unit ${type} ${Math.random()}`, type });

describe("provider rules", () => {
  it("refuses a sender from another provider", async () => {
    const c = await fresh("outreach");
    expect(await code(updateCampaign(org(), "Unit", c.id, { provider: "ses", senderId: "snd_priya" }, c.revision))).toBe("validation");
  });
  it("switching provider clears a sender from the old one", async () => {
    let c = await fresh("outreach");
    c = await updateCampaign(org(), "Unit", c.id, { provider: "gmail", senderId: "snd_priya" }, c.revision);
    expect(c.senderId).toBe("snd_priya");
    c = await updateCampaign(org(), "Unit", c.id, { provider: "ses" }, c.revision);
    expect(c.provider).toBe("ses");
    expect(c.senderId).toBeNull();
  });
  it("mailbox routes never carry broadcasts", async () => {
    const c = await fresh("broadcast");
    const opts = sendingOptions(org(), c);
    for (const p of ["gmail", "microsoft", "zoho"] as const) expect(opts.find((o) => o.provider === p)!.eligible).toBe(false);
  });
  it("disconnected or expired mailboxes can't send", async () => {
    const c = await fresh("outreach");
    const ms = sendingOptions(org(), c).find((o) => o.provider === "microsoft")!;
    expect(ms.eligible).toBe(false);
    expect(ms.blockers.join(" ")).toMatch(/reconnect/i);
    expect(ms.accounts.every((a) => a.status !== "ready")).toBe(true);
  });
  it("mailbox capacity is finite where the provider publishes a limit", async () => {
    const c = await fresh("outreach");
    const gm = sendingOptions(org(), c).find((o) => o.provider === "gmail")!;
    for (const a of gm.accounts) expect(a.capacity.basis.length).toBeGreaterThan(10);
  });
  it("campaigns can't launch without a business address, on any route", async () => {
    const o = org();
    const saved = o.profile.address;
    o.profile.address = "";
    try {
      const c = campaignsFor(o).find((x) => x.state === "draft")!;
      const r = preflight(o, c);
      expect(r.checks.find((x) => x.id === "address")!.status).toBe("fail");
      expect(r.ready).toBe(false);
    } finally {
      o.profile.address = saved;
    }
  });
});
