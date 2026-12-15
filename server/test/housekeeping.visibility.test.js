import mongoose from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../src/app.js";
import HousekeepingTask from "../src/models/HousekeepingTask.js";
import Permission from "../src/models/Permission.js";
import RefreshToken from "../src/models/RefreshToken.js";
import Role from "../src/models/Role.js";
import Room from "../src/models/Room.js";
import User from "../src/models/User.js";
import { createHousekeepingTask, listHousekeepingTasks, startHousekeepingTask } from "../src/services/housekeeping.service.js";
import { generateAccessToken } from "../src/services/token.service.js";

const ids = { rooms: [], tasks: [], roles: [], users: [] };
const actor = (id, permissions, roleName = "STAFF") => ({ id: id.toString(), roleRef: { name: roleName, isActive: true, permissions: permissions.map((key) => ({ key, isActive: true })) } });

afterEach(async () => {
  await Promise.all([HousekeepingTask.deleteMany({ _id: { $in: ids.tasks } }), Room.deleteMany({ _id: { $in: ids.rooms } }), Role.deleteMany({ _id: { $in: ids.roles } }), User.deleteMany({ _id: { $in: ids.users } }), RefreshToken.deleteMany({ user: { $in: ids.users } })]);
  ids.rooms = []; ids.tasks = []; ids.roles = []; ids.users = [];
});

