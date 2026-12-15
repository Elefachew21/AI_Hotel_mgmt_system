import { describe, expect, it } from "vitest";
import {
  startHousekeepingTask,
  completeHousekeepingTask,
} from "../src/services/housekeeping.service.js";
import {
  getKitchenOrderTickets,
  startCooking,
  markKotReady,
  cancelKot,
} from "../src/services/kitchenOrderTicket.service.js";

const actor = (permissions = []) => ({
  id: "507f1f77bcf86cd799439011",
  status: "ACTIVE",
  roleRef: {
    name: "TEST_OPERATOR",
    isActive: true,
    permissions: permissions.map((key) => ({ key, isActive: true })),
  },
});

describe("housekeeping and KOT service authorization", () => {
  it("requires an authorized actor for housekeeping transitions", async () => {
    await expect(startHousekeepingTask("507f1f77bcf86cd799439012")).rejects.toMatchObject({ statusCode: 403 });
    await expect(completeHousekeepingTask("507f1f77bcf86cd799439012", actor())).rejects.toMatchObject({ statusCode: 403 });
  });

  it("requires an authorized actor for KOT reads and transitions", async () => {
    await expect(getKitchenOrderTickets()).rejects.toMatchObject({ statusCode: 403 });
    await expect(startCooking("507f1f77bcf86cd799439012", actor())).rejects.toMatchObject({ statusCode: 403 });
    await expect(markKotReady("507f1f77bcf86cd799439012", actor())).rejects.toMatchObject({ statusCode: 403 });
    await expect(cancelKot("507f1f77bcf86cd799439012", actor())).rejects.toMatchObject({ statusCode: 403 });
  });

  it("accepts permission-bearing actors before resource validation", async () => {
    await expect(getKitchenOrderTickets({ actor: actor(["kitchen:kots:read"]) })).resolves.toBeInstanceOf(Array);
    await expect(startHousekeepingTask("507f1f77bcf86cd799439012", actor(["housekeeping:start"]))).rejects.toMatchObject({ statusCode: 404 });
    await expect(startCooking("507f1f77bcf86cd799439012", actor(["kitchen:kots:transition"]))).rejects.toMatchObject({ statusCode: 404 });
  });
});
