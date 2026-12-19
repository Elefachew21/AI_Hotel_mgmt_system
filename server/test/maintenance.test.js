import request from "supertest";
import http from "node:http";
import { io as createClient } from "socket.io-client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app.js";
import mongoose from "mongoose";
import Room from "../src/models/Room.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import MaintenanceRequest from "../src/models/MaintenanceRequest.js";
import MediaAsset from "../src/models/MediaAsset.js";
import MediaReference from "../src/models/MediaReference.js";
import { generateAccessToken } from "../src/services/token.service.js";
import fs from "node:fs/promises";
import { maintenanceStoragePath } from "../src/middleware/maintenanceUpload.js";
import { initializeSocket } from "../src/config/socket.js";
import { assignMaintenanceRequest, cancelMaintenanceRequest, completeMaintenanceRequest, createMaintenanceRequest, decideMaintenance, startMaintenanceRequest } from "../src/services/maintenance.service.js";
import sharp from "sharp";

const permission = async (key) => Permission.findOneAndUpdate({ key }, { $set: { key, name: key, module: "Maintenance", description: key, isActive: true } }, { upsert: true, new: true });
const role = async (name, keys, systemName = false) => {
  const permissions = [];
  for (const key of keys) permissions.push((await permission(key))._id);
  if (systemName) {
    return Role.findOneAndUpdate(
      { name },
      { $set: { displayName: name, permissions, isActive: true }, $setOnInsert: { name } },
      { upsert: true, new: true },
    );
  }
  return Role.create({ name: `${name}_${new mongoose.Types.ObjectId()}`, displayName: name, permissions, isActive: true });
};
const user = async (label, roleDoc) => User.create({ firstName: label, lastName: "Test", email: `${label}-${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test", role: roleDoc.name, roleRef: roleDoc._id, status: "ACTIVE", emailVerified: true });
const room = async (status = "AVAILABLE") => Room.create({ roomNumber: `M-${new mongoose.Types.ObjectId().toString().slice(-6)}`, roomType: "STANDARD", floor: 1, capacity: 2, pricePerNight: 100, status, isActive: true });
const actor = (u, roleName) => ({
  id: u._id.toString(),
  role: roleName,
  roleRef: {
    name: roleName,
    isActive: true,
    permissions: [
      "maintenance:create",
      "maintenance:read",
      "maintenance:assign",
      "maintenance:start",
      "maintenance:complete",
      "maintenance:work",
      "maintenance:cancel",
      "maintenance:management-decision",
    ].map((key) => ({ key, isActive: true })),
  },
});
let httpServer; let io; let serverUrl;

const socketToken = async (roleName, existingRole = null) => {
  const roleDoc = existingRole || await role(roleName, []);
  const socketUser = await user(`socket-${roleName}`, roleDoc); const familyId = `maintenance-socket-${socketUser._id}`;
  await RefreshToken.create({ user: socketUser._id, familyId, tokenHash: `socket-${socketUser._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
  return { user: socketUser, token: generateAccessToken(socketUser, familyId) };
};
const connectSocket = (token) => new Promise((resolve, reject) => { const socket = createClient(serverUrl, { auth: { token }, reconnection: false }); socket.once("connect", () => resolve(socket)); socket.once("connect_error", reject); });

beforeAll(async () => { httpServer = http.createServer(); io = initializeSocket(httpServer); await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve)); serverUrl = `http://127.0.0.1:${httpServer.address().port}`; });
afterAll(async () => { io?.close(); await new Promise((resolve) => httpServer.close(resolve)); });
beforeEach(async () => { await MaintenanceRequest.deleteMany({}); await Room.deleteMany({ roomNumber: /^M-/ }); });

