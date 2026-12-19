import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import User from "../src/models/User.js";
import { getGuestPreferences, updateGuestPreferences } from "../src/services/guestPreferences.service.js";
import { getGuestReservationById, listGuestReservations } from "../src/services/guestReservation.service.js";
import Reservation from "../src/models/Reservation.js";
import Customer from "../src/models/Customer.js";
import Room from "../src/models/Room.js";

const id = () => new mongoose.Types.ObjectId();
const passwordHash = "test-password-hash";

beforeEach(async () => { await Promise.all([User.deleteMany({ email: /guest-portal/ }), Customer.deleteMany({ email: /guest-portal/ }), Reservation.deleteMany({}), Room.deleteMany({ roomNumber: /^GUEST-PORTAL-/ })]); });

describe("guest portal ownership and preferences", () => {
  it("persists preferences for the authenticated guest only", async () => {
    const guest = await User.create({ firstName: "Guest", lastName: "One", email: `guest-portal-${id()}@example.invalid`, passwordHash, role: "GUEST", status: "ACTIVE", emailVerified: true });
    const other = await User.create({ firstName: "Guest", lastName: "Two", email: `guest-portal-${id()}@example.invalid`, passwordHash, role: "GUEST", status: "ACTIVE", emailVerified: true });
    expect(await getGuestPreferences({ userId: guest._id })).toEqual({ language: "en", emailNotifications: true });
    expect(await updateGuestPreferences({ userId: guest._id, data: { language: "am", emailNotifications: false } })).toEqual({ language: "am", emailNotifications: false });
    expect(await getGuestPreferences({ userId: other._id })).toEqual({ language: "en", emailNotifications: true });
  });

  it("lists and retrieves only reservations owned by the guest email mapping", async () => {
    const guest = await Customer.create({ firstName: "Guest", lastName: "One", email: `guest-portal-${id()}@example.invalid` });
    const other = await Customer.create({ firstName: "Guest", lastName: "Two", email: `guest-portal-${id()}@example.invalid` });
    const room = await Room.create({ roomNumber: `GUEST-PORTAL-${id()}`, roomType: "Test", floor: 1, capacity: 2, pricePerNight: 100 });
    const owned = await Reservation.create({ reservationNumber: `GUEST-${id()}`, customer: guest._id, room: room._id, checkInDate: new Date("2045-01-01"), checkOutDate: new Date("2045-01-02"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 100, status: "PENDING", holdExpiresAt: new Date("2045-01-01T12:00:00Z") });
    const hidden = await Reservation.create({ reservationNumber: `GUEST-${id()}`, customer: other._id, room: room._id, checkInDate: new Date("2045-02-01"), checkOutDate: new Date("2045-02-02"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 100, status: "PENDING", holdExpiresAt: new Date("2045-02-01T12:00:00Z") });
    const list = await listGuestReservations({ email: guest.email });
    expect(list.reservations.map((reservation) => String(reservation._id))).toEqual([String(owned._id)]);
    await expect(getGuestReservationById({ email: guest.email, reservationId: hidden._id })).rejects.toMatchObject({ statusCode: 404 });
  });
});
