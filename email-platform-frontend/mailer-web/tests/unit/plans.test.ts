import { describe, expect, it } from "vitest";
import { PLAN_CATALOG } from "@/lib/plan-config";

describe("plan configuration", () => {
  it("is marked as placeholder until prices are final", () => {
    expect(PLAN_CATALOG.pricesFinal).toBe(false);
  });
  it("leaves unknown prices empty instead of inventing them", () => {
    expect(PLAN_CATALOG.creditPacks.every((p) => p.pricePaise === null)).toBe(true);
    const scale = PLAN_CATALOG.plans.find((p) => p.id === "scale")!;
    expect(scale.contactSales).toBe(true);
    expect(scale.prices.monthly).toBeNull();
  });
});
