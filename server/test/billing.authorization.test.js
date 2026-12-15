import { describe, expect, it } from "vitest";
import { recordPayment } from "../src/services/payment.service.js";
import { getFolioByReservation, closeFolio } from "../src/services/folio.service.js";
import { chargeRestaurantOrderToFolio } from "../src/services/restaurantBilling.service.js";

const missingPermissionActor = {
  id: "507f1f77bcf86cd799439011",
  status: "ACTIVE",
  roleRef: { name: "BILLING_TEST", isActive: true, permissions: [] },
};

describe("billing service authorization", () => {
  it("rejects direct calls without the required permissions", async () => {
    await expect(recordPayment({ actor: missingPermissionActor, folioId: "507f1f77bcf86cd799439012", amount: 1, method: "CASH" }))
      .rejects.toMatchObject({ statusCode: 403 });
    await expect(getFolioByReservation({ actor: missingPermissionActor, reservationId: "507f1f77bcf86cd799439012" }))
      .rejects.toMatchObject({ statusCode: 403 });
    await expect(closeFolio({ actor: missingPermissionActor, folioId: "507f1f77bcf86cd799439012" }))
      .rejects.toMatchObject({ statusCode: 403 });
    await expect(chargeRestaurantOrderToFolio({ actor: missingPermissionActor, orderId: "507f1f77bcf86cd799439012", reservationId: "507f1f77bcf86cd799439013" }))
      .rejects.toMatchObject({ statusCode: 403 });
  });
});
