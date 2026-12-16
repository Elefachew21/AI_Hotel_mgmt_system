import { beforeEach, describe, expect, it } from "vitest";
import RestaurantTable from "../src/models/RestaurantTable.js";
import RestaurantTableReservation from "../src/models/RestaurantTableReservation.js";
import { createRestaurantTableReservation, listRestaurantTableReservations, updateRestaurantTableReservation } from "../src/services/restaurantTableReservation.service.js";

beforeEach(async () => {
  await RestaurantTableReservation.deleteMany({});
  await RestaurantTable.deleteMany({});
});

describe("restaurant table reservations", () => {
  it("creates an independent reservation without a hotel booking", async () => {
    await RestaurantTable.create({ tableNumber: "R1", capacity: 4, publicToken: "r".repeat(32) });
    const reservation = await createRestaurantTableReservation({ reservationDate: "2099-06-15", reservationTime: "19:00", partySize: 2, guestName: "Test Guest", guestEmail: "guest@example.com", guestPhone: "0911000000" });
    expect(reservation).toMatchObject({ reservationNumber: expect.any(String), status: "PENDING", guestName: "Test Guest" });
    expect(await listRestaurantTableReservations({ status: "PENDING" })).toHaveLength(1);
  });

  it("prevents overlapping reservations and supports staff confirmation", async () => {
    await RestaurantTable.create({ tableNumber: "R1", capacity: 4, publicToken: "s".repeat(32) });
    const first = await createRestaurantTableReservation({ reservationDate: "2099-06-16", reservationTime: "19:00", partySize: 2, guestName: "First Guest", guestEmail: "first@example.com", guestPhone: "0911000001" });
    await expect(createRestaurantTableReservation({ reservationDate: "2099-06-16", reservationTime: "19:00", partySize: 2, guestName: "Second Guest", guestEmail: "second@example.com", guestPhone: "0911000002" })).rejects.toMatchObject({ statusCode: 409 });
    const stored = await RestaurantTableReservation.findOne({ reservationNumber: first.reservationNumber });
    const confirmed = await updateRestaurantTableReservation({ id: stored._id, actor: { id: "507f1f77bcf86cd799439011" }, status: "CONFIRMED" });
    expect(confirmed.status).toBe("CONFIRMED");
  });
});
