import { describe, expect, it } from "vitest";
import { calculateCharges } from "../src/services/pricing.service.js";

describe("pricing calculations", () => {
  it("calculates inclusive service charge and tax from the configured rates", () => {
    expect(calculateCharges(100, { serviceChargeRate: 10, taxRate: 15, currency: "ETB" })).toMatchObject({ baseAmount: 100, serviceChargeAmount: 10, taxAmount: 15, totalAmount: 125, currency: "ETB" });
  });
  it("does not change the base amount when rates are zero", () => {
    expect(calculateCharges(125.5, { serviceChargeRate: 0, taxRate: 0 }).totalAmount).toBe(125.5);
  });
});
