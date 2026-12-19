import { afterEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import sharp from "sharp";
import request from "supertest";
import app from "../src/app.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import RefreshToken from "../src/models/RefreshToken.js";
import MediaAsset from "../src/models/MediaAsset.js";
import MediaReference from "../src/models/MediaReference.js";
import { generateAccessToken } from "../src/services/token.service.js";
import { hashPassword, comparePassword, updateAuthenticatedProfile, changeAuthenticatedPassword } from "../src/services/auth.service.js";
import { localProvider } from "../src/media/providers/local.provider.js";

const users = []; const roles = []; const assets = [];
const image = (color) => sharp({ create: { width: 80, height: 80, channels: 3, background: color } }).png().toBuffer();
const fixture = async () => {
  const role = await Role.create({ name: `PROFILE_TEST_${new mongoose.Types.ObjectId()}`, displayName: "Profile test", isActive: true }); roles.push(role._id);
  const user = await User.create({ firstName: "Guest", lastName: "Profile", email: `profile-${new mongoose.Types.ObjectId()}@example.test`, passwordHash: await hashPassword("OldPass1!"), role: "GUEST", roleRef: role._id, status: "ACTIVE", emailVerified: true }); users.push(user._id);
  const familyId = `profile-test-${user._id}`;
  await RefreshToken.create({ user: user._id, familyId, tokenHash: `profile-refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
  return { user, token: generateAccessToken(user, familyId) };
};

afterEach(async () => {
  const stored = await MediaAsset.find({ _id: { $in: assets } }).lean();
  await Promise.all(stored.flatMap((asset) => [asset.storageKey, ...(asset.variants || []).map((variant) => variant.storageKey)].filter(Boolean).map((storageKey) => localProvider.delete({ storageKey }))));
  await MediaReference.deleteMany({ ownerType: "User", ownerId: { $in: users } }); await MediaAsset.deleteMany({ _id: { $in: assets } }); await RefreshToken.deleteMany({ user: { $in: users } }); await User.deleteMany({ _id: { $in: users } }); await Role.deleteMany({ _id: { $in: roles } }); users.length = 0; roles.length = 0; assets.length = 0;
});

describe("authenticated guest profile management", () => {
  it("updates, replaces, removes profile media, and returns it from /me", async () => {
    const { user, token } = await fixture(); const first = await image({ r: 20, g: 80, b: 140 });
    const updated = await updateAuthenticatedProfile({ userId: user._id, data: { firstName: "Updated", lastName: "Guest", phone: "+251911000000" }, file: { buffer: first, mimeType: "image/png", fileSize: first.length } });
    const firstReference = await MediaReference.findOne({ ownerType: "User", ownerId: user._id, purpose: "PROFILE_IMAGE" }); assets.push(firstReference.mediaAsset); expect(updated).toMatchObject({ firstName: "Updated", profileImage: { assetId: firstReference.mediaAsset } });
    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`); expect(me.status).toBe(200); expect(me.body.data.user.profileImage.url).toContain("/api/auth/me/profile-image/"); const other = await fixture(); const denied = await request(app).get(`/api/auth/me/profile-image/${firstReference.mediaAsset}/DISPLAY`).set("Authorization", `Bearer ${other.token}`); expect(denied.status).toBe(404);
    const second = await image({ r: 180, g: 30, b: 40 }); await updateAuthenticatedProfile({ userId: user._id, data: {}, file: { buffer: second, mimeType: "image/png", fileSize: second.length } }); const secondReference = await MediaReference.findOne({ ownerType: "User", ownerId: user._id, purpose: "PROFILE_IMAGE" }); assets.push(secondReference.mediaAsset); expect(secondReference.mediaAsset.toString()).not.toBe(firstReference.mediaAsset.toString());
    await updateAuthenticatedProfile({ userId: user._id, data: { removeProfileImage: true } }); expect(await MediaReference.countDocuments({ ownerType: "User", ownerId: user._id, purpose: "PROFILE_IMAGE" })).toBe(0);
  });

  it("rejects malformed image content and protected profile fields", async () => {
    const { user, token } = await fixture(); await expect(updateAuthenticatedProfile({ userId: user._id, data: {}, file: { buffer: Buffer.from("not an image"), mimeType: "image/png", fileSize: 12 } })).rejects.toMatchObject({ statusCode: 400 });
    const response = await request(app).patch("/api/auth/me").set("Authorization", `Bearer ${token}`).send({ role: "MANAGER", tokenVersion: 99 }); expect(response.status).toBe(400); const stored = await User.findById(user._id).select("role tokenVersion"); expect(stored.role).toBe("GUEST"); expect(stored.tokenVersion).toBe(0);
  });

  it("accepts a multipart profile image through the authenticated endpoint", async () => {
    const { user, token } = await fixture(); const buffer = await image({ r: 40, g: 120, b: 80 });
    const response = await request(app).patch("/api/auth/me").set("Authorization", `Bearer ${token}`).field("firstName", "Uploaded").field("lastName", "Guest").field("phone", "+251911000001").attach("image", buffer, { filename: "profile.png", contentType: "image/png" });
    expect(response.status).toBe(200); expect(response.body.data.user.profileImage).toMatchObject({ assetId: expect.any(String), url: expect.stringContaining("/api/auth/me/profile-image/") }); const reference = await MediaReference.findOne({ ownerType: "User", ownerId: user._id, purpose: "PROFILE_IMAGE" }); assets.push(reference.mediaAsset);
  });

  it("changes the password, rejects the old password, and revokes sessions", async () => {
    const { user } = await fixture(); await expect(changeAuthenticatedPassword({ userId: user._id, currentPassword: "wrong", newPassword: "NewPass1!" })).rejects.toMatchObject({ statusCode: 400 }); await changeAuthenticatedPassword({ userId: user._id, currentPassword: "OldPass1!", newPassword: "NewPass1!" }); const stored = await User.findById(user._id).select("+passwordHash tokenVersion"); expect(await comparePassword("OldPass1!", stored.passwordHash)).toBe(false); expect(await comparePassword("NewPass1!", stored.passwordHash)).toBe(true); expect(stored.tokenVersion).toBe(1); expect(await RefreshToken.countDocuments({ user: user._id, revokedAt: null })).toBe(0);
  });
});
