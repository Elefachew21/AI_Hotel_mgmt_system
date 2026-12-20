import request from "supertest";
import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/media/cloudinaryImage.service.js", () => ({
  uploadCloudinaryImage: vi.fn(async ({ mimeType, folder }) => ({
    url: `https://media.example.test/${folder}/updated.png`,
    publicId: `${folder}/updated`,
    format: mimeType === "image/png" ? "png" : "jpg",
    width: 1,
    height: 1,
  })),
  deleteCloudinaryImage: vi.fn(async () => undefined),
  imageMetadata: ({ image } = {}) => image ? ({
    url: image.url,
    publicId: image.publicId,
    format: image.format || null,
    width: image.width || null,
    height: image.height || null,
  }) : null,
}));

import app from "../src/app.js";
import Facility from "../src/models/Facility.js";
import HotelService from "../src/models/HotelService.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import Role from "../src/models/Role.js";
import User from "../src/models/User.js";
import { generateAccessToken } from "../src/services/token.service.js";

const imageBuffer = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const id = () => new mongoose.Types.ObjectId().toString();

const createContentManager = async () => {
  const permission = await Permission.findOneAndUpdate(
    { key: "content:manage" },
    { $set: { key: "content:manage", name: "Manage content", module: "Test", description: "Manage content", isActive: true } },
    { upsert: true, new: true },
  );
  const role = await Role.create({ name: `CONTENT_MANAGER_${id()}`, displayName: "Content manager", permissions: [permission._id], isActive: true });
  const user = await User.create({
    firstName: "Content",
    lastName: "Manager",
    email: `content-${id()}@example.invalid`,
    passwordHash: "test-password-hash",
    role: role.name,
    roleRef: role._id,
    status: "ACTIVE",
    emailVerified: true,
  });
  const sessionId = `content-http-${user._id}`;
  await RefreshToken.create({ user: user._id, familyId: sessionId, tokenHash: `content-refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
  return generateAccessToken(user, sessionId);
};

const patchContent = ({ token, resource, itemId, withImage = false }) => {
  const requestBuilder = request(app)
    .patch(`/api/content/${resource}/${itemId}`)
    .set("Authorization", `Bearer ${token}`)
    .field("name", `Updated ${resource}`)
    .field("description", "Updated description")
    .field("category", "Updated category")
    .field("isActive", "true")
    .field("isPublished", "true")
    .field("displayOrder", "3");
  return withImage ? requestBuilder.attach("image", imageBuffer, { filename: "updated.png", contentType: "image/png" }) : requestBuilder;
};

describe("facilities and services HTTP content updates", () => {
  it("creates a facility and service through the existing POST workflow", async () => {
    const token = await createContentManager();
    for (const resource of ["facilities", "services"]) {
      const response = await request(app)
        .post(`/api/content/${resource}`)
        .set("Authorization", `Bearer ${token}`)
        .field("name", `Created ${resource}`)
        .field("isActive", "true")
        .field("isPublished", "false")
        .field("displayOrder", "0");
      expect(response.status).toBe(201);
      expect(response.body.data.item.name).toBe(`Created ${resource}`);
    }
  });

  it.each([
    ["facilities", Facility, false],
    ["facilities", Facility, true],
    ["services", HotelService, false],
    ["services", HotelService, true],
  ])("updates %s %s replacing its image", async (resource, Model, withImage) => {
    const token = await createContentManager();
    const item = await Model.create({
      name: `Original ${resource}`,
      description: "Original description",
      category: "Original category",
      isActive: true,
      isPublished: false,
      displayOrder: 1,
      ...(withImage ? { image: { url: "https://media.example.test/original.png", publicId: `original/${resource}`, format: "png", width: 1, height: 1 } } : {}),
    });

    const response = await patchContent({ token, resource, itemId: item._id.toString(), withImage });

    expect(response.status).toBe(200);
    expect(response.body.data.item).toMatchObject({ name: `Updated ${resource}`, description: "Updated description", category: "Updated category", isActive: true, isPublished: true, displayOrder: 3 });
    expect((await Model.findById(item._id)).name).toBe(`Updated ${resource}`);
    if (withImage) expect((await Model.findById(item._id)).image.publicId).toBe(`getheva/${resource}/updated`);
  });
});
