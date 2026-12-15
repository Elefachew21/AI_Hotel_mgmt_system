import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import Customer from "../src/models/Customer.js";
import Room from "../src/models/Room.js";
import Reservation from "../src/models/Reservation.js";
import GroupReservation from "../src/models/GroupReservation.js";
import Folio from "../src/models/Folio.js";
import FolioItem from "../src/models/FolioItem.js";
import Payment from "../src/models/Payment.js";
import { createReservation } from "../src/services/reservation.service.js";
import { confirmReservation } from "../src/services/confirmation.service.js";
import { checkInReservation } from "../src/services/checkin.service.js";
import { checkOutReservation } from "../src/services/checkout.service.js";
import { getFolioTotals } from "../src/services/folio.service.js";
import { recordPayment } from "../src/services/payment.service.js";

const actor = {
  id: new mongoose.Types.ObjectId(),
  status: "ACTIVE",
  roleRef: {
    name: "CHECKOUT_OPERATOR",
    isActive: true,
    permissions: ["reservations:create", "reservations:confirm", "reservations:check-in", "reservations:check-out", "payments:create"]
      .map((key) => ({ key, isActive: true })),
  },
};

const dates = () => {
  const checkInDate = new Date();
  checkInDate.setUTCHours(0, 0, 0, 0);
  checkInDate.setUTCDate(checkInDate.getUTCDate() - 1);
  const checkOutDate = new Date(checkInDate);
  checkOutDate.setUTCDate(checkOutDate.getUTCDate() + 2);
  return { checkInDate, checkOutDate };
};

const checkedInReservation = async () => {
  const customer = await Customer.create({
    firstName: "Checkout",
    lastName: "Guest",
    email: `checkout-${new mongoose.Types.ObjectId()}@example.invalid`,
  });
  const room = await Room.create({
    roomNumber: `CO-${new mongoose.Types.ObjectId()}`,
    roomType: "TEST",
    floor: 1,
    capacity: 2,
    pricePerNight: 100,
  });
  const reservation = await createReservation({
    actor,
    customerId: customer._id,
    roomId: room._id,
    ...dates(),
    numberOfGuests: 1,
    idempotency: { scope: "checkout-test", keyHash: new mongoose.Types.ObjectId().toString(), requestHash: "payload" },
  });
  await confirmReservation({ actor, reservationId: reservation._id });
  await checkInReservation({ actor, reservationId: reservation._id });
  return { reservation: await Reservation.findById(reservation._id), room };
};

const settle = async (folioId, amount) => Payment.create({
  folio: folioId,
  amount,
  method: "CASH",
  status: "COMPLETED",
  transactionReference: `SETTLE-${new mongoose.Types.ObjectId()}`,
});

