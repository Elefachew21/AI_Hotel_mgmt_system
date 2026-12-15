import request from "supertest";
import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ privateDownloadUrl: vi.fn() }));
vi.mock("cloudinary", () => ({ v2: {
  config: vi.fn(),
  uploader: { upload_stream: vi.fn(), destroy: vi.fn() },
  api: { resource: vi.fn() },
  utils: { private_download_url: mocks.privateDownloadUrl },
} }));

const { default: app } = await import("../src/app.js");
const { default: User } = await import("../src/models/User.js");
const { default: Role } = await import("../src/models/Role.js");
const { default: Permission } = await import("../src/models/Permission.js");
const { default: RefreshToken } = await import("../src/models/RefreshToken.js");
const { default: MaintenanceRequest } = await import("../src/models/MaintenanceRequest.js");
const { default: MediaAsset } = await import("../src/models/MediaAsset.js");
const { default: MediaReference } = await import("../src/models/MediaReference.js");
const { generateAccessToken } = await import("../src/services/token.service.js");

afterEach(async () => {
  await MediaReference.deleteMany({}); await MediaAsset.deleteMany({}); await MaintenanceRequest.deleteMany({}); await RefreshToken.deleteMany({}); await User.deleteMany({ email: /cloudinary-route/ }); await Role.deleteMany({ name: /CLOUDINARY_ROUTE/ });
  delete process.env.MEDIA_PROVIDER; delete process.env.CLOUDINARY_CLOUD_NAME; delete process.env.CLOUDINARY_API_KEY; delete process.env.CLOUDINARY_API_SECRET;
  mocks.privateDownloadUrl.mockReset(); vi.unstubAllGlobals();
});

describe("Cloudinary Maintenance retrieval", () => {
  it("uses recorded Cloudinary metadata only after Maintenance authorization", async () => {
    process.env.MEDIA_PROVIDER = "cloudinary"; process.env.CLOUDINARY_CLOUD_NAME = "test-cloud"; process.env.CLOUDINARY_API_KEY = "test-key"; process.env.CLOUDINARY_API_SECRET = "test-secret";
    const permission = await Permission.create({ key: "maintenance:read", name: "maintenance:read", module: "Maintenance", description: "test", isActive: true });
    const role = await Role.create({ name: "CLOUDINARY_ROUTE", displayName: "Cloudinary Route", permissions: [permission._id], isActive: true });
    const user = await User.create({ firstName: "Cloud", lastName: "Route", email: `cloudinary-route-${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test", role: role.name, roleRef: role._id, status: "ACTIVE", emailVerified: true });
    const familyId = `cloudinary-route-${user._id}`;
    await RefreshToken.create({ user: user._id, familyId, tokenHash: `cloudinary-route-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
    const asset = await MediaAsset.create({ mediaType: "IMAGE", mimeType: "image/jpeg", fileSize: 3, contentHash: "c".repeat(64), provider: "CLOUDINARY", providerAssetId: "test-folder/hash/original", providerResourceType: "image", processingStatus: "STORED", variants: [{ purpose: "ORIGINAL", providerAssetId: "test-folder/hash/original", providerResourceType: "image", mimeType: "image/jpeg", fileSize: 3, width: 1, height: 1 }, { purpose: "DISPLAY", providerAssetId: "test-folder/hash/display", providerResourceType: "image", mimeType: "image/webp", fileSize: 3, width: 1, height: 1 }, { purpose: "THUMBNAIL", providerAssetId: "test-folder/hash/thumbnail", providerResourceType: "image", mimeType: "image/webp", fileSize: 3, width: 1, height: 1 }], createdBy: user._id });
    const maintenance = await MaintenanceRequest.create({ requestNumber: `MR-CLOUD-${new mongoose.Types.ObjectId()}`, locationType: "KITCHEN", locationName: "Main Kitchen", reportedBy: user._id, category: "ELECTRICAL", severity: "MINOR", photos: [{ mediaAsset: asset._id, storageKey: "c".repeat(64) + ".jpg", mimeType: "image/jpeg", size: 3, contentHash: "c".repeat(64) }] });
    await MediaReference.create({ mediaAsset: asset._id, ownerType: "MaintenanceRequest", ownerId: maintenance._id, purpose: "MAINTENANCE_PHOTO" });
    mocks.privateDownloadUrl.mockReturnValue("https://signed.example.invalid/private"); vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => Uint8Array.from([9, 8, 7]).buffer }));
    const response = await request(app).get(`/api/maintenance/${maintenance._id}/photos/${"c".repeat(64)}.jpg/DISPLAY`).set("Authorization", `Bearer ${generateAccessToken(user, familyId)}`);
    expect(response.status).toBe(200); expect(response.headers["content-type"]).toMatch(/^image\/webp/); expect(Buffer.from(response.body)).toEqual(Buffer.from([9, 8, 7]));
  });
});
