/**
 * Plan and credit-pack configuration. The single place prices and limits are defined.
 *
 * These are PLACEHOLDER values. The real catalogue is billing configuration served by the API
 * (GET /v1/orgs/:org/billing/catalog), mirrored in Razorpay as plans. While `pricesFinal` is
 * false, every screen that shows a price says the prices aren't final.
 */
import type { PlanCatalog, PlanConfig } from "@/lib/api/types";

export const PLAN_CATALOG: PlanCatalog = {
  currency: "INR",
  pricesFinal: false,
  source: "Placeholder billing configuration (lib/plan-config.ts). Final prices are set in billing configuration and Razorpay.",
  taxNote: "Prices exclude GST, which is added at checkout and shown on each invoice.",
  plans: [
    {
      id: "free",
      name: "Free",
      description: "Try Mailer with a verified domain and one mailbox.",
      prices: { monthly: 0, annual: 0 },
      contactSales: false,
      limits: { emailsPerMonth: 3000, contacts: 500, teamMembers: 2, sendingDomains: 1, mailboxes: 1 },
      features: ["Campaign builder and analytics", "Mailer footer on campaigns"],
    },
    {
      id: "starter",
      name: "Starter",
      description: "For small teams sending regular newsletters.",
      prices: { monthly: 149900, annual: null },
      contactSales: false,
      limits: { emailsPerMonth: 25000, contacts: 5000, teamMembers: 5, sendingDomains: 3, mailboxes: 3 },
      features: ["Scheduling and segments", "No Mailer footer"],
    },
    {
      id: "growth",
      name: "Growth",
      description: "For growing teams running campaigns and transactional email.",
      prices: { monthly: 499900, annual: null },
      contactSales: false,
      limits: { emailsPerMonth: 100000, contacts: 25000, teamMembers: 15, sendingDomains: 10, mailboxes: 10 },
      features: ["API and webhooks", "Roles and audit log", "Priority email support"],
    },
    {
      id: "scale",
      name: "Scale",
      description: "For high volume, multiple brands and procurement needs.",
      prices: { monthly: null, annual: null },
      contactSales: true,
      limits: { emailsPerMonth: null, contacts: null, teamMembers: null, sendingDomains: null, mailboxes: null },
      features: ["Volume pricing", "Dedicated onboarding", "Custom sending limits after review", "DPA and security review support"],
    },
  ],
  creditPacks: [
    { id: "pack_10k", emails: 10000, pricePaise: null, validDays: 365 },
    { id: "pack_50k", emails: 50000, pricePaise: null, validDays: 365 },
  ],
};

export const planById = (id: string): PlanConfig | undefined => PLAN_CATALOG.plans.find((p) => p.id === id);

export function rupees(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: paise % 100 ? 2 : 0, minimumFractionDigits: paise % 100 ? 2 : 0 })}`;
}

const n = (x: number | null, unit: string) => (x === null ? `Custom ${unit}` : `${x.toLocaleString("en-IN")} ${unit}`);

/** Limit lines for a plan, in plan-card order. */
export function limitLines(p: PlanConfig) {
  const l = p.limits;
  return [n(l.emailsPerMonth, "emails a month"), n(l.contacts, "contacts"), n(l.sendingDomains, l.sendingDomains === 1 ? "verified domain" : "verified domains"), n(l.mailboxes, l.mailboxes === 1 ? "connected mailbox" : "connected mailboxes"), n(l.teamMembers, "team members")];
}