describe("maintenance MVP", () => {
  it("keeps MINOR defects from changing room availability", async () => {
    const reporterRole = await role("HOUSEKEEPER", ["maintenance:create", "maintenance:read"]);
    const reporter = await user("housekeeper", reporterRole); const testRoom = await room();
    const result = await createMaintenanceRequest({ actor: actor(reporter, "HOUSEKEEPER"), roomId: testRoom._id, category: "TELEVISION", severity: "MINOR", description: "Remote missing" });
    expect(result.status).toBe("REPORTED"); expect(result.requiresManagementReview).toBe(false); expect((await Room.findById(testRoom._id)).status).toBe("AVAILABLE");
  });

  it("protects an eligible room for a CRITICAL defect and rejects a second owner", async () => {
    const reporterRole = await role("RECEPTIONIST", ["maintenance:create"]); const reporter = await user("reception", reporterRole); const testRoom = await room();
    const first = await createMaintenanceRequest({ actor: actor(reporter, "RECEPTIONIST"), roomId: testRoom._id, category: "ELECTRICAL", severity: "CRITICAL" });
    expect(await Room.findById(testRoom._id)).toMatchObject({ status: "OUT_OF_SERVICE", maintenanceRequest: first._id });
    await expect(createMaintenanceRequest({ actor: actor(reporter, "RECEPTIONIST"), roomId: testRoom._id, category: "OTHER", severity: "MINOR" })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("requires management review for MAJOR defects and restores DIRTY after repair", async () => {
    const managerRole = await role("MANAGER", ["maintenance:create", "maintenance:management-decision"], true); const techRole = await role("MAINTENANCE_TECHNICIAN", ["maintenance:start", "maintenance:complete", "maintenance:work"], true);
    const manager = await user("manager", managerRole); const technician = await user("technician", techRole); const testRoom = await room("DIRTY");
    const created = await createMaintenanceRequest({ actor: actor(manager, "MANAGER"), roomId: testRoom._id, category: "PLUMBING", severity: "MAJOR" });
    await expect(startMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: created._id })).rejects.toMatchObject({ statusCode: 409 });
    const decided = await decideMaintenance({ actor: actor(manager, "MANAGER"), id: created._id, decision: "TAKE_OUT_OF_SERVICE", reason: "Repair required" });
    const assigned = await assignMaintenanceRequest({ actor: actor(manager, "MANAGER"), id: decided._id, assignedTo: technician._id });
    const started = await startMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: assigned._id });
    expect(started.status).toBe("IN_PROGRESS"); const completed = await completeMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: started._id, resolutionNotes: "Fixed" });
    expect(completed.status).toBe("COMPLETED"); expect((await Room.findById(testRoom._id)).status).toBe("DIRTY");
  });

  it("keeps CRITICAL review gates and technician assignment ownership intact", async () => {
    const managerRole = await role("MANAGER", ["maintenance:create", "maintenance:assign"], true);
    const technicianRole = await role("MAINTENANCE_TECHNICIAN", ["maintenance:start", "maintenance:complete", "maintenance:work"], true);
    const manager = await user("gate-manager", managerRole);
    const assignedTechnician = await user("assigned-technician", technicianRole);
    const otherTechnician = await user("other-technician", technicianRole);
    const workerActor = (u) => ({
      ...actor(u, "MAINTENANCE_TECHNICIAN"),
      roleRef: {
        ...actor(u, "MAINTENANCE_TECHNICIAN").roleRef,
        permissions: ["maintenance:start", "maintenance:complete", "maintenance:work"].map((key) => ({ key, isActive: true })),
      },
    });

    const minorRoom = await room();
    const minor = await createMaintenanceRequest({ actor: actor(manager, "MANAGER"), roomId: minorRoom._id, category: "OTHER", severity: "MINOR", description: "Assigned work" });
    const assigned = await assignMaintenanceRequest({ actor: actor(manager, "MANAGER"), id: minor._id, assignedTo: assignedTechnician._id });
    await expect(startMaintenanceRequest({ actor: workerActor(otherTechnician), id: assigned._id })).rejects.toMatchObject({ statusCode: 403 });

    const testRoom = await room();
    const critical = await createMaintenanceRequest({ actor: actor(manager, "MANAGER"), roomId: testRoom._id, category: "ELECTRICAL", severity: "CRITICAL" });
    const assignedCritical = await assignMaintenanceRequest({ actor: actor(manager, "MANAGER"), id: critical._id, assignedTo: assignedTechnician._id });
    await expect(startMaintenanceRequest({ actor: workerActor(assignedTechnician), id: assignedCritical._id })).rejects.toMatchObject({ statusCode: 409 });
  });

  it("preserves manager cancellation for an unstarted request", async () => {
    const managerRole = await role("MANAGER", ["maintenance:create", "maintenance:cancel"], true);
    const manager = await user("cancel-manager", managerRole);
    const testRoom = await room();
    const created = await createMaintenanceRequest({ actor: actor(manager, "MANAGER"), roomId: testRoom._id, category: "HVAC", severity: "MINOR", description: "Cancel test" });
    const cancelled = await cancelMaintenanceRequest({ actor: actor(manager, "MANAGER"), id: created._id });
    expect(cancelled.status).toBe("CANCELLED");
    expect((await Room.findById(testRoom._id)).maintenanceRequest).toBeNull();
  });

  it("supports an authenticated HTTP report and replays an idempotent duplicate", async () => {
    const reportRole = await role("RECEPTIONIST", ["maintenance:create", "maintenance:read"], true); const reporter = await user("http-reporter", reportRole); const testRoom = await room();
    const familyId = `maintenance-${reporter._id}`; await RefreshToken.create({ user: reporter._id, familyId, tokenHash: `test-${reporter._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
    const token = generateAccessToken(reporter, familyId);
    const body = { room: testRoom._id.toString(), category: "HVAC", severity: "MINOR", description: "Test" };
    const first = await request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", "maintenance-http-1").send(body);
    const second = await request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", "maintenance-http-1").send(body);
    expect(first.status).toBe(200); expect(second.status).toBe(200); expect(second.body).toEqual(first.body); expect(await MaintenanceRequest.countDocuments({ room: testRoom._id })).toBe(1);
  });

  it("validates multipart photo signatures instead of trusting MIME type", async () => {
    const reportRole = await Role.findOne({ name: "RECEPTIONIST" }) || await role("RECEPTIONIST", ["maintenance:create"], true); const reporter = await user("photo-reporter", reportRole); const testRoom = await room();
    const familyId = `maintenance-photo-${reporter._id}`; await RefreshToken.create({ user: reporter._id, familyId, tokenHash: `photo-${reporter._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
    const token = generateAccessToken(reporter, familyId);
    const validJpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 255, g: 0, b: 0 } } }).jpeg().toBuffer();
    const accepted = await request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", "maintenance-photo-valid").field("room", testRoom._id.toString()).field("category", "OTHER").field("severity", "MINOR").attach("photos", validJpeg, { filename: "evidence.jpg", contentType: "image/jpeg" });
    expect(accepted.status).toBe(200); expect(accepted.body.data.maintenanceRequest.photos).toHaveLength(1);
    const photoKey = accepted.body.data.maintenanceRequest.photos[0].storageKey;
    const retrieved = await request(app).get(`/api/maintenance/${accepted.body.data.maintenanceRequest._id}/photos/${photoKey}`).set("Authorization", `Bearer ${token}`);
    expect(retrieved.status).toBe(200); expect(retrieved.headers["content-type"]).toMatch(/^image\/jpeg/); expect(Buffer.from(retrieved.body).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const embeddedId = accepted.body.data.maintenanceRequest.photos[0]._id;
    const retrievedByEmbeddedId = await request(app).get(`/api/maintenance/${accepted.body.data.maintenanceRequest._id}/photos/${embeddedId}`).set("Authorization", `Bearer ${token}`);
    expect(retrievedByEmbeddedId.status).toBe(200);
    const display = await request(app).get(`/api/maintenance/${accepted.body.data.maintenanceRequest._id}/photos/${photoKey}/DISPLAY`).set("Authorization", `Bearer ${token}`);
    expect(display.status).toBe(200); expect(display.headers["content-type"]).toMatch(/^image\/webp/);
    await MediaReference.deleteMany({ ownerType: "MaintenanceRequest", ownerId: accepted.body.data.maintenanceRequest._id });
    const missingReference = await request(app).get(`/api/maintenance/${accepted.body.data.maintenanceRequest._id}/photos/${photoKey}`).set("Authorization", `Bearer ${token}`);
    expect(missingReference.status).toBe(404);
    expect(await MediaReference.countDocuments({ ownerType: "MaintenanceRequest", ownerId: accepted.body.data.maintenanceRequest._id })).toBe(0);
    const otherRole = await role("PHOTO_OTHER", ["maintenance:read"]); const other = await user("photo-other", otherRole); const otherFamily = `maintenance-photo-other-${other._id}`; await RefreshToken.create({ user: other._id, familyId: otherFamily, tokenHash: `photo-other-${other._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
    const forbidden = await request(app).get(`/api/maintenance/${accepted.body.data.maintenanceRequest._id}/photos/${photoKey}`).set("Authorization", `Bearer ${generateAccessToken(other, otherFamily)}`);
    expect(forbidden.status).toBe(403);
    const anotherRoom = await room();
    const rejected = await request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", "maintenance-photo-invalid").field("room", anotherRoom._id.toString()).field("category", "OTHER").field("severity", "MINOR").attach("photos", Buffer.from("not-an-image"), { filename: "bad.jpg", contentType: "image/jpeg" });
    expect(rejected.status).toBe(400);
    const asset = await MediaAsset.findOne({ contentHash: accepted.body.data.maintenanceRequest.photos[0].contentHash });
    await fs.rm(maintenanceStoragePath(photoKey), { force: true });
    for (const variant of asset?.variants || []) await fs.rm(maintenanceStoragePath(variant.storageKey), { force: true });
  });

  it("allows only one concurrent critical report to claim a room", async () => {
    const reporterRole = await role("MANAGER_CONCURRENT", ["maintenance:create"]); const first = await user("critical-one", reporterRole); const second = await user("critical-two", reporterRole); const testRoom = await room();
    const results = await Promise.allSettled([
      createMaintenanceRequest({ actor: actor(first, "MANAGER"), roomId: testRoom._id, category: "ELECTRICAL", severity: "CRITICAL" }),
      createMaintenanceRequest({ actor: actor(second, "MANAGER"), roomId: testRoom._id, category: "ELECTRICAL", severity: "CRITICAL" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await MaintenanceRequest.countDocuments({ room: testRoom._id })).toBe(1);
    expect((await Room.findById(testRoom._id)).maintenanceRequest).toBeTruthy();
  });

  it("permits only one concurrent start and one concurrent completion", async () => {
    const reporterRole = await role("MANAGER_START", ["maintenance:create"]); const techRole = await role("MAINTENANCE_TECHNICIAN_START", ["maintenance:start", "maintenance:complete"]);
    const reporter = await user("start-reporter", reporterRole); const technician = await user("start-tech", techRole); const testRoom = await room("DIRTY");
    const created = await createMaintenanceRequest({ actor: actor(reporter, "MANAGER"), roomId: testRoom._id, category: "PLUMBING", severity: "MINOR" });
    const starts = await Promise.allSettled([
      startMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: created._id }),
      startMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: created._id }),
    ]);
    expect(starts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(starts.filter((result) => result.status === "rejected")).toHaveLength(1);
    const started = await MaintenanceRequest.findById(created._id);
    const completions = await Promise.allSettled([
      completeMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: started._id }),
      completeMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: started._id }),
    ]);
    expect(completions.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(completions.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect((await Room.findById(testRoom._id)).status).toBe("DIRTY");
  });

  it("delivers report events only to authorized maintenance recipients", async () => {
    const reporterRole = await role("MANAGER_SOCKET", ["maintenance:create"]); const reporter = await user("socket-reporter", reporterRole); const testRoom = await room();
    const technicianRole = await role("MAINTENANCE_TECHNICIAN", ["maintenance:read", "maintenance:work"], true);
    const technician = await socketToken("MAINTENANCE_TECHNICIAN", technicianRole); const unrelated = await socketToken("RECEPTIONIST_SOCKET");
    const technicianSocket = await connectSocket(technician.token); const unrelatedSocket = await connectSocket(unrelated.token);
    const technicianEvent = new Promise((resolve) => technicianSocket.once("maintenance:reported", resolve)); let unrelatedReceived = false; unrelatedSocket.once("maintenance:reported", () => { unrelatedReceived = true; });
    const created = await createMaintenanceRequest({ actor: actor(reporter, "MANAGER"), roomId: testRoom._id, category: "HVAC", severity: "CRITICAL" });
    const event = await technicianEvent;
    expect(event).toMatchObject({ requestId: created._id.toString(), severity: "CRITICAL", status: "REPORTED" });
    await new Promise((resolve) => setTimeout(resolve, 50)); expect(unrelatedReceived).toBe(false);
    technicianSocket.disconnect(); unrelatedSocket.disconnect();
  });

  it("supports hotel-wide non-room locations without touching room state", async () => {
    const reporterRole = await role("MANAGER_LOCATIONS", ["maintenance:create"]); const reporter = await user("location-reporter", reporterRole); const testRoom = await room();
    const locations = [["RESTAURANT", "Main Restaurant"], ["KITCHEN", "Main Kitchen Refrigerator 1"], ["RECEPTION", "Reception Desk"], ["LOBBY", "Main Lobby"], ["FACILITY", "Swimming Pool Pump"], ["OFFICE", "Front Office"], ["EQUIPMENT", "Laundry Dryer 2"], ["OTHER", "Staff corridor"]];
    for (const [locationType, locationName] of locations) {
      const result = await createMaintenanceRequest({ actor: actor(reporter, "MANAGER"), locationType, locationName, category: "ELECTRICAL", severity: "CRITICAL" });
      expect(result).toMatchObject({ locationType, locationName, room: null });
    }
    expect((await Room.findById(testRoom._id)).status).toBe("AVAILABLE");
    expect((await Room.findById(testRoom._id)).maintenanceRequest).toBeNull();
  });

  it("runs the common lifecycle for a non-room request without room operations", async () => {
    const managerRole = await role("MANAGER_NON_ROOM", ["maintenance:create", "maintenance:management-decision"]); const manager = await user("non-room-manager", managerRole);
    const technicianRole = await role("MAINTENANCE_TECHNICIAN", ["maintenance:start", "maintenance:complete", "maintenance:work"], true); const technician = await user("non-room-technician", technicianRole);
    const testRoom = await room();
    const created = await createMaintenanceRequest({ actor: actor(manager, "MANAGER"), locationType: "KITCHEN", locationName: "Cold storage unit", category: "HVAC", severity: "MAJOR" });
    const decided = await decideMaintenance({ actor: actor(manager, "MANAGER"), id: created._id, decision: "TAKE_OUT_OF_SERVICE", reason: "Equipment needs repair" });
    const assigned = await assignMaintenanceRequest({ actor: actor(manager, "MANAGER"), id: decided._id, assignedTo: technician._id });
    const started = await startMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: assigned._id });
    const completed = await completeMaintenanceRequest({ actor: actor(technician, "MAINTENANCE_TECHNICIAN"), id: started._id });
    expect(completed.status).toBe("COMPLETED"); expect(completed.room).toBeNull(); expect((await Room.findById(testRoom._id)).status).toBe("AVAILABLE");
  });

  it("rejects invalid generalized location combinations", async () => {
    const reportRole = await role("RECEPTIONIST_VALIDATION", ["maintenance:create"], false); const reporter = await user("location-validation", reportRole); const testRoom = await room();
    const familyId = `maintenance-validation-${reporter._id}`; await RefreshToken.create({ user: reporter._id, familyId, tokenHash: `validation-${reporter._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) }); const token = generateAccessToken(reporter, familyId);
    const base = (fields) => request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", `validation-${new mongoose.Types.ObjectId()}`).send(fields);
    expect((await base({ locationType: "KITCHEN", category: "OTHER", severity: "MINOR" })).status).toBe(400);
    expect((await base({ locationType: "KITCHEN", locationName: "Kitchen", room: testRoom._id.toString(), category: "OTHER", severity: "MINOR" })).status).toBe(400);
    expect((await base({ locationType: "INVALID", locationName: "Unknown", category: "OTHER", severity: "MINOR" })).status).toBe(400);
    expect((await base({ locationType: "KITCHEN", locationName: "x".repeat(201), category: "OTHER", severity: "MINOR" })).status).toBe(400);
  });

  it("includes location fields in the idempotency fingerprint", async () => {
    const reportRole = await Role.findOne({ name: "RECEPTIONIST" }) || await role("RECEPTIONIST", ["maintenance:create"], true); const reporter = await user("location-idempotency", reportRole); const familyId = `maintenance-location-idempotency-${reporter._id}`;
    await RefreshToken.create({ user: reporter._id, familyId, tokenHash: `location-idempotency-${reporter._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) }); const token = generateAccessToken(reporter, familyId);
    const first = { locationType: "KITCHEN", locationName: "Refrigerator 1", category: "ELECTRICAL", severity: "MINOR" };
    const replay = await request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", "location-key").send(first);
    const same = await request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", "location-key").send(first);
    const different = await request(app).post("/api/maintenance").set("Authorization", `Bearer ${token}`).set("Idempotency-Key", "location-key").send({ ...first, locationName: "Refrigerator 2" });
    expect(replay.status).toBe(200); expect(same.status).toBe(200); expect(same.body).toEqual(replay.body); expect(different.status).toBe(409);
  });
});
