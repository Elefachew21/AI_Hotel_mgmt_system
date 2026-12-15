import request from "supertest";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import Customer from "../src/models/Customer.js";
import Room from "../src/models/Room.js";
import Reservation from "../src/models/Reservation.js";
import Folio from "../src/models/Folio.js";
import FolioItem from "../src/models/FolioItem.js";
import Payment from "../src/models/Payment.js";
import HousekeepingTask from "../src/models/HousekeepingTask.js";
import { generateAccessToken } from "../src/services/token.service.js";

const id = () => new mongoose.Types.ObjectId().toString();
const todayUtc = () => { const date = new Date(); date.setUTCHours(0, 0, 0, 0); return date; };
const dateOffset = (offset) => { const date = todayUtc(); date.setUTCDate(date.getUTCDate() + offset); return date; };

const createHttpUser = async (roleName) => {
  const permissionKeys = {
    RECEPTIONIST: ["reservations:create", "reservations:read", "reservations:update", "reservations:confirm", "reservations:check-in", "reservations:check-out"],
    HOUSEKEEPER: [],
  }[roleName] || [];
  const permissionIds = await Promise.all(permissionKeys.map(async (key) => {
    const permission = await Permission.findOneAndUpdate(
      { key },
      { $set: { key, name: key, module: "Test", description: key, isActive: true } },
      { upsert: true, new: true },
    );
    return permission._id;
  }));
  const role = await Role.findOneAndUpdate(
    { name: roleName },
    { $set: { permissions: permissionIds, isActive: true }, $setOnInsert: { name: roleName, displayName: roleName } },
    { new: true, upsert: true },
  );
  const user = await User.create({
    firstName: "HTTP",
    lastName: "Reservation",
    email: `${roleName.toLowerCase()}-${id()}@example.invalid`,
    passwordHash: "test-password-hash",
    role: roleName,
    roleRef: role._id,
    status: "ACTIVE",
    emailVerified: true,
  });
  const sessionId = `http-reservation-${user._id}`;
  await RefreshToken.create({
    user: user._id,
    familyId: sessionId,
    tokenHash: `http-refresh-${user._id}`,
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: null,
  });
  return { user, token: generateAccessToken(user, sessionId) };
};

