import { afterEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import path from "node:path";
import sharp from "sharp";
import mongoose from "mongoose";
import MediaAsset from "../src/models/MediaAsset.js";
import MediaReference from "../src/models/MediaReference.js";
import MediaCleanup from "../src/models/MediaCleanup.js";
import User from "../src/models/User.js";
import { localProvider } from "../src/media/providers/local.provider.js";
import { persistImageForOwner, deleteMediaAsset, retryMediaCleanup } from "../src/media/media.service.js";
import { readMediaAsset } from "../src/media/delivery/media.delivery.service.js";
import MenuItem from "../src/models/MenuItem.js";
import { createMenuItem, getAvailableMenuItems, updateMenuItem, readMenuItemImage } from "../src/services/menuItem.service.js";
import Room from "../src/models/Room.js";
import { createRoom, addRoomImages, readRoomImage, removeRoomImage } from "../src/services/room.service.js";

const image = async (suffix = "", background = { r: 20, g: 80, b: 140 }) => sharp({ create: { width: 640, height: 480, channels: 3, background } }).png({ compressionLevel: 0 }).toBuffer();
const user = () => User.create({ firstName: "Media", lastName: "Tester", email: `media-${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test", role: "GUEST", emailVerified: true, status: "ACTIVE" });
const testStorageKeys = new Set();

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([...testStorageKeys].map((storageKey) => localProvider.delete({ storageKey })));
  testStorageKeys.clear();
  await MediaReference.deleteMany({});
  await MediaAsset.deleteMany({});
  await MenuItem.deleteMany({});
  await Room.deleteMany({});
});

describe("reusable local media foundation", () => {
  it("uploads, reads, reports metadata, and deletes through the local provider", async () => {
    const buffer = await image("provider");
    const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
    const storageKey = `${contentHash}.jpg`;
    testStorageKeys.add(storageKey);
    const uploaded = await localProvider.upload({ buffer, storageKey });
    expect(uploaded.storageKey).toBe(storageKey);
    expect((await localProvider.read({ storageKey })).equals(buffer)).toBe(true);
    expect((await localProvider.getMetadata({ storageKey })).size).toBe(buffer.length);
    const repositoryRoot = path.resolve(process.cwd(), "..");
    const script = `import { localProvider } from './server/src/media/providers/local.provider.js'; localProvider.read({ storageKey: '${storageKey}' }).then((value) => console.log(value.length)).catch((error) => { console.error(error.message); process.exit(1); });`;
    const rootReadLength = await new Promise((resolve, reject) => execFile(process.execPath, ["--input-type=module", "-e", script], { cwd: repositoryRoot }, (error, stdout, stderr) => error ? reject(new Error(stderr || error.message)) : resolve(Number(stdout.trim()))));
    expect(rootReadLength).toBe(buffer.length);
    await localProvider.delete({ storageKey });
    await expect(localProvider.read({ storageKey })).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects traversal and malformed storage keys", async () => {
    await expect(localProvider.read({ storageKey: "../secret.jpg" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(localProvider.delete({ storageKey: "not-a-storage-key" })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("allows multiple Cloudinary assets with null local storage keys", async () => {
    const creator = await user();
    const documents = ["cloudinary-one", "cloudinary-two"].map((value) => ({
      mediaType: "IMAGE",
      mimeType: "image/png",
      fileSize: 1,
      contentHash: crypto.createHash("sha256").update(value).digest("hex"),
      provider: "CLOUDINARY",
      storageKey: null,
      providerAssetId: `getheva/test/${value}`,
      providerResourceType: "image",
      processingStatus: "STORED",
      createdBy: creator._id,
      variants: [],
    }));
    const created = await MediaAsset.create(documents);
    expect(created).toHaveLength(2);
  });

  it("persists one asset and an owner-scoped reference", async () => {
    const creator = await user();
    const ownerId = new mongoose.Types.ObjectId();
    const buffer = await image("persist");
    const result = await persistImageForOwner({ buffer, mimeType: "image/jpeg", fileSize: buffer.length, createdBy: creator._id, ownerType: "MaintenanceRequest", ownerId, purpose: "MAINTENANCE_PHOTO" });
    testStorageKeys.add(result.asset.storageKey);
    expect(result.asset.mediaType).toBe("IMAGE");
    expect(result.asset.processingStatus).toBe("STORED");
    expect(result.asset.variants).toHaveLength(3);
    expect(result.asset.variants.map((variant) => variant.purpose)).toEqual(["ORIGINAL", "DISPLAY", "THUMBNAIL"]);
    expect(await MediaAsset.countDocuments({ _id: result.asset._id })).toBe(1);
    expect(await MediaReference.countDocuments({ mediaAsset: result.asset._id, ownerId })).toBe(1);
  });

  it("preserves the original and produces WebP derivatives without metadata", async () => {
    const creator = await user();
    const buffer = await image("variants");
    const result = await persistImageForOwner({ buffer, mimeType: "image/png", fileSize: buffer.length, createdBy: creator._id, ownerType: "MaintenanceRequest", ownerId: new mongoose.Types.ObjectId(), purpose: "MAINTENANCE_PHOTO" });
    testStorageKeys.add(result.asset.storageKey);
    for (const variant of result.asset.variants || []) testStorageKeys.add(variant.storageKey);
    const original = await readMediaAsset(result.asset._id, "ORIGINAL");
    const display = await readMediaAsset(result.asset._id, "DISPLAY");
    const thumbnail = await readMediaAsset(result.asset._id, "THUMBNAIL");
    expect(original.buffer.equals(buffer)).toBe(true);
    expect(display.variant.mimeType).toBe("image/webp");
    expect(thumbnail.variant.mimeType).toBe("image/webp");
    const displayInfo = await sharp(display.buffer).metadata();
    const thumbnailInfo = await sharp(thumbnail.buffer).metadata();
    expect(displayInfo.format).toBe("webp");
    expect(thumbnailInfo.format).toBe("webp");
    expect(displayInfo.width).toBeLessThanOrEqual(2048);
    expect(displayInfo.height).toBeLessThanOrEqual(2048);
    expect(thumbnailInfo.width).toBeLessThanOrEqual(320);
    expect(thumbnailInfo.height).toBeLessThanOrEqual(320);
    expect(displayInfo.exif).toBeUndefined();
    expect(thumbnailInfo.exif).toBeUndefined();
  });

  it("rejects malformed image content before creating an asset", async () => {
    const creator = await user();
    await expect(persistImageForOwner({ buffer: Buffer.from([0xff, 0xd8, 0xff]), mimeType: "image/jpeg", fileSize: 3, createdBy: creator._id, ownerType: "MaintenanceRequest", ownerId: new mongoose.Types.ObjectId(), purpose: "MAINTENANCE_PHOTO" })).rejects.toMatchObject({ statusCode: 400 });
    expect(await MediaAsset.countDocuments({})).toBe(0);
  });

  it("deduplicates concurrent identical content while creating separate references", async () => {
    const creator = await user();
    const buffer = await image("concurrent");
    const results = await Promise.all([
      persistImageForOwner({ buffer, mimeType: "image/jpeg", fileSize: buffer.length, createdBy: creator._id, ownerType: "MaintenanceRequest", ownerId: new mongoose.Types.ObjectId(), purpose: "MAINTENANCE_PHOTO" }),
      persistImageForOwner({ buffer, mimeType: "image/jpeg", fileSize: buffer.length, createdBy: creator._id, ownerType: "MaintenanceRequest", ownerId: new mongoose.Types.ObjectId(), purpose: "MAINTENANCE_PHOTO" }),
    ]);
    testStorageKeys.add(results[0].asset.storageKey);
    expect(results[0].asset._id.toString()).toBe(results[1].asset._id.toString());
    expect(await MediaAsset.countDocuments({ contentHash: results[0].asset.contentHash })).toBe(1);
    expect(await MediaReference.countDocuments({ mediaAsset: results[0].asset._id })).toBe(2);
  });

  it("refuses deletion while an asset is referenced", async () => {
    const creator = await user();
    const buffer = await image("shared");
    const result = await persistImageForOwner({ buffer, mimeType: "image/jpeg", fileSize: buffer.length, createdBy: creator._id, ownerType: "MaintenanceRequest", ownerId: new mongoose.Types.ObjectId(), purpose: "MAINTENANCE_PHOTO" });
    testStorageKeys.add(result.asset.storageKey);
    await expect(deleteMediaAsset(result.asset._id)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("retries durable provider cleanup records explicitly", async () => {
    const cleanup = await MediaCleanup.create({ provider: "LOCAL", objects: [{ providerAssetId: `${"b".repeat(64)}.jpg`, storageKey: `${"b".repeat(64)}.jpg` }] });
    const completed = await retryMediaCleanup(cleanup._id);
    expect(completed.status).toBe("COMPLETED");
    expect(completed.attempts).toBe(1);
  });

  it("stores, replaces, removes, and serves a Menu Item image through shared media", async () => {
    const creator = await user();
    const buffer = await image("menu");
    const item = await createMenuItem({
      actor: { id: creator._id },
      name: "Menu image test",
      category: "TEST",
      price: 10,
      file: { buffer, mimeType: "image/png", fileSize: buffer.length },
    });
    const reference = await MediaReference.findOne({ ownerType: "MenuItem", ownerId: item._id }).populate("mediaAsset");
    expect(reference).not.toBeNull();
    const persistedItem = await MenuItem.findById(item._id).lean();
    expect(persistedItem.image).toMatchObject({ url: expect.any(String), publicId: expect.any(String) });
    for (const variant of reference.mediaAsset.variants) testStorageKeys.add(variant.storageKey);
    testStorageKeys.add(reference.mediaAsset.storageKey);
    const served = await readMenuItemImage({ menuItemId: item._id, assetId: reference.mediaAsset._id, variant: "DISPLAY", publicOnly: true });
    expect(served.variant.mimeType).toBe("image/webp");

    const replacement = await image("menu-replacement", { r: 160, g: 40, b: 40 });
    await updateMenuItem(item._id, { name: "Updated menu image" }, { actor: { id: creator._id }, file: { buffer: replacement, mimeType: "image/png", fileSize: replacement.length } });
    expect(await MediaReference.countDocuments({ ownerType: "MenuItem", ownerId: item._id })).toBe(1);
    const current = await MediaReference.findOne({ ownerType: "MenuItem", ownerId: item._id }).populate("mediaAsset");
    testStorageKeys.add(current.mediaAsset.storageKey);
    for (const variant of current.mediaAsset.variants) testStorageKeys.add(variant.storageKey);

    await updateMenuItem(item._id, { removeImage: true }, { actor: { id: creator._id } });
    expect(await MediaReference.countDocuments({ ownerType: "MenuItem", ownerId: item._id })).toBe(0);
  });

  it("preserves the existing Menu Item when image replacement fails", async () => {
    const creator = await user();
    const original = await image("menu-original");
    const item = await createMenuItem({
      actor: { id: creator._id },
      name: "Original menu item",
      category: "TEST",
      price: 10,
      file: { buffer: original, mimeType: "image/png", fileSize: original.length },
    });
    const before = await MediaReference.findOne({ ownerType: "MenuItem", ownerId: item._id }).populate("mediaAsset");
    for (const variant of before.mediaAsset.variants) testStorageKeys.add(variant.storageKey);
    testStorageKeys.add(before.mediaAsset.storageKey);

    vi.spyOn(localProvider, "upload").mockRejectedValueOnce(Object.assign(new Error("provider unavailable"), { statusCode: 502 }));

    const replacement = await image("menu-failure", { r: 180, g: 30, b: 30 });
    await expect(updateMenuItem(item._id, { name: "Should not persist" }, { actor: { id: creator._id }, file: { buffer: replacement, mimeType: "image/png", fileSize: replacement.length } }))
      .rejects.toMatchObject({ statusCode: 502, message: "Menu item image upload failed. The existing image and menu details were preserved." });

    const unchanged = await MenuItem.findById(item._id).lean();
    expect(unchanged.name).toBe("Original menu item");
    expect(await MediaReference.countDocuments({ ownerType: "MenuItem", ownerId: item._id, mediaAsset: before.mediaAsset._id })).toBe(1);
    expect(await MediaReference.countDocuments({ ownerType: "MenuItem", ownerId: item._id })).toBe(1);
  });

  it("keeps legacy embedded Menu Item image metadata visible when no shared reference exists", async () => {
    const item = await MenuItem.create({ name: "Legacy menu image", category: "TEST", price: 10, image: { url: "https://res.cloudinary.com/example/image/upload/legacy-menu.jpg", publicId: "legacy-menu" } });
    const listed = await getAvailableMenuItems();
    expect(listed.find((entry) => String(entry._id) === String(item._id)).image).toMatchObject({ url: item.image.url, publicId: item.image.publicId });
  });

  it("creates Rooms with multiple shared-media images and supports add, retrieve, and remove", async () => {
    const creator = await user();
    const first = await image("room-one");
    const second = await image("room-two", { r: 30, g: 150, b: 50 });
    const room = await createRoom({ roomNumber: `MEDIA-${new mongoose.Types.ObjectId()}`, roomType: "DELUXE", floor: 2, capacity: 2, pricePerNight: 120 }, { actorId: creator._id, files: [{ buffer: first, mimeType: "image/png", fileSize: first.length }, { buffer: second, mimeType: "image/png", fileSize: second.length }] });
    expect(room.images).toHaveLength(2);
    const firstAsset = room.images[0].assetId;
    const served = await readRoomImage({ roomId: room._id, assetId: firstAsset, variant: "THUMBNAIL" });
    expect(served.variant.mimeType).toBe("image/webp");

    const third = await image("room-three", { r: 40, g: 60, b: 180 });
    const expanded = await addRoomImages({ roomId: room._id, actorId: creator._id, files: [{ buffer: third, mimeType: "image/png", fileSize: third.length }] });
    expect(expanded.images).toHaveLength(3);
    await removeRoomImage({ roomId: room._id, assetId: firstAsset });
    expect(await MediaReference.countDocuments({ ownerType: "Room", ownerId: room._id })).toBe(2);
  });
});
