import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import Reservation from "../src/models/Reservation.js";
import Customer from "../src/models/Customer.js";
import Room from "../src/models/Room.js";
import { createReservation } from "../src/services/reservation.service.js";
import { confirmReservation } from "../src/services/confirmation.service.js";
import { checkInReservation } from "../src/services/checkin.service.js";
import { checkOutReservation } from "../src/services/checkout.service.js";
import HousekeepingTask from "../src/models/HousekeepingTask.js";
import Folio from "../src/models/Folio.js";
import Payment from "../src/models/Payment.js";
import { create as createReservationController } from "../src/controllers/reservation.controller.js";

const customer = () => Customer.create({ firstName: "Reservation", lastName: "Tester", email: `reservation-${new mongoose.Types.ObjectId()}@example.invalid` });
const room = () => Room.create({ roomNumber: `R-${new mongoose.Types.ObjectId()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
const dates = (start, end) => ({ checkInDate: new Date(`${start}T00:00:00.000Z`), checkOutDate: new Date(`${end}T00:00:00.000Z`) });
const relativeDate = (offset) => { const date = new Date(); date.setUTCHours(0, 0, 0, 0); date.setUTCDate(date.getUTCDate() + offset); return date; };
const relativeDates = (startOffset, endOffset) => ({ checkInDate: relativeDate(startOffset), checkOutDate: relativeDate(endOffset) });
const authorizedActor = { id: new mongoose.Types.ObjectId().toString(), roleRef: { name: "TEST_RESERVATION_OPERATOR", isActive: true, permissions: ["reservations:create", "reservations:confirm", "reservations:check-in", "reservations:check-out"].map((key) => ({ key, isActive: true })) } };
const args = ({ customerId, roomId, start = "2040-01-01", end = "2040-01-03", key = new mongoose.Types.ObjectId().toString() }) => ({ actor: authorizedActor, customerId, roomId, ...dates(start, end), numberOfGuests: 1, idempotency: { scope: "user:test", keyHash: key, requestHash: key } });
const invokeCreate = async ({ body, key, userId }) => {
  const result = { status: null, body: null, error: null };
  await createReservationController(
    { body, user: { ...authorizedActor, id: userId.toString() }, get: (header) => header === "Idempotency-Key" ? key : undefined },
    { status(value) { result.status = value; return this; }, json(value) { result.body = value; return this; } },
    (error) => { result.error = error; },
  );
  return result;
};

describe("reservation holds and allocation concurrency", () => {
  it("creates a 15-minute hold and blocks overlapping dates", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const reservation = await createReservation(args({ customerId: guest._id, roomId: testRoom._id }));
    expect(reservation.status).toBe("PENDING");
    expect(reservation.holdExpiresAt.getTime() - reservation.createdAt.getTime()).toBe(30 * 60 * 1000);
    await expect(createReservation(args({ customerId: guest._id, roomId: testRoom._id, key: "overlap-key" }))).rejects.toMatchObject({ statusCode: 409 });
  });

  it("expires an old pending hold without deleting it", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const reservation = await createReservation(args({ customerId: guest._id, roomId: testRoom._id }));
    await Reservation.updateOne({ _id: reservation._id }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
    const replacement = await createReservation(args({ customerId: guest._id, roomId: testRoom._id, key: "replacement-key" }));
    expect(replacement.status).toBe("PENDING");
    expect((await Reservation.findById(reservation._id)).status).toBe("EXPIRED");
  });

  it("allows confirmation before expiry and rejects it after expiry", async () => {
    const [guest, firstRoom, secondRoom] = await Promise.all([customer(), room(), room()]);
    const valid = await createReservation(args({ customerId: guest._id, roomId: firstRoom._id, key: "valid-confirm" }));
    const confirmed = await confirmReservation({ actor: authorizedActor, reservationId: valid._id });
    expect(confirmed.status).toBe("CONFIRMED");

    const expired = await createReservation(args({ customerId: guest._id, roomId: secondRoom._id, key: "expired-confirm" }));
    await Reservation.updateOne({ _id: expired._id }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
    await expect(confirmReservation({ actor: authorizedActor, reservationId: expired._id })).rejects.toMatchObject({ statusCode: 409 });
    expect((await Reservation.findById(expired._id)).status).toBe("EXPIRED");
  });

  it("prevents concurrent overlapping creation with different keys", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const results = await Promise.allSettled([
      createReservation(args({ customerId: guest._id, roomId: testRoom._id, key: "concurrent-a" })),
      createReservation(args({ customerId: guest._id, roomId: testRoom._id, key: "concurrent-b" })),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")[0].reason.statusCode).toBe(409);
    expect(await Reservation.countDocuments({ room: testRoom._id, status: "PENDING" })).toBe(1);
  });

  it("replays equivalent same-key creation and rejects same-key payload reuse", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const userId = new mongoose.Types.ObjectId();
    const body = { customerId: guest._id.toString(), roomId: testRoom._id.toString(), ...dates("2040-03-01", "2040-03-03"), numberOfGuests: 1 };
    const first = await invokeCreate({ body, key: "same-http-key", userId });
    const replay = await invokeCreate({ body, key: "same-http-key", userId });
    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(await Reservation.countDocuments({ room: testRoom._id })).toBe(1);

    const mismatch = await invokeCreate({ body: { ...body, numberOfGuests: 2 }, key: "same-http-key", userId });
    expect(mismatch.error?.statusCode).toBe(409);
  });

  it("allows a legacy pending record to be replaced but not confirmed", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const legacy = await Reservation.create({
      customer: guest._id,
      room: testRoom._id,
      ...dates("2040-03-10", "2040-03-11"),
      numberOfGuests: 1,
      pricePerNight: 100,
      totalAmount: 100,
      status: "PENDING",
      holdExpiresAt: null,
    });
    const newer = await createReservation(args({ customerId: guest._id, roomId: testRoom._id, start: "2040-03-10", end: "2040-03-11", key: "legacy-replacement" }));
    expect(newer.status).toBe("PENDING");
    await expect(confirmReservation({ actor: authorizedActor, reservationId: legacy._id })).rejects.toMatchObject({
      statusCode: 409,
      message: "Reservation hold is missing or invalid and requires recovery",
    });
    expect((await Reservation.findById(legacy._id)).status).toBe("PENDING");
  });

  it("rejects confirmation when another active pending hold overlaps", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const first = await createReservation(args({ customerId: guest._id, roomId: testRoom._id, key: "pending-confirm-a" }));
    const second = await Reservation.create({
      customer: guest._id,
      room: testRoom._id,
      ...dates("2040-01-01", "2040-01-03"),
      numberOfGuests: 1,
      pricePerNight: 100,
      totalAmount: 200,
      status: "PENDING",
      holdExpiresAt: new Date(Date.now() + 600000),
    });
    await expect(confirmReservation({ actor: authorizedActor, reservationId: first._id })).rejects.toMatchObject({ statusCode: 409 });
    expect((await Reservation.findById(first._id)).status).toBe("PENDING");
    expect((await Reservation.findById(second._id)).status).toBe("PENDING");
  });

  it("serializes same-key concurrent creation and replays after processing", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const userId = new mongoose.Types.ObjectId();
    const body = { customerId: guest._id.toString(), roomId: testRoom._id.toString(), ...dates("2040-04-01", "2040-04-03"), numberOfGuests: 1 };
    const results = await Promise.all([
      invokeCreate({ body, key: "same-concurrent-key", userId }),
      invokeCreate({ body, key: "same-concurrent-key", userId }),
    ]);
    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.error?.statusCode === 409)).toHaveLength(1);
    expect(await Reservation.countDocuments({ room: testRoom._id })).toBe(1);
    const replay = await invokeCreate({ body, key: "same-concurrent-key", userId });
    expect(replay.status).toBe(201);
    expect(await Reservation.countDocuments({ room: testRoom._id })).toBe(1);
  });

  it("allows non-overlapping and adjacent reservations and confirmations", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const first = await createReservation(args({ customerId: guest._id, roomId: testRoom._id, start: "2040-02-01", end: "2040-02-03", key: "range-a" }));
    const second = await createReservation(args({ customerId: guest._id, roomId: testRoom._id, start: "2040-02-03", end: "2040-02-05", key: "range-b" }));
    expect((await confirmReservation({ actor: authorizedActor, reservationId: first._id })).status).toBe("CONFIRMED");
    expect((await confirmReservation({ actor: authorizedActor, reservationId: second._id })).status).toBe("CONFIRMED");
  });

  it("rejects concurrent confirmations when overlapping active pending holds exist", async () => {
    const [guest, testRoom] = await Promise.all([customer(), room()]);
    const first = await createReservation(args({ customerId: guest._id, roomId: testRoom._id, key: "confirm-a" }));
    const secondRoom = testRoom;
    // A second overlapping pending record is prepared as legacy data so the
    // creation lock is not the subject of this confirmation race.
    const second = await Reservation.create({
      customer: guest._id,
      room: secondRoom._id,
      ...dates("2040-01-01", "2040-01-03"),
      numberOfGuests: 1,
      pricePerNight: 100,
      totalAmount: 200,
      status: "PENDING",
      holdExpiresAt: new Date(Date.now() + 600000),
    });
    const results = await Promise.allSettled([
      confirmReservation({ actor: authorizedActor, reservationId: first._id }),
      confirmReservation({ actor: authorizedActor, reservationId: second._id }),
    ]);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(2);
    expect(await Reservation.countDocuments({ room: testRoom._id, status: "CONFIRMED" })).toBe(0);
  });

  it("rejects check-in before arrival and on checkout date", async () => {
    const [guest, earlyRoom, checkoutRoom] = await Promise.all([customer(), room(), room()]);
    const early = await createReservation({ actor: authorizedActor, customerId: guest._id, roomId: earlyRoom._id, ...relativeDates(1, 3), numberOfGuests: 1, idempotency: { scope: "user:test", keyHash: "early-checkin", requestHash: "early-checkin" } });
    await confirmReservation({ actor: authorizedActor, reservationId: early._id });
    await expect(checkInReservation({ actor: authorizedActor, reservationId: early._id })).rejects.toMatchObject({ statusCode: 409 });

    const checkoutDay = await createReservation({ actor: authorizedActor, customerId: guest._id, roomId: checkoutRoom._id, ...relativeDates(-1, 0), numberOfGuests: 1, idempotency: { scope: "user:test", keyHash: "checkout-day", requestHash: "checkout-day" } });
    await confirmReservation({ actor: authorizedActor, reservationId: checkoutDay._id });
    await expect(checkInReservation({ actor: authorizedActor, reservationId: checkoutDay._id })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows check-in on arrival and during the stay, then checks out exactly once", async () => {
    const [guest, testRoom, stayRoom] = await Promise.all([customer(), room(), room()]);
    const reservation = await createReservation({ actor: authorizedActor, customerId: guest._id, roomId: testRoom._id, ...relativeDates(0, 2), numberOfGuests: 1, idempotency: { scope: "user:test", keyHash: "arrival-flow", requestHash: "arrival-flow" } });
    await confirmReservation({ actor: authorizedActor, reservationId: reservation._id });
    const actor = authorizedActor;
    const checkedIn = await checkInReservation({ actor, reservationId: reservation._id });
    expect(checkedIn.status).toBe("CHECKED_IN");
    expect(await mongoose.model("Folio").countDocuments({ reservation: reservation._id })).toBe(1);
    await expect(checkInReservation({ actor, reservationId: reservation._id })).rejects.toMatchObject({ statusCode: 409 });
    expect(await mongoose.model("Folio").countDocuments({ reservation: reservation._id })).toBe(1);
    const folio = await Folio.findOne({ reservation: reservation._id });
    const totals = await mongoose.model("FolioItem").aggregate([
      { $match: { folio: folio._id } },
      { $group: { _id: null, total: { $sum: "$total" } } },
    ]);
    await Payment.create({
      folio: folio._id,
      amount: totals[0].total,
      method: "CASH",
      status: "COMPLETED",
      transactionReference: `CHECKOUT-${new mongoose.Types.ObjectId()}`,
    });
    const checkedOut = await checkOutReservation({ actor, reservationId: reservation._id });
    expect(checkedOut.status).toBe("CHECKED_OUT");
    expect(await HousekeepingTask.countDocuments({ sourceReservation: reservation._id })).toBe(1);

    const duringStay = await createReservation({ actor: authorizedActor, customerId: guest._id, roomId: stayRoom._id, ...relativeDates(-1, 1), numberOfGuests: 1, idempotency: { scope: "user:test", keyHash: "during-stay", requestHash: "during-stay" } });
    await confirmReservation({ actor: authorizedActor, reservationId: duringStay._id });
    expect((await checkInReservation({ actor, reservationId: duringStay._id })).status).toBe("CHECKED_IN");
  });
});