describe("housekeeping task visibility", () => {
  it("allows authorized housekeepers to view all tasks while preserving supervisor access", async () => {
    const firstStaff = new mongoose.Types.ObjectId();
    const secondStaff = new mongoose.Types.ObjectId();
    const [firstRoom, secondRoom] = await Room.create([
      { roomNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-6)}-A`, roomType: "HK", floor: 1, capacity: 2, pricePerNight: 100, status: "DIRTY" },
      { roomNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-6)}-B`, roomType: "HK", floor: 1, capacity: 2, pricePerNight: 100, status: "DIRTY" },
    ]);
    const [firstTask, secondTask] = await HousekeepingTask.create([
      { taskNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-8)}`, room: firstRoom._id, assignedStaff: firstStaff, reason: "CHECKOUT", status: "PENDING" },
      { taskNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-8)}`, room: secondRoom._id, assignedStaff: secondStaff, reason: "CHECKOUT", status: "PENDING" },
    ]);
    ids.rooms.push(firstRoom._id, secondRoom._id); ids.tasks.push(firstTask._id, secondTask._id);

    const own = await listHousekeepingTasks({ actor: actor(firstStaff, ["housekeeping:start", "housekeeping:complete"]) });
    expect(own.tasks).toHaveLength(2);
    const supervisor = await listHousekeepingTasks({ actor: actor(new mongoose.Types.ObjectId(), ["housekeeping:read-all"]) });
    expect(supervisor.tasks).toHaveLength(2);
    const other = await listHousekeepingTasks({ actor: actor(new mongoose.Types.ObjectId(), ["housekeeping:start", "housekeeping:complete"]) });
    expect(other.tasks).toHaveLength(2);
  });

  it("allows an assigned housekeeper through the HTTP list endpoint", async () => {
    const permission = await Permission.findOneAndUpdate({ key: "housekeeping:start" }, { $set: { key: "housekeeping:start", name: "Start Housekeeping Tasks", module: "Housekeeping", description: "Start Housekeeping Tasks", isActive: true } }, { upsert: true, new: true });
    const complete = await Permission.findOneAndUpdate({ key: "housekeeping:complete" }, { $set: { key: "housekeeping:complete", name: "Complete Housekeeping Tasks", module: "Housekeeping", description: "Complete Housekeeping Tasks", isActive: true } }, { upsert: true, new: true });
    const role = await Role.create({ name: `HOUSEKEEPER_TEST_${new mongoose.Types.ObjectId()}`, displayName: "Housekeeper test", permissions: [permission._id, complete._id], isActive: true });
    const user = await User.create({ firstName: "House", lastName: "Keeper", email: `housekeeper-${new mongoose.Types.ObjectId()}@example.invalid`, passwordHash: "test", role: role.name, roleRef: role._id, status: "ACTIVE", emailVerified: true });
    const sessionId = `housekeeping-${user._id}`;
    await RefreshToken.create({ user: user._id, familyId: sessionId, tokenHash: `housekeeping-refresh-${user._id}`, tokenVersion: 0, expiresAt: new Date(Date.now() + 3600000) });
    const room = await Room.create({ roomNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-6)}-HTTP`, roomType: "HK", floor: 1, capacity: 2, pricePerNight: 100, status: "DIRTY" });
    const task = await HousekeepingTask.create({ taskNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-8)}`, room: room._id, assignedStaff: user._id, reason: "CHECKOUT", status: "PENDING" });
    ids.rooms.push(room._id); ids.tasks.push(task._id); ids.roles.push(role._id); ids.users.push(user._id);

    const response = await request(app).get("/api/housekeeping").set("Authorization", `Bearer ${generateAccessToken(user, sessionId)}`);
    expect(response.status).toBe(200);
    expect(response.body.data.tasks.map((entry) => entry._id)).toContain(task._id.toString());
  });

  it("inherits a room default assignment only when a task assignment is not explicit", async () => {
    const housekeeperId = new mongoose.Types.ObjectId();
    const room = await Room.create({ roomNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-6)}-DEFAULT`, roomType: "HK", floor: 1, capacity: 2, pricePerNight: 100, status: "DIRTY", assignedHousekeeper: housekeeperId });
    ids.rooms.push(room._id);
    const inherited = await createHousekeepingTask({ roomId: room._id });
    const explicitId = new mongoose.Types.ObjectId();
    const explicit = await createHousekeepingTask({ roomId: room._id, assignedStaff: explicitId });
    ids.tasks.push(inherited._id, explicit._id);
    expect(inherited.assignedStaff.toString()).toBe(housekeeperId.toString());
    expect(explicit.assignedStaff.toString()).toBe(explicitId.toString());
  });

  it("allows Manager and SUPER_ADMIN supervisory execution while blocking another housekeeper", async () => {
    const assignedId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    const room = await Room.create({ roomNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-6)}-START`, roomType: "HK", floor: 1, capacity: 2, pricePerNight: 100, status: "DIRTY" });
    const task = await HousekeepingTask.create({ taskNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-8)}`, room: room._id, assignedStaff: assignedId, reason: "CHECKOUT", status: "PENDING" });
    ids.rooms.push(room._id); ids.tasks.push(task._id);
    await expect(startHousekeepingTask(task._id, actor(otherId, ["housekeeping:start", "housekeeping:complete"]))).rejects.toMatchObject({ statusCode: 403 });
    await startHousekeepingTask(task._id, actor(new mongoose.Types.ObjectId(), ["housekeeping:start", "housekeeping:complete", "housekeeping:read-all"]));
    const started = await HousekeepingTask.findById(task._id).lean();
    const updatedRoom = await Room.findById(room._id).lean();
    expect(started.status).toBe("IN_PROGRESS");
    expect(updatedRoom.status).toBe("CLEANING");

    const adminRoom = await Room.create({ roomNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-6)}-ADMIN`, roomType: "HK", floor: 1, capacity: 2, pricePerNight: 100, status: "DIRTY" });
    const adminTask = await HousekeepingTask.create({ taskNumber: `HK-${new mongoose.Types.ObjectId().toString().slice(-8)}`, room: adminRoom._id, assignedStaff: assignedId, reason: "CHECKOUT", status: "PENDING" });
    ids.rooms.push(adminRoom._id); ids.tasks.push(adminTask._id);
    await startHousekeepingTask(adminTask._id, actor(new mongoose.Types.ObjectId(), [], "SUPER_ADMIN"));
    expect((await HousekeepingTask.findById(adminTask._id).lean()).status).toBe("IN_PROGRESS");
  });
});
