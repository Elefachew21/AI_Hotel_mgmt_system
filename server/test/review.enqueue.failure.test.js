import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/services/reviewAnalysis.service.js", () => ({
  enqueueReviewAnalysis: vi.fn(),
}));

import Customer from "../src/models/Customer.js";
import FoodOrder from "../src/models/FoodOrder.js";
import OrderSession from "../src/models/OrderSession.js";
import Reservation from "../src/models/Reservation.js";
import RestaurantTable from "../src/models/RestaurantTable.js";
import Review from "../src/models/Review.js";
import Room from "../src/models/Room.js";
import { enqueueReviewAnalysis } from "../src/services/reviewAnalysis.service.js";
import { createReview } from "../src/services/review.service.js";

beforeEach(async () => {
  vi.clearAllMocks();
  enqueueReviewAnalysis.mockRejectedValue(new Error("temporary analysis queue failure"));
  await Promise.all([
    Review.deleteMany({}), Customer.deleteMany({}), FoodOrder.deleteMany({}), OrderSession.deleteMany({}),
    Reservation.deleteMany({}), RestaurantTable.deleteMany({}), Room.deleteMany({}),
  ]);
});

const comment = "A review that remains valid when analysis is unavailable.";

describe("review sentiment enqueue failure isolation", () => {
  it("returns the saved hotel review when enqueueing fails", async () => {
    const customer = await Customer.create({ firstName: "Hotel", lastName: "Guest", email: `${new mongoose.Types.ObjectId()}@example.invalid` });
    const room = await Room.create({ roomNumber: `ENQ-${new mongoose.Types.ObjectId()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
    const reservation = await Reservation.create({ customer: customer._id, room: room._id, checkInDate: new Date("2035-01-01"), checkOutDate: new Date("2035-01-03"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 200, status: "CHECKED_OUT" });

    const saved = await createReview({ actor: { role: "GUEST", email: customer.email }, reservationId: reservation._id, rating: 5, comment });

    expect(saved._id).toBeTruthy();
    expect(await Review.countDocuments({ _id: saved._id })).toBe(1);
    expect(saved.status).toBe("PENDING");
    await expect(createReview({ actor: { role: "GUEST", email: customer.email }, reservationId: reservation._id, rating: 5, comment })).rejects.toMatchObject({ statusCode: 409 });
    expect(enqueueReviewAnalysis).toHaveBeenCalledTimes(1);
  });

  it("returns the saved restaurant review when enqueueing fails", async () => {
    const table = await RestaurantTable.create({ tableNumber: `ENQ-T-${new mongoose.Types.ObjectId()}`, publicToken: `enq-token-${new mongoose.Types.ObjectId()}`, capacity: 4 });
    const session = await OrderSession.create({ sessionToken: `enq-session-${new mongoose.Types.ObjectId()}`, table: table._id, status: "COMPLETED", expiresAt: new Date(Date.now() + 3600000) });
    const order = await FoodOrder.create({ orderNumber: `ENQ-ORD-${new mongoose.Types.ObjectId()}`, table: table._id, session: session._id, status: "COMPLETED", totalAmount: 42.5 });

    const saved = await createReview({ targetType: "RESTAURANT", restaurantOrderToken: order.trackingToken, rating: 4, comment });

    expect(saved._id).toBeTruthy();
    expect(await Review.countDocuments({ _id: saved._id })).toBe(1);
    expect(saved.status).toBe("PENDING");
    await expect(createReview({ targetType: "RESTAURANT", restaurantOrderToken: order.trackingToken, rating: 4, comment })).rejects.toMatchObject({ statusCode: 409 });
    expect(enqueueReviewAnalysis).toHaveBeenCalledTimes(1);
  });
});
