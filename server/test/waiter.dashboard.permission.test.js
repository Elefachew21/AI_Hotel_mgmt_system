import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import Permission from "../src/models/Permission.js";
import Role from "../src/models/Role.js";
import { applyWaiterDashboardPermission } from "../src/migrations/010_waiter_dashboard_permission.js";

beforeEach(async () => {
  await Promise.all([Permission.deleteMany({}), Role.deleteMany({})]);
});

describe("waiter dashboard permission migration", () => {
  it("adds serving permission only to the system waiter role and is idempotent", async () => {
    const waiter = await Role.create({ name: "WAITER", displayName: "Waiter", permissions: [] });
    const custom = await Role.create({ name: "CUSTOM_WAITER", displayName: "Custom waiter", permissions: [] });

    const first = await applyWaiterDashboardPermission(mongoose.connection.db);
    expect(first.plan.role).toBe("WAITER");
    const permission = await Permission.findOne({ key: "restaurant:waiter:serve" });
    expect(permission).toMatchObject({ name: "Serve Restaurant Orders", module: "Restaurant" });
    expect((await Role.findById(waiter)).permissions.map(String)).toContain(String(permission._id));
    expect((await Role.findById(custom)).permissions).toHaveLength(0);

    const second = await applyWaiterDashboardPermission(mongoose.connection.db);
    expect(second.plan.role).toBeNull();
    expect((await Role.findById(waiter)).permissions).toHaveLength(1);
  });
});
