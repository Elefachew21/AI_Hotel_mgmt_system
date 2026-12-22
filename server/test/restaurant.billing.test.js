import request from "supertest";
import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/app.js";
import Customer from "../src/models/Customer.js";
import Room from "../src/models/Room.js";
import RestaurantTable from "../src/models/RestaurantTable.js";
import OrderSession from "../src/models/OrderSession.js";
import FoodOrder from "../src/models/FoodOrder.js";
import KitchenOrderTicket from "../src/models/KitchenOrderTicket.js";
import Reservation from "../src/models/Reservation.js";
import Folio from "../src/models/Folio.js";
import FolioItem from "../src/models/FolioItem.js";
import GroupReservation from "../src/models/GroupReservation.js";
import AuditLog from "../src/models/AuditLog.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import RestaurantBill from "../src/models/RestaurantBill.js";
import Payment from "../src/models/Payment.js";
import { generateAccessToken } from "../src/services/token.service.js";
import { chargeRestaurantOrderToFolio } from "../src/services/restaurantBilling.service.js";
import { submitAlternativePayment } from "../src/services/payment.service.js";
import { createMasterFolio, updateReservationBillingMode } from "../src/services/groupReservation.service.js";
import { chargeOrderToFolio } from "../src/controllers/restaurantManagement.controller.js";

const actorId = new mongoose.Types.ObjectId();
const actor = {
  id: actorId.toString(),
  status: "ACTIVE",
  roleRef: {
    name: "MANAGER",
    isActive: true,
    permissions: [{ key: "payments:create", isActive: true }],
  },
};

const invoke = async ({ orderId, reservationId, key, userId = actorId } = {}) => {
  const result = { status: null, body: null, error: null };
  const req = {
    id: `restaurant-billing-${new mongoose.Types.ObjectId()}`,
    body: { reservationId: reservationId.toString() },
    params: { orderId: orderId.toString() },
    user: actor,
    get: (header) => header === "Idempotency-Key" ? key : undefined,
  };
  const res = {
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; },
  };
  await chargeOrderToFolio(req, res, (error) => { result.error = error; });
  return result;
};

