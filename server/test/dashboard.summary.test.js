import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import Room from "../src/models/Room.js";
import Reservation from "../src/models/Reservation.js";
import Folio from "../src/models/Folio.js";
import FolioItem from "../src/models/FolioItem.js";
import Payment from "../src/models/Payment.js";
import { getDashboardSummary } from "../src/services/dashboard.service.js";

const id = () => new mongoose.Types.ObjectId();
const actor = (permissions) => ({ id: id(), status: "ACTIVE", roleRef: { name: "MANAGER", isActive: true, permissions: permissions.map((key) => ({ key, isActive: true })) } });

describe("management dashboard summary", () => {
  it("calculates reservation, room, and completed-payment metrics from persisted records", async () => {
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12));
    const roomType = id();
    const customer = id();
    const roomAvailable = await Room.create({ roomNumber: `DASH-A-${id()}`, roomType: "Standard", roomTypeRef: roomType, floor: 1, capacity: 2, pricePerNight: 100, status: "AVAILABLE" });
    await Room.create({ roomNumber: `DASH-B-${id()}`, roomType: "Standard", roomTypeRef: roomType, floor: 1, capacity: 2, pricePerNight: 100, status: "OCCUPIED" });
    await Room.create({ roomNumber: `DASH-C-${id()}`, roomType: "Standard", roomTypeRef: roomType, floor: 1, capacity: 2, pricePerNight: 100, status: "DIRTY" });
    const reservation = await Reservation.create({ reservationNumber: `DASH-${id()}`, customer, room: roomAvailable._id, checkInDate: today, checkOutDate: new Date(today.getTime() + 86400000), numberOfGuests: 1, pricePerNight: 100, totalAmount: 100, status: "CONFIRMED" });
    const folio = await Folio.create({ reservation: reservation._id, customer, status: "OPEN" });
    await FolioItem.create({ folio: folio._id, type: "ROOM", description: "Room charge", quantity: 1, unitPrice: 100, total: 100, sourceType: "ROOM" });
    await Payment.create({ folio: folio._id, amount: 40, method: "CASH", status: "COMPLETED", paidAt: today });
    const summary = await getDashboardSummary(actor(["reservations:read", "rooms:read", "folios:read"]));
    expect(summary.reservations.arrivalsToday).toBe(1);
    expect(summary.rooms).toMatchObject({ total: 3, available: 1, occupied: 1, unavailable: 1 });
    expect(summary.finance.completedPayments).toMatchObject({ amount: 40, count: 1 });
    expect(summary.finance.outstandingOpenFolios.amount).toBe(60);
  });

  it("omits metrics outside the actor's permissions and rejects guests without dashboard access", async () => {
    const summary = await getDashboardSummary(actor(["rooms:read"]));
    expect(summary.rooms).not.toBeNull();
    expect(summary.reservations).toBeNull();
    expect(summary.finance).toBeNull();
    await expect(getDashboardSummary(actor([]))).rejects.toMatchObject({ statusCode: 403 });
  });
});
