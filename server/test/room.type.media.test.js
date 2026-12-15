import { afterEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import sharp from "sharp";
import User from "../src/models/User.js";
import RoomType from "../src/models/RoomType.js";
import MediaAsset from "../src/models/MediaAsset.js";
import MediaReference from "../src/models/MediaReference.js";
import { localProvider } from "../src/media/providers/local.provider.js";
import { addRoomTypeImage, listPublicRoomTypes, readRoomTypeImage, removeRoomTypeImage, createRoomType } from "../src/services/roomType.service.js";

const assets = [];
const image = (color) => sharp({ create: { width: 120, height: 90, channels: 3, background: color } }).png().toBuffer();

afterEach(async () => {
  const stored = await MediaAsset.find({ _id: { $in: assets } }).lean();
  await Promise.all(stored.flatMap((asset) => [asset.storageKey, ...(asset.variants || []).map((variant) => variant.storageKey)].filter(Boolean).map((storageKey) => localProvider.delete({ storageKey }))));
  await MediaReference.deleteMany({});
  await MediaAsset.deleteMany({});
  await RoomType.deleteMany({ code: /^MEDIA_/ });
  assets.length = 0;
});

describe("RoomType image persistence", () => {
  it("persists, replaces, serves, and removes the RoomType image", async () => {
    const user = await User.create({ firstName: "Media", lastName: "Manager", email: `roomtype-media-${new mongoose.Types.ObjectId()}@example.test`, passwordHash: "test", role: "MANAGER", emailVerified: true, status: "ACTIVE" });
    const roomType = await createRoomType({ name: "Media Room", code: `MEDIA_${new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase()}`, maxOccupancy: 2, basePrice: 100 });
    const firstBuffer = await image({ r: 30, g: 80, b: 140 });
    const first = await addRoomTypeImage({ roomTypeId: roomType._id, actorId: user._id, file: { buffer: firstBuffer, mimeType: "image/png", fileSize: firstBuffer.length } });
    const firstReference = await MediaReference.findOne({ ownerType: "RoomType", ownerId: roomType._id }).populate("mediaAsset");
    assets.push(firstReference.mediaAsset._id);
    expect(first.image.assetId.toString()).toBe(firstReference.mediaAsset._id.toString());
    expect((await listPublicRoomTypes()).find((entry) => entry.name === roomType.name).image.assetId.toString()).toBe(firstReference.mediaAsset._id.toString());
    await expect(readRoomTypeImage({ roomTypeId: roomType._id, assetId: firstReference.mediaAsset._id, variant: "DISPLAY", publicOnly: true })).resolves.toMatchObject({ variant: { mimeType: "image/webp" } });
    const secondBuffer = await image({ r: 180, g: 40, b: 40 });
    const second = await addRoomTypeImage({ roomTypeId: roomType._id, actorId: user._id, file: { buffer: secondBuffer, mimeType: "image/png", fileSize: secondBuffer.length } });
    const secondReference = await MediaReference.findOne({ ownerType: "RoomType", ownerId: roomType._id }).populate("mediaAsset");
    assets.push(secondReference.mediaAsset._id);
    expect(secondReference.mediaAsset._id.toString()).not.toBe(firstReference.mediaAsset._id.toString());
    await removeRoomTypeImage({ roomTypeId: roomType._id, assetId: secondReference.mediaAsset._id });
    expect(await MediaReference.countDocuments({ ownerType: "RoomType", ownerId: roomType._id })).toBe(0);
  });

  it("continues to expose a legacy embedded image until it is replaced or removed", async () => {
    const roomType = await createRoomType({ name: "Legacy Media Room", code: `LEGACY_${new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase()}`, maxOccupancy: 2, basePrice: 100 });
    roomType.image = { url: "https://res.cloudinary.com/example/image/upload/legacy-room.jpg", publicId: "legacy-room" };
    await roomType.save();

    const visible = (await listPublicRoomTypes()).find((entry) => entry.name === roomType.name);
    expect(visible.image).toMatchObject({ url: roomType.image.url, publicId: roomType.image.publicId });
  });
});
