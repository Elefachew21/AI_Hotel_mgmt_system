import http from "node:http";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { create as createReservation } from "../src/controllers/reservation.controller.js";
import { createPayment } from "../src/controllers/payment.controller.js";
import { close as closeFolio } from "../src/controllers/folio.controller.js";
import { startOrderSession, submitFoodOrder } from "../src/controllers/publicRestaurant.controller.js";
import { checkOut } from "../src/controllers/checkout.controller.js";
import { initializeSocket } from "../src/config/socket.js";

const model = (name) => mongoose.model(name);
let io;

const authorizedActor = (id) => ({
  id: id.toString(),
  status: "ACTIVE",
  roleRef: {
    name: "TEST_BILLING_OPERATOR",
    isActive: true,
    permissions: [
      "reservations:create",
      "reservations:check-out",
      "payments:create",
      "folios:read",
      "folios:close",
    ].map((key) => ({ key, isActive: true })),
  },
});

const invoke = async (controller, { body = {}, params = {}, userId, key }) => {
  const result = { status: null, body: null, error: null };
  const req = {
    body,
    params,
    user: userId ? authorizedActor(userId) : undefined,
    get: (header) => header === "Idempotency-Key" ? key : undefined,
  };
  const res = {
    status(statusCode) {
      result.status = statusCode;
      return this;
    },
    json(bodyValue) {
      result.body = bodyValue;
      return this;
    },
  };
  await controller(req, res, (error) => {
    result.error = error;
  });
  return result;
};

const actor = () => new mongoose.Types.ObjectId();

beforeAll(() => {
  io = initializeSocket(http.createServer());
});

afterAll(() => {
  io?.close();
});