const createReservationFixtures = async () => {
  const customer = await Customer.create({ firstName: "HTTP", lastName: "Guest", email: `guest-${id()}@example.invalid` });
  const room = await Room.create({ roomNumber: `HTTP-${id()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
  return { customer, room };
};

const reservationBody = ({ customer, room, start = dateOffset(0), end = dateOffset(1), guests = 1 }) => ({
  customerId: customer._id.toString(),
  roomId: room._id.toString(),
  checkInDate: start.toISOString(),
  checkOutDate: end.toISOString(),
  numberOfGuests: guests,
});

const authenticated = (token, key, body) => request(app)
  .post("/api/reservations")
  .set("Authorization", `Bearer ${token}`)
  .set("Idempotency-Key", key)
  .send(body);

describe("Express HTTP testing foundation", () => {
  it("serves the API health route through Express", async () => {
    const response = await request(app).get("/api");
    expect(response.status).toBe(200);
  });

  it("runs public route validation before idempotency execution", async () => {
    const response = await request(app)
      .post("/api/public/restaurant/order-sessions")
      .send({ tableToken: "test-table-token" });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it("creates a reservation through the authenticated HTTP route", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const response = await authenticated(token, `http-create-${id()}`, reservationBody(fixtures));

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.reservation.status).toBe("PENDING");
    expect(await Reservation.countDocuments({ room: fixtures.room._id })).toBe(1);
  });

  it("rejects invalid payloads and unauthenticated requests before business execution", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const invalid = await authenticated(token, `http-invalid-${id()}`, { roomId: "invalid" });
    const missingAuth = await request(app)
      .post("/api/reservations")
      .set("Idempotency-Key", `http-no-auth-${id()}`)
      .send(reservationBody(fixtures));
    const invalidAuth = await request(app)
      .post("/api/reservations")
      .set("Authorization", "Bearer invalid-token")
      .set("Idempotency-Key", `http-invalid-auth-${id()}`)
      .send(reservationBody(fixtures));

    expect(invalid.status).toBe(400);
    expect(missingAuth.status).toBe(401);
    expect(invalidAuth.status).toBe(401);
    expect(await Reservation.countDocuments({ room: fixtures.room._id })).toBe(0);
  });

  it("does not consume a key before validation and permits a corrected retry", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const key = `http-validation-retry-${id()}`;
    const invalid = await authenticated(token, key, { roomId: "invalid" });
    const corrected = await authenticated(token, key, reservationBody(fixtures));

    expect(invalid.status).toBe(400);
    expect(corrected.status).toBe(201);
    expect(await Reservation.countDocuments({ room: fixtures.room._id })).toBe(1);
  });

  it("allows a same-payload retry after a confirmed pre-side-effect business failure", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const key = `http-business-retry-${id()}`;
    const body = reservationBody(fixtures);
    await Room.updateOne({ _id: fixtures.room._id }, { $set: { status: "OUT_OF_SERVICE" } });

    const rejected = await authenticated(token, key, body);
    await Room.updateOne({ _id: fixtures.room._id }, { $set: { status: "AVAILABLE" } });
    const corrected = await authenticated(token, key, body);

    expect(rejected.status).toBe(409);
    expect(corrected.status).toBe(201);
    expect(await Reservation.countDocuments({ room: fixtures.room._id })).toBe(1);
  });

  it("updates an editable reservation and replays the update safely", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const created = await authenticated(token, `http-update-create-${id()}`, reservationBody(fixtures));
    const reservationId = created.body.data.reservation._id;
    const updateKey = `http-update-${id()}`;
    const updateBody = { numberOfGuests: 2, specialRequests: "Late arrival" };

    const first = await request(app).patch(`/api/reservations/${reservationId}`).set("Authorization", `Bearer ${token}`).set("Idempotency-Key", updateKey).send(updateBody);
    const replay = await request(app).patch(`/api/reservations/${reservationId}`).set("Authorization", `Bearer ${token}`).set("Idempotency-Key", updateKey).send(updateBody);

    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(first.body.data.reservation.numberOfGuests).toBe(2);
    expect((await Reservation.findById(reservationId)).specialRequests).toBe("Late arrival");
  });

  it("rejects unsupported update fields and protects the update permission", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const created = await authenticated(token, `http-update-validation-create-${id()}`, reservationBody(fixtures));
    const reservationId = created.body.data.reservation._id;
    const unsupported = await request(app).patch(`/api/reservations/${reservationId}`).set("Authorization", `Bearer ${token}`).set("Idempotency-Key", `http-update-unsupported-${id()}`).send({ status: "CANCELLED" });

    const restricted = await createHttpUser("HOUSEKEEPER");
    const forbidden = await request(app).patch(`/api/reservations/${reservationId}`).set("Authorization", `Bearer ${restricted.token}`).set("Idempotency-Key", `http-update-forbidden-${id()}`).send({ numberOfGuests: 1 });

    expect(unsupported.status).toBe(400);
    expect(forbidden.status).toBe(403);
    expect((await Reservation.findById(reservationId)).status).toBe("PENDING");
  });

  it("rejects a user without the reservation role", async () => {
    const { token } = await createHttpUser("HOUSEKEEPER");
    const fixtures = await createReservationFixtures();
    const response = await authenticated(token, `http-forbidden-${id()}`, reservationBody(fixtures));

    expect(response.status).toBe(403);
    expect(await Reservation.countDocuments({ room: fixtures.room._id })).toBe(0);
  });

  it("runs confirmation, check-in, and checkout through HTTP exactly once", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const created = await authenticated(token, `http-lifecycle-create-${id()}`, reservationBody(fixtures));
    const reservationId = created.body.data.reservation._id;

    const confirmed = await request(app)
      .post(`/api/reservations/${reservationId}/confirm`)
      .set("Authorization", `Bearer ${token}`)
      .set("Idempotency-Key", `http-confirm-${id()}`)
      .send();
    const checkedIn = await request(app)
      .post(`/api/reservations/${reservationId}/check-in`)
      .set("Authorization", `Bearer ${token}`)
      .set("Idempotency-Key", `http-checkin-${id()}`)
      .send();
    const lifecycleFolio = await Folio.findOne({ reservation: reservationId });
    const lifecycleItems = await FolioItem.find({ folio: lifecycleFolio._id });
    await Payment.create({ folio: lifecycleFolio._id, amount: lifecycleItems.reduce((sum, item) => sum + item.total, 0), method: "CASH", status: "COMPLETED", transactionReference: `http-checkout-payment-${id()}` });
    const checkedOut = await request(app)
      .post(`/api/reservations/${reservationId}/check-out`)
      .set("Authorization", `Bearer ${token}`)
      .set("Idempotency-Key", `http-checkout-${id()}`)
      .send();

    expect(confirmed.status).toBe(200);
    expect(checkedIn.status).toBe(200);
    expect(checkedOut.status).toBe(200);
    expect((await Reservation.findById(reservationId)).status).toBe("CHECKED_OUT");
    expect(await Folio.countDocuments({ reservation: reservationId })).toBe(1);
    expect(await FolioItem.countDocuments({ folio: await Folio.findOne({ reservation: reservationId }).then((folio) => folio._id) })).toBe(1);
    expect(await HousekeepingTask.countDocuments({ sourceReservation: reservationId })).toBe(1);
  });

  it("replays HTTP idempotent lifecycle requests without duplicate effects", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const createKey = `http-replay-create-${id()}`;
    const body = reservationBody(fixtures);
    const first = await authenticated(token, createKey, body);
    const replay = await authenticated(token, createKey, body);
    const reservationId = first.body.data.reservation._id;

    const confirmKey = `http-replay-confirm-${id()}`;
    const confirm = () => request(app)
      .post(`/api/reservations/${reservationId}/confirm`)
      .set("Authorization", `Bearer ${token}`)
      .set("Idempotency-Key", confirmKey)
      .send();
    const checkInKey = `http-replay-checkin-${id()}`;
    const checkIn = () => request(app)
      .post(`/api/reservations/${reservationId}/check-in`)
      .set("Authorization", `Bearer ${token}`)
      .set("Idempotency-Key", checkInKey)
      .send();
    const checkOutKey = `http-replay-checkout-${id()}`;
    const checkOut = () => request(app)
      .post(`/api/reservations/${reservationId}/check-out`)
      .set("Authorization", `Bearer ${token}`)
      .set("Idempotency-Key", checkOutKey)
      .send();

    const firstConfirm = await confirm();
    const secondConfirm = await confirm();
    const firstCheckIn = await checkIn();
    const secondCheckIn = await checkIn();
    const replayFolio = await Folio.findOne({ reservation: reservationId });
    const replayItems = await FolioItem.find({ folio: replayFolio._id });
    await Payment.create({ folio: replayFolio._id, amount: replayItems.reduce((sum, item) => sum + item.total, 0), method: "CASH", status: "COMPLETED", transactionReference: `http-replay-payment-${id()}` });
    const firstCheckOut = await checkOut();
    const secondCheckOut = await checkOut();

    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(firstConfirm.status).toBe(200);
    expect(secondConfirm.status).toBe(200);
    expect(firstCheckIn.status).toBe(200);
    expect(secondCheckIn.status).toBe(200);
    expect(firstCheckOut.status).toBe(200);
    expect(secondCheckOut.status).toBe(200);
    expect(await Reservation.countDocuments({ room: fixtures.room._id })).toBe(1);
    expect(await Folio.countDocuments({ reservation: reservationId })).toBe(1);
    const folio = await Folio.findOne({ reservation: reservationId });
    expect(await FolioItem.countDocuments({ folio: folio._id })).toBe(1);
    expect(await HousekeepingTask.countDocuments({ sourceReservation: reservationId })).toBe(1);
  });

  it("rejects reuse of a reservation idempotency key with a different payload", async () => {
    const { token } = await createHttpUser("RECEPTIONIST");
    const fixtures = await createReservationFixtures();
    const key = `http-mismatch-${id()}`;
    const first = await authenticated(token, key, reservationBody(fixtures));
    const mismatch = await authenticated(token, key, reservationBody({ ...fixtures, guests: 2 }));

    expect(first.status).toBe(201);
    expect(mismatch.status).toBe(409);
    expect(await Reservation.countDocuments({ room: fixtures.room._id })).toBe(1);
  });
});
