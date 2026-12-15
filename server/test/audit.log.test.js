import mongoose from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../src/app.js";
import AuditLog from "../src/models/AuditLog.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import Role from "../src/models/Role.js";
import User from "../src/models/User.js";
import { generateAccessToken } from "../src/services/token.service.js";
import { listAuditEvents, recordAuditEvent } from "../src/services/auditLog.service.js";

const ids = { logs: [], roles: [], users: [] };
afterEach(async () => {
  await Promise.all([AuditLog.deleteMany({ _id: { $in: ids.logs } }), Role.deleteMany({ _id: { $in: ids.roles } }), User.deleteMany({ _id: { $in: ids.users } }), RefreshToken.deleteMany({ user: { $in: ids.users } })]);
  ids.logs = []; ids.roles = []; ids.users = [];
});

const actor = async (allowed) => {
  const permission = await Permission.findOneAndUpdate({ key: "audit:read" }, { $set: { key: "audit:read", name: "View Audit History", module: "Audit", description: "View Audit History", isActive: true } }, { upsert: true, new: true });
  const role = await Role.create({ name: `AUDIT_${new mongoose.Types.ObjectId()}`, displayName: "Audit tester", permissions: allowed ? [permission._id] : [], isActive: true });
  const user = await User.create({ firstName: "Audit", lastName: "Tester", email: `audit-${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test", role: role.name, roleRef: role._id, status: "ACTIVE", emailVerified: true });
  const sessionId = `audit-${user._id}`;
  await RefreshToken.create({ user: user._id, familyId: sessionId, tokenHash: `audit-refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
  ids.roles.push(role._id); ids.users.push(user._id);
  return generateAccessToken(user, sessionId);
};

describe("audit history access", () => {
  it("lists sanitized audit events for authorized users and rejects unauthorized users", async () => {
    const token = await actor(true);
    const event = await recordAuditEvent({ action: "TEST_EVENT", resourceType: "TestResource", outcome: "SUCCESS", details: { password: "hidden", safe: "value" } });
    ids.logs.push(event._id);
    const response = await request(app).get("/api/audit-logs").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.data.events[0]).toMatchObject({ action: "TEST_EVENT", details: { password: "[REDACTED]", safe: "value" } });
    const listed = await listAuditEvents({ outcome: "SUCCESS" });
    expect(listed.events.some((entry) => entry._id.toString() === event._id.toString())).toBe(true);
    const denied = await request(app).get("/api/audit-logs").set("Authorization", `Bearer ${await actor(false)}`);
    expect(denied.status).toBe(403);
  });
});
