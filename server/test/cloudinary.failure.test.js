import sharp from "sharp";
import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ uploadStream: vi.fn(), destroy: vi.fn() }));
vi.mock("cloudinary", () => ({ v2: {
  config: vi.fn(),
  uploader: { upload_stream: mocks.uploadStream, destroy: mocks.destroy },
  api: { resource: vi.fn() },
  utils: { private_download_url: vi.fn() },
} }));

const { default: MediaAsset } = await import("../src/models/MediaAsset.js");
const { default: MediaCleanup } = await import("../src/models/MediaCleanup.js");
const { persistImageForOwner } = await import("../src/media/media.service.js");

afterEach(async () => {
  await MediaCleanup.deleteMany({}); await MediaAsset.deleteMany({});
  delete process.env.MEDIA_PROVIDER; delete process.env.CLOUDINARY_CLOUD_NAME; delete process.env.CLOUDINARY_API_KEY; delete process.env.CLOUDINARY_API_SECRET;
  mocks.uploadStream.mockReset(); mocks.destroy.mockReset();
});

describe("Cloudinary failure cleanup", () => {
  it("records a durable cleanup when a later variant fails and compensation fails", async () => {
    process.env.MEDIA_PROVIDER = "cloudinary"; process.env.CLOUDINARY_CLOUD_NAME = "test-cloud"; process.env.CLOUDINARY_API_KEY = "test-key"; process.env.CLOUDINARY_API_SECRET = "test-secret";
    mocks.uploadStream.mockImplementation((options, callback) => ({ end: () => options.public_id.endsWith("/display") ? callback(new Error("variant upload failed")) : callback(null, { public_id: options.public_id, resource_type: "image", format: "png", bytes: 10, width: 2, height: 2 }) }));
    mocks.destroy.mockImplementation((_id, _options, callback) => callback(new Error("cleanup unavailable")));
    const buffer = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 10, g: 20, b: 30 } } }).png().toBuffer();
    await expect(persistImageForOwner({ buffer, mimeType: "image/png", fileSize: buffer.length, createdBy: new mongoose.Types.ObjectId(), ownerType: "MaintenanceRequest", ownerId: new mongoose.Types.ObjectId(), purpose: "MAINTENANCE_PHOTO" })).rejects.toThrow("variant upload failed");
    const cleanup = await MediaCleanup.findOne({ provider: "CLOUDINARY" });
    expect(cleanup).toMatchObject({ status: "PENDING", attempts: 0 });
    expect(cleanup.objects).toHaveLength(1);
    expect(await MediaAsset.countDocuments({})).toBe(0);
  });
});