describe("domain idempotency baseline", () => {
  it("prevents sequential duplicate reservations", async () => {
    const Customer = model("Customer");
    const Room = model("Room");
    const userId = actor();
    const customer = await Customer.create({ firstName: "Test", lastName: "Guest", email: `guest-${Date.now()}@example.invalid` });
    const room = await Room.create({ roomNumber: `R-${Date.now()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
    const body = {
      customerId: customer._id.toString(),
      roomId: room._id.toString(),
      checkInDate: new Date("2035-01-01T00:00:00.000Z"),
      checkOutDate: new Date("2035-01-03T00:00:00.000Z"),
      numberOfGuests: 1,
    };

    const first = await invoke(createReservation, { body, userId, key: "reservation-baseline" });
    const second = await invoke(createReservation, { body, userId, key: "reservation-baseline" });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await model("Reservation").countDocuments({ room: room._id })).toBe(1);
  });

  it("prevents sequential duplicate payments", async () => {
    const Customer = model("Customer");
    const Reservation = model("Reservation");
    const Folio = model("Folio");
    const FolioItem = model("FolioItem");
    const userId = actor();
    const customer = await Customer.create({ firstName: "Test", lastName: "Payer", email: `payer-${Date.now()}@example.invalid` });
    const reservation = await Reservation.create({
      customer: customer._id,
      room: new mongoose.Types.ObjectId(),
      checkInDate: new Date("2035-02-01"),
      checkOutDate: new Date("2035-02-02"),
      numberOfGuests: 1,
      pricePerNight: 100,
      totalAmount: 100,
      status: "CHECKED_IN",
    });
    const folio = await Folio.create({ reservation: reservation._id, customer: customer._id });
    await FolioItem.create({ folio: folio._id, type: "ROOM", description: "Room", quantity: 1, unitPrice: 100, total: 100, sourceType: "ROOM", sourceId: reservation.room });
    const body = { folioId: folio._id.toString(), amount: 100, method: "CASH", transactionReference: `payment-${Date.now()}` };

    const first = await invoke(createPayment, { body, userId, key: "payment-baseline" });
    const second = await invoke(createPayment, { body, userId, key: "payment-baseline" });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await model("Payment").countDocuments({ folio: folio._id })).toBe(1);
  });

  it("closes a paid Folio and replays a duplicate close", async () => {
    const Customer = model("Customer");
    const Reservation = model("Reservation");
    const Folio = model("Folio");
    const Payment = model("Payment");
    const userId = actor();
    const customer = await Customer.create({ firstName: "Test", lastName: "Folio", email: `folio-${Date.now()}@example.invalid` });
    const reservation = await Reservation.create({
      customer: customer._id,
      room: new mongoose.Types.ObjectId(),
      checkInDate: new Date("2035-03-01"),
      checkOutDate: new Date("2035-03-02"),
      numberOfGuests: 1,
      pricePerNight: 1,
      totalAmount: 1,
      status: "CHECKED_IN",
    });
    const folio = await Folio.create({ reservation: reservation._id, customer: customer._id });
    await Payment.create({ folio: folio._id, amount: 1, method: "CASH", status: "COMPLETED", receivedBy: userId, transactionReference: `folio-payment-${Date.now()}` });

    const first = await invoke(closeFolio, { params: { id: folio._id.toString() }, userId, key: "folio-baseline" });
    const second = await invoke(closeFolio, { params: { id: folio._id.toString() }, userId, key: "folio-baseline" });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await Folio.findById(folio._id)).status).toBe("CLOSED");
  });

  it("creates one food order and one KOT", async () => {
    const Table = model("RestaurantTable");
    const MenuItem = model("MenuItem");
    const FoodOrder = model("FoodOrder");
    const KOT = model("KitchenOrderTicket");
    const table = await Table.create({ tableNumber: `T-${Date.now()}`, publicToken: `token-${Date.now()}`, capacity: 4 });
    const menuItem = await MenuItem.create({ name: "Test meal", category: "TEST", price: 10 });
    const session = await invoke(startOrderSession, { body: { tableToken: table.publicToken }, key: "session-baseline" });
    const orderBody = { sessionToken: session.body.data.sessionToken, items: [{ menuItemId: menuItem._id.toString(), quantity: 1 }] };
    const first = await invoke(submitFoodOrder, { body: orderBody, key: "food-baseline" });
    const second = await invoke(submitFoodOrder, { body: orderBody, key: "food-baseline" });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await FoodOrder.countDocuments({})).toBe(1);
    expect(await KOT.countDocuments({})).toBe(1);
  });

  it("checks out once and creates one housekeeping task", async () => {
    const Customer = model("Customer");
    const Room = model("Room");
    const Reservation = model("Reservation");
    const HousekeepingTask = model("HousekeepingTask");
    const Folio = model("Folio");
    const FolioItem = model("FolioItem");
    const Payment = model("Payment");
    const User = model("User");
    const userId = actor();
    await User.create({ _id: userId, firstName: "House", lastName: "Keeper", email: `house-${Date.now()}@example.invalid`, passwordHash: "test", role: "HOUSEKEEPER", status: "ACTIVE", emailVerified: true });
    const customer = await Customer.create({ firstName: "Test", lastName: "Checkout", email: `checkout-${Date.now()}@example.invalid` });
    const room = await Room.create({ roomNumber: `C-${Date.now()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100, status: "OCCUPIED", assignedHousekeeper: userId });
    const reservation = await Reservation.create({ customer: customer._id, room: room._id, checkInDate: new Date("2035-04-01"), checkOutDate: new Date("2035-04-02"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 100, status: "CHECKED_IN" });
    const folio = await Folio.create({ reservation: reservation._id, customer: customer._id });
    await FolioItem.create({ folio: folio._id, type: "ROOM", description: "Room", quantity: 1, unitPrice: 100, total: 100, sourceType: "ROOM", sourceId: room._id });
    await Payment.create({ folio: folio._id, amount: 100, method: "CASH", status: "COMPLETED", transactionReference: `checkout-payment-${Date.now()}` });

    const result = await invoke(checkOut, { params: { id: reservation._id.toString() }, userId, key: "checkout-baseline" });

    expect(result.status).toBe(200);
    expect(await HousekeepingTask.countDocuments({ sourceReservation: reservation._id })).toBe(1);
  });
});
