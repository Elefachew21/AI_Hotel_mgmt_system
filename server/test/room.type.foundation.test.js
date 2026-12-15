import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import BedType from "../src/models/BedType.js";
import Room from "../src/models/Room.js";
import RoomType from "../src/models/RoomType.js";
import { createBedType, createRoomType, listPublicRoomTypes, updateRoomTypeStatus } from "../src/services/roomType.service.js";
import { createRoom, getRoomsByID } from "../src/services/room.service.js";
import { migrateRoomTypes } from "../src/migrations/003_backfill_room_types.js";

const suffix = () => new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase();

describe("dynamic RoomType and BedType foundation", () => {
  it("validates reusable bed configurations and duplicate codes", async () => {
    const code = `KING_${suffix()}`;
    const bedType = await createBedType({ name: "King bed", code });
    const roomType = await createRoomType({ name: "Deluxe", code: `DELUXE_${suffix()}`, maxOccupancy: 3, basePrice: 250, bedConfiguration: [{ bedType: bedType._id, quantity: 1 }] });
    expect(roomType.bedConfiguration[0].bedType.code).toBe(code);
    await expect(createBedType({ name: "Duplicate", code })).rejects.toMatchObject({ statusCode: 409 });
    await bedType.updateOne({ isActive: false });
    await expect(createRoomType({ name: "Invalid", code: `INVALID_${suffix()}`, maxOccupancy: 2, basePrice: 100, bedConfiguration: [{ bedType: bedType._id, quantity: 1 }] })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("derives legacy room fields, populates the reference, and preserves rooms on deactivation", async () => {
    const roomType = await createRoomType({ name: "Family", code: `FAMILY_${suffix()}`, maxOccupancy: 5, basePrice: 400 });
    const room = await createRoom({ roomNumber: `RT-${suffix()}`, roomTypeRef: roomType._id, floor: 2 });
    expect(room.roomType).toBe("Family");
    expect(room.capacity).toBe(5);
    expect(room.pricePerNight).toBe(400);
    expect((await getRoomsByID(room._id)).roomTypeRef.code).toBe(roomType.code);
    await updateRoomTypeStatus(roomType._id, false);
    expect(await Room.exists({ _id: room._id })).toBeTruthy();
    await expect(createRoom({ roomNumber: `INACTIVE-${suffix()}`, roomTypeRef: roomType._id, floor: 1 })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("backfills legacy room type values idempotently without guessing beds", async () => {
    const legacy = `Legacy ${suffix()}`;
    const room = await Room.create({ roomNumber: `LEGACY-${suffix()}`, roomType: legacy, floor: 1, capacity: 2, pricePerNight: 100 });
    const first = await migrateRoomTypes();
    const second = await migrateRoomTypes();
    expect(first.linked).toBeGreaterThanOrEqual(1);
    expect(second.created).toBe(0);
    expect((await Room.findById(room._id)).roomTypeRef).toBeTruthy();
    expect((await RoomType.findOne({ name: legacy })).bedConfiguration).toHaveLength(0);
  });

  it("returns only active room types through the public-safe projection", async () => {
    const active = await createRoomType({ name: "Public Deluxe", code: `PUBLIC_${suffix()}`, description: "A public description", maxOccupancy: 2, basePrice: 999 });
    const inactive = await createRoomType({ name: "Private Draft", code: `DRAFT_${suffix()}`, maxOccupancy: 2, basePrice: 999 });
    await updateRoomTypeStatus(inactive._id, false);
    const publicTypes = await listPublicRoomTypes();
    const visible = publicTypes.find((roomType) => roomType.name === active.name);
    expect(visible).toMatchObject({ name: active.name, description: "A public description", maxOccupancy: 2 });
    // Public room-type consumers use the stable identifier to select a room.
    expect(visible._id.toString()).toBe(active._id.toString());
    expect(visible).not.toHaveProperty("basePrice");
    expect(publicTypes.some((roomType) => roomType.name === inactive.name)).toBe(false);
  });
});