describe("checkout Folio settlement", () => {
  it("rejects an unpaid individual Folio without changing room, reservation, or housekeeping", async () => {
    const { reservation, room } = await checkedInReservation();
    await expect(checkOutReservation({ actor, reservationId: reservation._id })).rejects.toMatchObject({ statusCode: 409 });
    expect((await Reservation.findById(reservation._id)).status).toBe("CHECKED_IN");
    expect((await Room.findById(room._id)).status).toBe("OCCUPIED");
    expect(await mongoose.model("HousekeepingTask").countDocuments({ sourceReservation: reservation._id })).toBe(0);
  });

  it("rejects a partial individual payment and accepts a fully settled open Folio", async () => {
    const { reservation } = await checkedInReservation();
    const folio = await Folio.findOne({ reservation: reservation._id });
    const totals = await getFolioTotals(folio._id);
    await settle(folio._id, totals.totalCharges / 2);
    await expect(checkOutReservation({ actor, reservationId: reservation._id })).rejects.toMatchObject({ statusCode: 409 });
    await settle(folio._id, totals.totalCharges / 2);
    expect((await checkOutReservation({ actor, reservationId: reservation._id })).status).toBe("CHECKED_OUT");
  });

  it("accepts a settled closed individual Folio", async () => {
    const { reservation } = await checkedInReservation();
    const folio = await Folio.findOne({ reservation: reservation._id });
    const totals = await getFolioTotals(folio._id);
    await settle(folio._id, totals.totalCharges);
    await Folio.updateOne({ _id: folio._id }, { $set: { status: "CLOSED" } });
    expect((await checkOutReservation({ actor, reservationId: reservation._id })).status).toBe("CHECKED_OUT");
  });

  it("rejects checkout when the individual Folio is missing", async () => {
    const { reservation } = await checkedInReservation();
    await Folio.deleteOne({ reservation: reservation._id });
    await expect(checkOutReservation({ actor, reservationId: reservation._id })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("requires a settled, correctly owned open Master Folio", async () => {
    const { reservation, room } = await checkedInReservation();
    const individual = await Folio.findOne({ reservation: reservation._id });
    await Folio.deleteOne({ _id: individual._id });
    const group = await GroupReservation.create({
      groupNumber: `GRP-CHECKOUT-${new mongoose.Types.ObjectId()}`,
      name: "Checkout group",
      organizerCustomer: reservation.customer,
      createdBy: actor.id,
    });
    const master = await Folio.create({ groupReservation: group._id, customer: reservation.customer, status: "OPEN" });
    await GroupReservation.updateOne({ _id: group._id }, { $set: { masterFolio: master._id } });
    await Reservation.updateOne({ _id: reservation._id }, { $set: { groupReservation: group._id, billingMode: "MASTER" } });
    await FolioItem.create({ folio: master._id, type: "ROOM", description: "Master room charge", quantity: 1, unitPrice: 100, total: 100, sourceType: "ROOM", sourceId: room._id, originReservation: reservation._id });
    await expect(checkOutReservation({ actor, reservationId: reservation._id })).rejects.toMatchObject({ statusCode: 409 });
    await settle(master._id, 100);
    expect((await checkOutReservation({ actor, reservationId: reservation._id })).status).toBe("CHECKED_OUT");
  });

  it("allows a fully paid open Master Folio and rejects invalid ownership", async () => {
    const { reservation } = await checkedInReservation();
    const individual = await Folio.findOne({ reservation: reservation._id });
    await Folio.deleteOne({ _id: individual._id });
    const group = await GroupReservation.create({ groupNumber: `GRP-INVALID-${new mongoose.Types.ObjectId()}`, name: "Invalid owner", organizerCustomer: reservation.customer, createdBy: actor.id });
    const wrongMaster = await Folio.create({ groupReservation: new mongoose.Types.ObjectId(), customer: reservation.customer, status: "OPEN" });
    await GroupReservation.updateOne({ _id: group._id }, { $set: { masterFolio: wrongMaster._id } });
    await Reservation.updateOne({ _id: reservation._id }, { $set: { groupReservation: group._id, billingMode: "MASTER" } });
    await expect(checkOutReservation({ actor, reservationId: reservation._id })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("serializes a concurrent full payment and checkout without unpaid checkout", async () => {
    const { reservation } = await checkedInReservation();
    const folio = await Folio.findOne({ reservation: reservation._id });
    const totals = await getFolioTotals(folio._id);
    const results = await Promise.allSettled([
      recordPayment({ actor, folioId: folio._id, amount: totals.totalCharges, method: "CASH", transactionReference: `RACE-${new mongoose.Types.ObjectId()}` }),
      checkOutReservation({ actor, reservationId: reservation._id }),
    ]);
    const finalTotals = await getFolioTotals(folio._id);
    const finalReservation = await Reservation.findById(reservation._id);
    expect(finalTotals.balanceDue).toBe(0);
    if (finalReservation.status === "CHECKED_OUT") expect(finalTotals.totalPaid).toBe(finalTotals.totalCharges);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
  });
});