const createFixture = async ({
  orderStatus = "PENDING",
  kotStatus = "READY",
  reservationStatus = "CHECKED_IN",
  folioStatus = "OPEN",
  linkedFolio = null,
} = {}) => {
  const customer = await Customer.create({ firstName: "Restaurant", lastName: "Guest", email: `${new mongoose.Types.ObjectId()}@example.invalid` });
  const room = await Room.create({ roomNumber: `RB-${new mongoose.Types.ObjectId()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
  const reservation = await Reservation.create({ customer: customer._id, room: room._id, checkInDate: new Date("2035-01-01"), checkOutDate: new Date("2035-01-03"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 200, status: reservationStatus });
  const folio = await Folio.create({ reservation: reservation._id, customer: customer._id, status: folioStatus });
  const table = await RestaurantTable.create({ tableNumber: `T-${new mongoose.Types.ObjectId()}`, publicToken: `token-${new mongoose.Types.ObjectId()}-long`, capacity: 4 });
  const orderSession = await OrderSession.create({ sessionToken: `session-${new mongoose.Types.ObjectId()}-long`, table: table._id, status: "COMPLETED", expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
  const order = await FoodOrder.create({ orderNumber: `ORD-${new mongoose.Types.ObjectId()}`, table: table._id, session: orderSession._id, folio: linkedFolio, status: orderStatus, totalAmount: 42.5 });
  const kot = await KitchenOrderTicket.create({ kotNumber: `KOT-${new mongoose.Types.ObjectId()}`, foodOrder: order._id, table: table._id, status: kotStatus });
  return { customer, reservation, folio, table, orderSession, order, kot };
};

beforeEach(async () => {
  await Promise.all([
    Customer.deleteMany({}), Room.deleteMany({}), RestaurantTable.deleteMany({}), OrderSession.deleteMany({}),
    FoodOrder.deleteMany({}), KitchenOrderTicket.deleteMany({}), Reservation.deleteMany({}), Folio.deleteMany({}),
    FolioItem.deleteMany({}), AuditLog.deleteMany({}), RestaurantBill.deleteMany({}), Payment.deleteMany({}),
  ]);
});

describe("restaurant order to folio charging", () => {
  it("charges an eligible ready order exactly once and updates folio totals", async () => {
    const fixture = await createFixture();
    const result = await chargeRestaurantOrderToFolio({ actor, orderId: fixture.order._id, reservationId: fixture.reservation._id });
    expect(result.folioItem.sourceType).toBe("RESTAURANT_ORDER");
    expect((await FoodOrder.findById(fixture.order._id)).folio.toString()).toBe(fixture.folio._id.toString());
    expect(await FolioItem.countDocuments({ folio: fixture.folio._id })).toBe(1);
    expect((await (await import("../src/services/folio.service.js")).getFolioTotals(fixture.folio._id)).totalCharges).toBe(42.5);
  });

  it("routes an eligible restaurant charge to the reservation group's Master Folio", async () => {
    const fixture = await createFixture();
    const group = await GroupReservation.create({
      groupNumber: `GRP-${new mongoose.Types.ObjectId()}`,
      name: "Restaurant master group",
      organizerCustomer: fixture.customer._id,
      createdBy: actor.id,
    });
    await Reservation.updateOne({ _id: fixture.reservation._id }, { $set: { groupReservation: group._id } });
    const master = await createMasterFolio({ actor: { ...actor, roleRef: { ...actor.roleRef, permissions: [{ key: "group-reservations:update", isActive: true }] } }, groupId: group._id });
    await updateReservationBillingMode({ actor: { ...actor, roleRef: { ...actor.roleRef, permissions: [{ key: "group-reservations:update", isActive: true }] } }, reservationId: fixture.reservation._id, billingMode: "MASTER" });
    const result = await chargeRestaurantOrderToFolio({ actor, orderId: fixture.order._id, reservationId: fixture.reservation._id });
    expect(result.folio._id.toString()).toBe(master._id.toString());
    expect(result.folioItem.originReservation.toString()).toBe(fixture.reservation._id.toString());
    expect((await FoodOrder.findById(fixture.order._id)).folio.toString()).toBe(master._id.toString());
  });

  it("replays the same key and suppresses duplicate charges with another key", async () => {
    const fixture = await createFixture();
    const first = await invoke({ orderId: fixture.order._id, reservationId: fixture.reservation._id, key: "restaurant-charge-one" });
    const replay = await invoke({ orderId: fixture.order._id, reservationId: fixture.reservation._id, key: "restaurant-charge-one" });
    const secondKey = await invoke({ orderId: fixture.order._id, reservationId: fixture.reservation._id, key: "restaurant-charge-two" });
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(secondKey.status).toBe(200);
    expect(await FolioItem.countDocuments({ sourceType: "RESTAURANT_ORDER", sourceId: fixture.order._id })).toBe(1);
  });

  it("allows only one business charge under concurrent attempts", async () => {
    const fixture = await createFixture();
    const results = await Promise.all([
      invoke({ orderId: fixture.order._id, reservationId: fixture.reservation._id, key: "restaurant-concurrent-one" }),
      invoke({ orderId: fixture.order._id, reservationId: fixture.reservation._id, key: "restaurant-concurrent-two" }),
    ]);
    expect(results.every((result) => result.status === 200)).toBe(true);
    expect(await FolioItem.countDocuments({ sourceType: "RESTAURANT_ORDER", sourceId: fixture.order._id })).toBe(1);
  });

  it("rejects cancelled, not-ready, unchecked-in and closed-folio charges", async () => {
    for (const options of [
      { orderStatus: "CANCELLED" },
      { kotStatus: "COOKING" },
      { reservationStatus: "CONFIRMED" },
      { folioStatus: "CLOSED" },
    ]) {
      const fixture = await createFixture(options);
      const result = await invoke({ orderId: fixture.order._id, reservationId: fixture.reservation._id, key: `invalid-${new mongoose.Types.ObjectId()}` });
      expect(result.status).toBeNull();
      expect(result.error?.statusCode).toBe(409);
      expect(await FolioItem.countDocuments({ sourceId: fixture.order._id })).toBe(0);
      await Promise.all([FolioItem.deleteMany({}), FoodOrder.deleteMany({}), KitchenOrderTicket.deleteMany({}), Reservation.deleteMany({}), Folio.deleteMany({}), OrderSession.deleteMany({}), RestaurantTable.deleteMany({}), Room.deleteMany({}), Customer.deleteMany({})]);
    }
  });

  it("rejects an order already linked to a different folio", async () => {
    const first = await createFixture();
    const otherCustomer = await Customer.create({ firstName: "Other", lastName: "Guest", email: `${new mongoose.Types.ObjectId()}@example.invalid` });
    const otherReservation = await Reservation.create({ customer: otherCustomer._id, room: first.reservation.room, checkInDate: new Date("2035-02-01"), checkOutDate: new Date("2035-02-02"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 100, status: "CHECKED_IN" });
    const otherFolio = await Folio.create({ reservation: otherReservation._id, customer: otherCustomer._id });
    await FoodOrder.updateOne({ _id: first.order._id }, { $set: { folio: otherFolio._id } });
    const result = await invoke({ orderId: first.order._id, reservationId: first.reservation._id, key: "restaurant-different-folio" });
    expect(result.error?.statusCode).toBe(409);
    expect(await FolioItem.countDocuments({ sourceId: first.order._id })).toBe(0);
  });

  it("does not leave partial billing records after a failed eligibility check", async () => {
    const fixture = await createFixture({ kotStatus: "PENDING" });
    await expect(chargeRestaurantOrderToFolio({ actor, orderId: fixture.order._id, reservationId: fixture.reservation._id })).rejects.toMatchObject({ statusCode: 409 });
    expect((await FoodOrder.findById(fixture.order._id)).folio).toBeNull();
    expect(await FolioItem.countDocuments({ folio: fixture.folio._id })).toBe(0);
  });

  it("does not expose the operation without authentication", async () => {
    const response = await request(app)
      .post(`/api/restaurant/orders/${new mongoose.Types.ObjectId()}/charge-to-folio`)
      .send({ reservationId: new mongoose.Types.ObjectId() });
    expect(response.status).toBe(401);
  });

  it("accepts a new restaurant cash claim after an earlier cash claim was rejected", async () => {
    const table = await RestaurantTable.create({ tableNumber: `CASH-${new mongoose.Types.ObjectId()}`, publicToken: `cash-token-${new mongoose.Types.ObjectId()}-long`, capacity: 4 });
    const orderSession = await OrderSession.create({ sessionToken: `cash-session-${new mongoose.Types.ObjectId()}-long`, table: table._id, status: "ACTIVE", expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
    const bill = await RestaurantBill.create({ table: table._id, session: orderSession._id, status: "BILL_REQUESTED", billToken: `cash-bill-${new mongoose.Types.ObjectId()}` });
    await FoodOrder.create({ orderNumber: `CASH-${new mongoose.Types.ObjectId()}`, table: table._id, session: orderSession._id, bill: bill._id, status: "PENDING", totalAmount: 42.5 });
    await Payment.create({ restaurantBill: bill._id, amount: 42.5, method: "CASH", status: "REJECTED" });

    const payment = await submitAlternativePayment({ restaurantBillToken: bill.billToken, method: "CASH", amount: 42.5, idempotency: { scope: "cash-test", keyHash: "cash-test-key", requestHash: "cash-test-payload" } });

    expect(payment.method).toBe("CASH");
    expect(payment.status).toBe("PENDING");
    expect(payment.transactionReference).toMatch(/^CASH-/);
    expect(await Payment.countDocuments({ restaurantBill: bill._id })).toBe(2);
  });

  it("rejects authenticated staff without the billing permission", async () => {
    const role = await Role.create({ name: `BILLING_TEST_${new mongoose.Types.ObjectId()}`, displayName: "Billing test", permissions: [], isActive: true });
    const user = await User.create({
      firstName: "Unauthorized",
      lastName: "Staff",
      email: `${new mongoose.Types.ObjectId()}@example.invalid`,
      passwordHash: "test-password-hash",
      role: role.name,
      roleRef: role._id,
      status: "ACTIVE",
      emailVerified: true,
    });
    const sessionId = `billing-auth-${user._id}`;
    await RefreshToken.create({ user: user._id, familyId: sessionId, tokenHash: `billing-refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 60 * 60 * 1000), revokedAt: null });
    const response = await request(app)
      .post(`/api/restaurant/orders/${new mongoose.Types.ObjectId()}/charge-to-folio`)
      .set("Authorization", `Bearer ${generateAccessToken(user, sessionId)}`)
      .set("Idempotency-Key", "unauthorized-restaurant-charge")
      .send({ reservationId: new mongoose.Types.ObjectId() });
    expect(response.status).toBe(403);
  });

  it("charges through HTTP for staff with the existing payment permission", async () => {
    const permission = await Permission.findOneAndUpdate(
      { key: "payments:create" },
      { $setOnInsert: { name: "Create payments", module: "payments", description: "Create payment records", isActive: true } },
      { upsert: true, new: true },
    );
    const role = await Role.create({ name: `BILLING_ALLOWED_${new mongoose.Types.ObjectId()}`, displayName: "Billing allowed", permissions: [permission._id], isActive: true });
    const user = await User.create({ firstName: "Authorized", lastName: "Staff", email: `${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test-password-hash", role: role.name, roleRef: role._id, status: "ACTIVE", emailVerified: true });
    const sessionId = `billing-http-${user._id}`;
    await RefreshToken.create({ user: user._id, familyId: sessionId, tokenHash: `billing-http-refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 60 * 60 * 1000), revokedAt: null });
    const fixture = await createFixture();
    const response = await request(app)
      .post(`/api/restaurant/orders/${fixture.order._id}/charge-to-folio`)
      .set("Authorization", `Bearer ${generateAccessToken(user, sessionId)}`)
      .set("Idempotency-Key", "authorized-restaurant-charge")
      .send({ reservationId: fixture.reservation._id.toString() });
    expect(response.status).toBe(200);
    expect(await FolioItem.countDocuments({ sourceType: "RESTAURANT_ORDER", sourceId: fixture.order._id })).toBe(1);
  });
});
