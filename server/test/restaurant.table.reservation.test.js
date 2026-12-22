import { beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../src/app.js";
import RestaurantTable from "../src/models/RestaurantTable.js";
import RestaurantTableReservation from "../src/models/RestaurantTableReservation.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import Role from "../src/models/Role.js";
import User from "../src/models/User.js";
import { generateAccessToken } from "../src/services/token.service.js";
import { createRestaurantTableReservation, getPublicRestaurantTableReservation, listRestaurantTableReservations, updateRestaurantTableReservation } from "../src/services/restaurantTableReservation.service.js";

beforeEach(async () => {
  await RestaurantTableReservation.deleteMany({});
  await RestaurantTable.deleteMany({});
});

describe("restaurant table reservations", () => {
  it("creates an independent reservation without a hotel booking", async () => {
    await RestaurantTable.create({ tableNumber: "R1", capacity: 4, publicToken: "r".repeat(32) });
    const reservation = await createRestaurantTableReservation({ reservationDate: "2099-06-15", reservationTime: "19:00", partySize: 2, guestName: "Test Guest", guestEmail: "guest@example.com", guestPhone: "0911000000" });
    expect(reservation).toMatchObject({ reservationNumber: expect.any(String), status: "PENDING", guestName: "Test Guest" });
    expect(await listRestaurantTableReservations()).toHaveLength(1);
    expect(await listRestaurantTableReservations({ status: "PENDING" })).toHaveLength(1);
    await expect(listRestaurantTableReservations({ status: "UNKNOWN" })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("prevents overlapping reservations and supports staff confirmation", async () => {
    await RestaurantTable.create({ tableNumber: "R1", capacity: 4, publicToken: "s".repeat(32) });
    const first = await createRestaurantTableReservation({ reservationDate: "2099-06-16", reservationTime: "19:00", partySize: 2, guestName: "First Guest", guestEmail: "first@example.com", guestPhone: "0911000001" });
    await expect(createRestaurantTableReservation({ reservationDate: "2099-06-16", reservationTime: "19:00", partySize: 2, guestName: "Second Guest", guestEmail: "second@example.com", guestPhone: "0911000002" })).rejects.toMatchObject({ statusCode: 409 });
    const stored = await RestaurantTableReservation.findOne({ reservationNumber: first.reservationNumber });
    const confirmed = await updateRestaurantTableReservation({ id: stored._id, actor: { id: "507f1f77bcf86cd799439011" }, status: "CONFIRMED" });
    expect(confirmed.status).toBe("CONFIRMED");
    expect(await listRestaurantTableReservations({ status: "CONFIRMED" })).toHaveLength(1);
    expect(await listRestaurantTableReservations({ status: "PENDING" })).toHaveLength(0);
  });

  it("returns the updated status and table on the public tracking page", async () => {
    await RestaurantTable.create({ tableNumber: "R1", capacity: 4, publicToken: "t".repeat(32) });
    const created = await createRestaurantTableReservation({ reservationDate: "2099-06-17", reservationTime: "19:00", partySize: 2, guestName: "Tracking Guest", guestEmail: "tracking@example.com", guestPhone: "0911000003" });
    expect((await getPublicRestaurantTableReservation(created.publicToken)).status).toBe("PENDING");
    const stored = await RestaurantTableReservation.findOne({ reservationNumber: created.reservationNumber });
    await updateRestaurantTableReservation({ id: stored._id, actor: { id: "507f1f77bcf86cd799439011" }, status: "CONFIRMED" });
    const tracked = await getPublicRestaurantTableReservation(created.publicToken);
    expect(tracked.status).toBe("CONFIRMED");
    expect(tracked.table.publicToken).toBe("t".repeat(32));
  });

  it("requires a meaningful rejection reason and rejects invalid transitions", async () => {
    await RestaurantTable.create({ tableNumber: "R1", capacity: 4, publicToken: "u".repeat(32) });
    const created = await createRestaurantTableReservation({ reservationDate: "2099-06-18", reservationTime: "19:00", partySize: 2, guestName: "Reject Guest", guestEmail: "reject@example.com", guestPhone: "0911000004" });
    const stored = await RestaurantTableReservation.findOne({ reservationNumber: created.reservationNumber });
    await expect(updateRestaurantTableReservation({ id: stored._id, actor: { id: "507f1f77bcf86cd799439011" }, status: "REJECTED" })).rejects.toMatchObject({ statusCode: 400 });
    await updateRestaurantTableReservation({ id: stored._id, actor: { id: "507f1f77bcf86cd799439011" }, status: "REJECTED", rejectionReason: "No table is available." });
    await expect(updateRestaurantTableReservation({ id: stored._id, actor: { id: "507f1f77bcf86cd799439011" }, status: "CONFIRMED" })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows existing restaurant staff permission to manage reservations but denies unrelated staff", async () => {
    const permission = await Permission.findOneAndUpdate({ key: "restaurant:waiter:serve" }, { $set: { key: "restaurant:waiter:serve", name: "Serve Restaurant Orders", module: "Restaurant", description: "Serve Restaurant Orders", isActive: true } }, { upsert: true, new: true });
    const makeActor = async (name, permissions) => {
      const role = await Role.create({ name: `TABLE_RESERVATION_${name}_${new mongoose.Types.ObjectId()}`, displayName: name, permissions, isActive: true });
      const user = await User.create({ firstName: "Reservation", lastName: name, email: `${name.toLowerCase()}-${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test", role: role.name, roleRef: role._id, status: "ACTIVE", emailVerified: true });
      const familyId = `restaurant-table-${user._id}`;
      await RefreshToken.create({ user: user._id, familyId, tokenHash: `restaurant-table-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
      return generateAccessToken(user, familyId);
    };
    const waiterToken = await makeActor("waiter", [permission._id]);
    const unauthorizedToken = await makeActor("unrelated", []);
    await RestaurantTable.create({ tableNumber: "R1", capacity: 4, publicToken: "v".repeat(32) });
    const created = await createRestaurantTableReservation({ reservationDate: "2099-06-19", reservationTime: "19:00", partySize: 2, guestName: "HTTP Guest", guestEmail: "http@example.com", guestPhone: "0911000005" });
    const stored = await RestaurantTableReservation.findOne({ reservationNumber: created.reservationNumber });
    const listed = await request(app).get("/api/restaurant/table-reservations").set("Authorization", `Bearer ${waiterToken}`);
    const confirmed = await request(app).patch(`/api/restaurant/table-reservations/${stored._id}`).set("Authorization", `Bearer ${waiterToken}`).send({ status: "CONFIRMED" });
    const denied = await request(app).get("/api/restaurant/table-reservations").set("Authorization", `Bearer ${unauthorizedToken}`);
    expect(listed.status).toBe(200);
    expect(listed.body.data.reservations).toHaveLength(1);
    expect(confirmed.status).toBe(200);
    expect(denied.status).toBe(403);
  });
});
