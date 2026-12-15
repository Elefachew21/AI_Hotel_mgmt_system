import mongoose from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import Customer from "../src/models/Customer.js";
import Reservation from "../src/models/Reservation.js";
import Room from "../src/models/Room.js";
import RoomType from "../src/models/RoomType.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import RefreshToken from "../src/models/RefreshToken.js";
import app from "../src/app.js";
import { generateAccessToken } from "../src/services/token.service.js";
import { createGuestReservation, listGuestAvailableRooms } from "../src/services/reservation.service.js";
import { getGuestReservationById as getOwnedReservation, listGuestReservations } from "../src/services/guestReservation.service.js";
import { listPublicRoomTypes } from "../src/services/roomType.service.js";

const createdIds = { customers: [], reservations: [], rooms: [], roomTypes: [], users: [], roles: [] };

afterEach(async () => {
  await Promise.all([
    Reservation.deleteMany({ _id: { $in: createdIds.reservations } }),
    Customer.deleteMany({ _id: { $in: createdIds.customers } }),
    Room.deleteMany({ _id: { $in: createdIds.rooms } }),
    RoomType.deleteMany({ _id: { $in: createdIds.roomTypes } }),
    User.deleteMany({ _id: { $in: createdIds.users } }),
    Role.deleteMany({ _id: { $in: createdIds.roles } }),
  ]);
  createdIds.customers = [];
  createdIds.reservations = [];
  createdIds.rooms = [];
  createdIds.roomTypes = [];
  createdIds.users = [];
  createdIds.roles = [];
});

