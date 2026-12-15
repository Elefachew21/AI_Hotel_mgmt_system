import { describe, expect, it } from "vitest";
import { getIdempotencyScope } from "../src/services/idempotency.service.js";

describe("payment idempotency scopes", () => {
  it("scopes authenticated room attempts to the guest", () => {
    expect(getIdempotencyScope({ user: { id: "guest-1" } })).toBe("user:guest-1");
  });

  it("scopes public restaurant attempts to the bill token", () => {
    expect(getIdempotencyScope({ params: { token: "bill-token" } }, "bill-token")).toMatch(/^public:/);
  });

  it("rejects a public attempt without a bill scope", () => {
    expect(() => getIdempotencyScope({})).toThrow("An idempotency scope is required");
  });
});
