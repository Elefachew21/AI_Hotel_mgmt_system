import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Customer from "../src/models/Customer.js";
import FoodOrder from "../src/models/FoodOrder.js";
import OrderSession from "../src/models/OrderSession.js";
import Reservation from "../src/models/Reservation.js";
import RestaurantTable from "../src/models/RestaurantTable.js";
import Review from "../src/models/Review.js";
import ReviewAnalysis from "../src/models/ReviewAnalysis.js";
import Room from "../src/models/Room.js";
import { enqueueReviewAnalysis } from "../src/services/reviewAnalysis.service.js";
import { createReview, listGuestReviews, listPublicReviews, listReviews, moderateReview } from "../src/services/review.service.js";

beforeEach(async () => {
  await Promise.all([
    Review.deleteMany({}), ReviewAnalysis.deleteMany({}), Customer.deleteMany({}), FoodOrder.deleteMany({}), OrderSession.deleteMany({}),
    Reservation.deleteMany({}), RestaurantTable.deleteMany({}), Room.deleteMany({}),
  ]);
});

const comment = "A useful completed-stay review with enough detail.";

describe("review submission workflow", () => {
  it("accepts a checked-out hotel review with category ratings and blocks duplicates", async () => {
    const customer = await Customer.create({ firstName: "Hotel", lastName: "Guest", email: `${new mongoose.Types.ObjectId()}@example.invalid` });
    const room = await Room.create({ roomNumber: `REV-${new mongoose.Types.ObjectId()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
    const reservation = await Reservation.create({ customer: customer._id, room: room._id, checkInDate: new Date("2035-01-01"), checkOutDate: new Date("2035-01-03"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 200, status: "CHECKED_OUT" });
    const actor = { role: "GUEST", email: customer.email };
    const review = await createReview({ actor, reservationId: reservation._id, rating: 5, cleanliness: 5, roomExperience: 4, service: 5, experience: 5, comment });
    expect(review.targetType).toBe("HOTEL");
    expect(review.cleanliness).toBe(5);
    const analysis = await ReviewAnalysis.findOne({ review: review._id }).lean();
    expect(analysis).toMatchObject({ review: review._id, status: "QUEUED", attempts: 0 });
    await expect(createReview({ actor, reservationId: reservation._id, rating: 5, comment })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("accepts only a completed restaurant order and preserves its category ratings", async () => {
    const table = await RestaurantTable.create({ tableNumber: `REV-T-${new mongoose.Types.ObjectId()}`, publicToken: `rev-token-${new mongoose.Types.ObjectId()}`, capacity: 4 });
    const session = await OrderSession.create({ sessionToken: `rev-session-${new mongoose.Types.ObjectId()}`, table: table._id, status: "COMPLETED", expiresAt: new Date(Date.now() + 3600000) });
    const order = await FoodOrder.create({ orderNumber: `REV-ORD-${new mongoose.Types.ObjectId()}`, table: table._id, session: session._id, status: "COMPLETED", totalAmount: 42.5 });
    const review = await createReview({ targetType: "RESTAURANT", restaurantOrderToken: order.trackingToken, rating: 4, foodQuality: 4, service: 5, experience: 4, comment });
    expect(review.targetType).toBe("RESTAURANT");
    expect(review.foodQuality).toBe(4);
    expect(await ReviewAnalysis.countDocuments({ review: review._id })).toBe(1);
    await expect(createReview({ targetType: "RESTAURANT", restaurantOrderToken: order.trackingToken, rating: 4, comment })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("combines eligible hotel and restaurant reviews for the public ALL view", async () => {
    const customer = await Customer.create({ firstName: "All", lastName: "Reviews", email: `${new mongoose.Types.ObjectId()}@example.invalid` });
    const room = await Room.create({ roomNumber: `ALL-${new mongoose.Types.ObjectId()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
    const reservation = await Reservation.create({ customer: customer._id, room: room._id, checkInDate: new Date("2035-01-01"), checkOutDate: new Date("2035-01-03"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 200, status: "CHECKED_OUT" });
    const table = await RestaurantTable.create({ tableNumber: `ALL-T-${new mongoose.Types.ObjectId()}`, publicToken: `all-token-${new mongoose.Types.ObjectId()}`, capacity: 4 });
    const session = await OrderSession.create({ sessionToken: `all-session-${new mongoose.Types.ObjectId()}`, table: table._id, status: "COMPLETED", expiresAt: new Date(Date.now() + 3600000) });
    const order = await FoodOrder.create({ orderNumber: `ALL-ORD-${new mongoose.Types.ObjectId()}`, table: table._id, session: session._id, status: "COMPLETED", totalAmount: 42.5 });
    const hotelReview = await createReview({ actor: { role: "GUEST", email: customer.email }, reservationId: reservation._id, rating: 5, comment });
    const restaurantReview = await createReview({ targetType: "RESTAURANT", restaurantOrderToken: order.trackingToken, rating: 4, comment });
    const moderator = { id: new mongoose.Types.ObjectId().toString(), role: "MANAGER", roleRef: { name: "MANAGER", isActive: true, permissions: [{ key: "reviews:moderate", isActive: true }] } };
    await moderateReview({ actor: moderator, id: hotelReview._id, status: "APPROVED" });
    await moderateReview({ actor: moderator, id: restaurantReview._id, status: "APPROVED" });
    const all = await listPublicReviews({ kind: "ALL", page: 1, limit: 10 });
    expect(all.summary.total).toBe(2);
    expect(all.items.map((item) => item.targetType).sort()).toEqual(["HOTEL", "RESTAURANT"]);
    expect(all.items.map((item) => String(item._id)).sort()).toEqual([String(hotelReview._id), String(restaurantReview._id)].sort());
  });

  it("makes enqueue idempotent for the same review", async () => {
    const review = await Review.create({ rating: 4, comment });
    await enqueueReviewAnalysis(review._id);
    await enqueueReviewAnalysis(review._id);
    expect(await ReviewAnalysis.countDocuments({ review: review._id })).toBe(1);
  });

  it("preserves the saved review when analysis enqueueing fails", async () => {
    const create = ReviewAnalysis.findOneAndUpdate;
    const failure = new Error("temporary analysis storage failure");
    const spy = vi.spyOn(ReviewAnalysis, "findOneAndUpdate").mockRejectedValueOnce(failure);
    const customer = await Customer.create({ firstName: "Queue", lastName: "Failure", email: `${new mongoose.Types.ObjectId()}@example.invalid` });
    const room = await Room.create({ roomNumber: `FAIL-${new mongoose.Types.ObjectId()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
    const reservation = await Reservation.create({ customer: customer._id, room: room._id, checkInDate: new Date("2035-01-01"), checkOutDate: new Date("2035-01-03"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 200, status: "CHECKED_OUT" });

    const review = await createReview({ actor: { role: "GUEST", email: customer.email }, reservationId: reservation._id, rating: 4, comment });

    expect(review._id).toBeTruthy();
    expect(await Review.exists({ _id: review._id })).toBeTruthy();
    expect(await ReviewAnalysis.exists({ review: review._id })).toBeFalsy();
    spy.mockRestore();
    expect(ReviewAnalysis.findOneAndUpdate).toBe(create);
  });

  it("supports the persisted pending-to-approved lifecycle for the same hotel review", async () => {
    const customer = await Customer.create({ firstName: "Lifecycle", lastName: "Guest", email: `${new mongoose.Types.ObjectId()}@example.invalid` });
    const room = await Room.create({ roomNumber: `LIFE-${new mongoose.Types.ObjectId()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
    const reservation = await Reservation.create({ customer: customer._id, room: room._id, checkInDate: new Date("2035-01-01"), checkOutDate: new Date("2035-01-03"), numberOfGuests: 1, pricePerNight: 100, totalAmount: 200, status: "CHECKED_OUT" });
    const guest = { id: new mongoose.Types.ObjectId().toString(), role: "GUEST", email: customer.email };
    const staff = { id: new mongoose.Types.ObjectId().toString(), role: "MANAGER", roleRef: { name: "MANAGER", isActive: true, permissions: [{ key: "reviews:moderate", isActive: true }] } };
    const created = await createReview({ actor: guest, reservationId: reservation._id, rating: 4, comment });
    expect((await listReviews({ actor: staff, query: { status: "PENDING" } })).items.map((item) => String(item._id))).toContain(String(created._id));
    await moderateReview({ actor: staff, id: created._id, status: "APPROVED" });
    expect((await listGuestReviews({ actor: guest })).find((item) => String(item._id) === String(created._id)).status).toBe("APPROVED");
    const publicReviews = await listPublicReviews({ kind: "HOTEL", page: 1, limit: 10 });
    expect(publicReviews.items.map((item) => String(item._id))).toContain(String(created._id));
  });
});