const fixture = async () => {
  const email = `guest-${new mongoose.Types.ObjectId()}@example.test`;
  const otherEmail = `other-${new mongoose.Types.ObjectId()}@example.test`;
  const [customer, otherCustomer] = await Customer.create([
    { firstName: "Guest", lastName: "One", email },
    { firstName: "Guest", lastName: "Two", email: otherEmail },
  ]);
  const room = await Room.create({ roomNumber: `T-${new mongoose.Types.ObjectId().toString().slice(-6)}`, roomType: "Test", floor: 1, capacity: 2, pricePerNight: 100, status: "AVAILABLE" });
  const [reservation, otherReservation] = await Reservation.create([
    { customer: customer._id, room: room._id, checkInDate: new Date("2045-01-01"), checkOutDate: new Date("2045-01-02"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 100 },
    { customer: otherCustomer._id, room: room._id, checkInDate: new Date("2045-02-01"), checkOutDate: new Date("2045-02-02"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 100 },
  ]);
  createdIds.customers.push(customer._id, otherCustomer._id);
  createdIds.rooms.push(room._id);
  createdIds.reservations.push(reservation._id, otherReservation._id);
  return { email, reservation, otherReservation };
};

describe("guest reservation ownership", () => {
  it("lists and retrieves only reservations connected to the authenticated guest email", async () => {
    const { email, reservation, otherReservation } = await fixture();
    const result = await listGuestReservations({ email });
    expect(result.reservations).toHaveLength(1);
    expect(result.reservations[0]._id.toString()).toBe(reservation._id.toString());
    await expect(getOwnedReservation({ email, reservationId: reservation._id })).resolves.toMatchObject({ _id: reservation._id });
    await expect(getOwnedReservation({ email, reservationId: otherReservation._id })).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns an empty list when the guest has no matching customer record", async () => {
    const result = await listGuestReservations({ email: `missing-${new mongoose.Types.ObjectId()}@example.test` });
    expect(result.reservations).toEqual([]);
    expect(result.pagination.totalReservations).toBe(0);
  });

  it("checks date availability and creates an idempotent guest-owned reservation", async () => {
    const email = `booking-${new mongoose.Types.ObjectId()}@example.test`;
    const user = await User.create({ firstName: "Booking", lastName: "Guest", email, role: "GUEST", status: "ACTIVE", emailVerified: true, passwordHash: "test" });
    const room = await Room.create({ roomNumber: `B-${new mongoose.Types.ObjectId().toString().slice(-6)}`, roomType: "Test", floor: 1, capacity: 2, pricePerNight: 100, status: "AVAILABLE" });
    createdIds.users.push(user._id); createdIds.rooms.push(room._id);
    const actor = { id: user._id.toString(), role: "GUEST" };
    const available = await listGuestAvailableRooms({ checkInDate: "2046-01-01", checkOutDate: "2046-01-03", numberOfGuests: 1 });
    expect(available.some((candidate) => candidate._id.toString() === room._id.toString())).toBe(true);
    expect(available.find((candidate) => candidate._id.toString() === room._id.toString())).not.toHaveProperty("floor");
    expect(await Reservation.countDocuments({ room: room._id })).toBe(0);
    const reservation = await createGuestReservation({ actor, roomId: room._id, checkInDate: new Date("2046-01-01"), checkOutDate: new Date("2046-01-03"), numberOfGuests: 1 });
    createdIds.reservations.push(reservation._id);
    const customer = await Customer.findOne({ email });
    createdIds.customers.push(customer._id);
    expect(reservation.customer.toString()).toBe(customer._id.toString());
    await expect(getOwnedReservation({ email, reservationId: reservation._id })).resolves.toMatchObject({ _id: reservation._id });
  });

  it("returns availability through the authenticated HTTP contract", async () => {
    const role = await Role.create({ name: `GUEST_HTTP_${new mongoose.Types.ObjectId()}`, displayName: "Guest HTTP", permissions: [], isActive: true });
    const user = await User.create({ firstName: "HTTP", lastName: "Guest", email: `http-${new mongoose.Types.ObjectId()}@example.test`, role: "GUEST", roleRef: role._id, status: "ACTIVE", emailVerified: true, passwordHash: "test" });
    const sessionId = `guest-http-${user._id}`;
    await RefreshToken.create({ user: user._id, familyId: sessionId, tokenHash: `refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
    const room = await Room.create({ roomNumber: `H-${new mongoose.Types.ObjectId().toString().slice(-6)}`, roomType: "HTTP", floor: 1, capacity: 2, pricePerNight: 100, status: "AVAILABLE" });
    createdIds.users.push(user._id); createdIds.roles.push(role._id); createdIds.rooms.push(room._id);
    const token = generateAccessToken(user, sessionId);
    const response = await request(app).get("/api/guest/reservations/availability").set("Authorization", `Bearer ${token}`).query({ checkInDate: "2047-01-01", checkOutDate: "2047-01-03", numberOfGuests: "1" });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ success: true, data: { rooms: expect.any(Array) } });
    expect(response.body.data.rooms.some((entry) => entry._id === room._id.toString())).toBe(true);
    const invalidResponse = await request(app).get("/api/guest/reservations/availability").set("Authorization", `Bearer ${token}`).query({ checkInDate: "2047-01-03", checkOutDate: "2047-01-01", numberOfGuests: "1" });
    expect(invalidResponse.status).toBe(400);
  });

  it("filters physical rooms through roomTypeRef and rejects unknown room types", async () => {
    const [roomType, otherRoomType] = await RoomType.create([
      { name: "Guest Type A", code: `GTA_${new mongoose.Types.ObjectId().toString().slice(-6).toUpperCase()}`, maxOccupancy: 2, basePrice: 100, currency: "ETB" },
      { name: "Guest Type B", code: `GTB_${new mongoose.Types.ObjectId().toString().slice(-6).toUpperCase()}`, maxOccupancy: 2, basePrice: 120, currency: "ETB" },
    ]);
    const [matchingRoom, otherRoom] = await Room.create([
      { roomNumber: `RT-A-${new mongoose.Types.ObjectId().toString().slice(-6)}`, roomType: roomType.code, roomTypeRef: roomType._id, floor: 1, capacity: 2, pricePerNight: 100, status: "AVAILABLE" },
      { roomNumber: `RT-B-${new mongoose.Types.ObjectId().toString().slice(-6)}`, roomType: otherRoomType.code, roomTypeRef: otherRoomType._id, floor: 1, capacity: 2, pricePerNight: 120, status: "AVAILABLE" },
    ]);
    createdIds.roomTypes.push(roomType._id, otherRoomType._id);
    createdIds.rooms.push(matchingRoom._id, otherRoom._id);

    const filtered = await listGuestAvailableRooms({ roomTypeId: roomType._id.toString(), checkInDate: "2048-01-01", checkOutDate: "2048-01-03", numberOfGuests: 1 });
    expect(filtered.map((room) => room._id.toString())).toEqual([matchingRoom._id.toString()]);
    expect(filtered[0].roomTypeRef.name).toBe(roomType.name);
    expect((await listPublicRoomTypes()).find((entry) => entry._id.toString() === roomType._id.toString())).toMatchObject({ _id: roomType._id });
    await expect(listGuestAvailableRooms({ roomTypeId: new mongoose.Types.ObjectId().toString(), checkInDate: "2048-01-01", checkOutDate: "2048-01-03", numberOfGuests: 1 })).rejects.toMatchObject({ statusCode: 409 });
  });
});
