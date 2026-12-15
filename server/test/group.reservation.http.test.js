import request from "supertest";
import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import Customer from "../src/models/Customer.js";
import Room from "../src/models/Room.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import { generateAccessToken } from "../src/services/token.service.js";

const id = () => new mongoose.Types.ObjectId().toString();

const createUser = async (permissions, activeRole = true) => {
  const permissionIds = await Promise.all(permissions.map(async (key) => {
    const permission = await Permission.findOneAndUpdate(
      { key },
      { $set: { key, name: key, module: "Group Test", description: key, isActive: true } },
      { upsert: true, new: true },
    );
    return permission._id;
  }));
  const role = await Role.create({ name: `GROUP_HTTP_${id()}`, displayName: "Group HTTP Test", permissions: permissionIds, isActive: activeRole });
  const user = await User.create({
    firstName: "Group",
    lastName: "HTTP",
    email: `group-http-${id()}@example.invalid`,
    passwordHash: "test-password-hash",
    role: role.name,
    roleRef: role._id,
    status: "ACTIVE",
    emailVerified: true,
  });
  const sessionId = `group-http-${user._id}`;
  await RefreshToken.create({ user: user._id, familyId: sessionId, tokenHash: `refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
  return { token: generateAccessToken(user, sessionId) };
};

const fixtures = async () => {
  const organizer = await Customer.create({ firstName: "HTTP", lastName: "Organizer", email: `organizer-${id()}@example.invalid` });
  const guest = await Customer.create({ firstName: "HTTP", lastName: "Guest", email: `guest-${id()}@example.invalid` });
  const firstRoom = await Room.create({ roomNumber: `GH-${id()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 100 });
  const secondRoom = await Room.create({ roomNumber: `GH-${id()}`, roomType: "TEST", floor: 1, capacity: 2, pricePerNight: 120 });
  return { organizer, guest, firstRoom, secondRoom };
};

const bodyFor = (fixtures) => ({
  name: "HTTP group",
  organizerCustomer: fixtures.organizer._id.toString(),
  members: [
    { customerId: fixtures.organizer._id.toString(), roomId: fixtures.firstRoom._id.toString(), checkInDate: "2041-01-01", checkOutDate: "2041-01-03", numberOfGuests: 1 },
    { customerId: fixtures.guest._id.toString(), roomId: fixtures.secondRoom._id.toString(), checkInDate: "2041-01-02", checkOutDate: "2041-01-04", numberOfGuests: 1 },
  ],
});

const groupRequest = (method, url, token, key) => request(app)[method](url)
  .set("Authorization", `Bearer ${token}`)
  .set("Idempotency-Key", key);

describe("group reservation HTTP integration", () => {
  it("creates, reads, lists, and cancels a group through Express", async () => {
    const user = await createUser(["group-reservations:create", "group-reservations:read", "group-reservations:update", "group-reservations:cancel", "folios:read"]);
    const data = await fixtures();
    const body = bodyFor(data);
    const created = await groupRequest("post", "/api/group-reservations", user.token, `group-create-${id()}`).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data.groupReservation.reservations).toHaveLength(2);
    const groupId = created.body.data.groupReservation._id;

    const fetched = await groupRequest("get", `/api/group-reservations/${groupId}`, user.token, `group-get-${id()}`);
    const listed = await groupRequest("get", "/api/group-reservations?page=1&limit=10", user.token, `group-list-${id()}`);
    const billing = await groupRequest("get", `/api/group-reservations/${groupId}/billing`, user.token, `group-billing-${id()}`);
    const masterKey = `group-master-${id()}`;
    const master = await groupRequest("post", `/api/group-reservations/${groupId}/master-folio`, user.token, masterKey).send({});
    const masterReplay = await groupRequest("post", `/api/group-reservations/${groupId}/master-folio`, user.token, masterKey).send({});
    const billingMode = await groupRequest("patch", `/api/group-reservations/reservations/${created.body.data.groupReservation.reservations[0]._id}/billing-mode`, user.token, `group-billing-mode-${id()}`).send({ billingMode: "MASTER" });
    const cancelled = await groupRequest("post", `/api/group-reservations/${groupId}/cancel`, user.token, `group-cancel-${id()}`).send({});
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.groupReservation._id).toBe(groupId);
    expect(listed.status).toBe(200);
    expect(listed.body.data.pagination).toMatchObject({ page: 1, limit: 10 });
    expect(billing.status).toBe(200);
    expect(billing.body.data.missingFolios).toHaveLength(2);
    expect(master.status).toBe(201);
    expect(masterReplay.status).toBe(201);
    expect(billingMode.status).toBe(200);
    expect(billingMode.body.data.reservation.billingMode).toBe("MASTER");
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.groupReservation.status).toBe("CANCELLED");
  });

  it("enforces authentication, permission, validation, and idempotency contracts", async () => {
    const authorized = await createUser(["group-reservations:create", "group-reservations:read", "folios:read"]);
    const denied = await createUser([]);
    const data = await fixtures();
    const body = bodyFor(data);
    const key = `group-idempotency-${id()}`;

    const missingAuth = await request(app).post("/api/group-reservations").set("Idempotency-Key", key).send(body);
    const invalidAuth = await request(app).post("/api/group-reservations").set("Authorization", "Bearer invalid-token").set("Idempotency-Key", `invalid-${id()}`).send(body);
    const forbidden = await groupRequest("post", "/api/group-reservations", denied.token, `denied-${id()}`).send(body);
    const invalidBody = await groupRequest("post", "/api/group-reservations", authorized.token, `invalid-body-${id()}`).send({ name: "bad" });
    const invalidGroupId = await groupRequest("get", "/api/group-reservations/not-an-id/billing", authorized.token, `invalid-group-${id()}`);
    const first = await groupRequest("post", "/api/group-reservations", authorized.token, key).send(body);
    const replay = await groupRequest("post", "/api/group-reservations", authorized.token, key).send(body);
    const mismatch = await groupRequest("post", "/api/group-reservations", authorized.token, key).send({ ...body, name: "different" });

    expect(missingAuth.status).toBe(401);
    expect(invalidAuth.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(invalidBody.status).toBe(400);
    expect(invalidGroupId.status).toBe(400);
    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(mismatch.status).toBe(409);
  });

  it("returns one successful result and one conflict for the same concurrent idempotency key", async () => {
    const user = await createUser(["group-reservations:create"]);
    const data = await fixtures();
    const body = bodyFor(data);
    const key = `group-concurrent-${id()}`;
    const responses = await Promise.all([
      groupRequest("post", "/api/group-reservations", user.token, key).send(body),
      groupRequest("post", "/api/group-reservations", user.token, key).send(body),
    ]);

    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(1);
  });
});
