import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import { createReservation } from "../src/services/reservation.service.js";
import { confirmReservation } from "../src/services/confirmation.service.js";
import { checkInReservation } from "../src/services/checkin.service.js";
import { checkOutReservation } from "../src/services/checkout.service.js";

const id = new mongoose.Types.ObjectId().toString();
const reservationId = new mongoose.Types.ObjectId();
const baseReservation = {
  customerId: new mongoose.Types.ObjectId(),
  roomId: new mongoose.Types.ObjectId(),
  checkInDate: new Date("2040-01-01T00:00:00.000Z"),
  checkOutDate: new Date("2040-01-02T00:00:00.000Z"),
  numberOfGuests: 1,
};

const actor = (permission, overrides = {}) => ({
  id,
  status: "ACTIVE",
  roleRef: {
    name: "CUSTOM_RESERVATION_ROLE",
    isActive: true,
    permissions: permission ? [{ key: permission, isActive: true }] : [],
  },
  ...overrides,
});

describe("reservation service authorization boundaries", () => {
  it.each([
    ["create", () => createReservation({ ...baseReservation })],
    ["confirm", () => confirmReservation({ reservationId })],
    ["check-in", () => checkInReservation({ reservationId })],
    ["check-out", () => checkOutReservation({ reservationId })],
  ])("rejects %s without an actor", async (_operation, call) => {
    await expect(call()).rejects.toMatchObject({ statusCode: 403 });
  });

  it.each([
    ["create", "reservations:create", (serviceActor) => createReservation({ ...baseReservation, actor: serviceActor })],
    ["confirm", "reservations:confirm", (serviceActor) => confirmReservation({ actor: serviceActor, reservationId })],
    ["check-in", "reservations:check-in", (serviceActor) => checkInReservation({ actor: serviceActor, reservationId })],
    ["check-out", "reservations:check-out", (serviceActor) => checkOutReservation({ actor: serviceActor, reservationId })],
  ])("rejects %s for an inactive actor or missing permission", async (_operation, permission, call) => {
    await expect(call(actor(null))).rejects.toMatchObject({ statusCode: 403 });
    await expect(call(actor(permission, { status: "INACTIVE" }))).rejects.toMatchObject({ statusCode: 403 });
  });

  it("accepts a custom active actor at the permission boundary before business validation", async () => {
    await expect(
      confirmReservation({ actor: actor("reservations:confirm"), reservationId }),
    ).rejects.not.toMatchObject({ statusCode: 403 });
  });
});
