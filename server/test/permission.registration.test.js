import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import Permission from "../src/models/Permission.js";
import Role from "../src/models/Role.js";
import { applyKitchenAcceptPermission } from "../src/migrations/008_kitchen_accept_permission.js";
import { applyManagerWaiterAssignmentPermission } from "../src/migrations/011_manager_waiter_assignment_permission.js";
import { applySentimentReportPermission } from "../src/migrations/013_sentiment_report_permission.js";

beforeEach(async () => {
  await Promise.all([Permission.deleteMany({}), Role.deleteMany({})]);
});

describe("kitchen acceptance permission registration", () => {
  it("registers the permission and adds it to system kitchen and manager roles only", async () => {
    const kitchen = await Role.create({ name: "KITCHEN_STAFF", displayName: "Kitchen staff", permissions: [] });
    const manager = await Role.create({ name: "MANAGER", displayName: "Manager", permissions: [] });
    const custom = await Role.create({ name: "CUSTOM_KITCHEN", displayName: "Custom kitchen", permissions: [] });

    const first = await applyKitchenAcceptPermission(mongoose.connection.db);
    expect(first.plan.roles).toEqual(expect.arrayContaining(["KITCHEN_STAFF", "MANAGER"]));
    const permission = await Permission.findOne({ key: "kitchen:kots:accept" });
    expect(permission.name).toBe("Accept Kitchen Orders");
    const [savedKitchen, savedManager, savedCustom] = await Promise.all([Role.findById(kitchen._id), Role.findById(manager._id), Role.findById(custom._id)]);
    expect(savedKitchen.permissions.map(String)).toContain(String(permission._id));
    expect(savedManager.permissions.map(String)).toContain(String(permission._id));
    expect(savedCustom.permissions.map(String)).not.toContain(String(permission._id));

    const second = await applyKitchenAcceptPermission(mongoose.connection.db);
    expect(second.plan.roles).toEqual([]);
    expect((await Role.findById(kitchen._id)).permissions).toHaveLength(1);
  });
});

describe("manager waiter assignment permission registration", () => {
  it("adds the assignment permission only to the system manager role and is idempotent", async () => {
    const unrelated = await Permission.create({ key: "unrelated:test", name: "Unrelated", module: "Test", description: "Unrelated test permission", isActive: true });
    const manager = await Role.create({ name: "MANAGER", displayName: "Manager", isSystemRole: true, permissions: [unrelated._id] });
    const kitchen = await Role.create({ name: "KITCHEN_STAFF", displayName: "Kitchen staff", isSystemRole: true, permissions: [unrelated._id] });
    const custom = await Role.create({ name: "CUSTOM_MANAGER", displayName: "Custom manager", permissions: [unrelated._id] });

    const first = await applyManagerWaiterAssignmentPermission(mongoose.connection.db);
    const permission = await Permission.findOne({ key: "restaurant:waiters:assign" });
    const [savedManager, savedKitchen, savedCustom] = await Promise.all([
      Role.findById(manager._id),
      Role.findById(kitchen._id),
      Role.findById(custom._id),
    ]);

    expect(first.plan.role).toBe("MANAGER");
    expect(savedManager.permissions.map(String)).toEqual(expect.arrayContaining([String(unrelated._id), String(permission._id)]));
    expect(savedKitchen.permissions.map(String)).not.toContain(String(permission._id));
    expect(savedCustom.permissions.map(String)).not.toContain(String(permission._id));

    const second = await applyManagerWaiterAssignmentPermission(mongoose.connection.db);
    expect(second.plan.role).toBeNull();
    expect((await Role.findById(manager._id)).permissions).toHaveLength(2);
  });
});

describe("sentiment report permission registration", () => {
  it("adds the permission only to the system manager role and preserves existing permissions", async () => {
    const unrelated = await Permission.create({ key: "unrelated:report-test", name: "Unrelated", module: "Test", description: "Unrelated", isActive: true });
    const manager = await Role.create({ name: "MANAGER", displayName: "Manager", isSystemRole: true, permissions: [unrelated._id] });
    const custom = await Role.create({ name: "CUSTOM_MANAGER", displayName: "Custom manager", permissions: [unrelated._id] });

    const first = await applySentimentReportPermission(mongoose.connection.db);
    const permission = await Permission.findOne({ key: "reports:sentiment:read" });
    expect(first.plan.role).toBe("MANAGER");
    expect((await Role.findById(manager._id)).permissions.map(String)).toEqual(expect.arrayContaining([String(unrelated._id), String(permission._id)]));
    expect((await Role.findById(custom._id)).permissions.map(String)).not.toContain(String(permission._id));

    const second = await applySentimentReportPermission(mongoose.connection.db);
    expect(second.plan.role).toBeNull();
    expect((await Role.findById(manager._id)).permissions).toHaveLength(2);
  });
});
