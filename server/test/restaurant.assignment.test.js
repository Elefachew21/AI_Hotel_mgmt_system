import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import RestaurantTable from "../src/models/RestaurantTable.js";
import RestaurantTableWaiterAssignment from "../src/models/RestaurantTableWaiterAssignment.js";
import User from "../src/models/User.js";
import { assignWaiterToTable } from "../src/services/restaurantAssignment.service.js";

const permission = (key) => ({ key, isActive: true });
const actor = (role, permissions = []) => ({
  id: new mongoose.Types.ObjectId(),
  status: "ACTIVE",
  roleRef: { name: role, isActive: true, permissions: permissions.map(permission) },
});

const createTable = () => RestaurantTable.create({
  tableNumber: `T-${new mongoose.Types.ObjectId()}`,
  publicToken: `table-${new mongoose.Types.ObjectId()}`,
  capacity: 2,
});

const createWaiter = () => User.create({
  firstName: "Assignment",
  lastName: "Waiter",
  email: `assignment-${new mongoose.Types.ObjectId()}@example.invalid`,
  passwordHash: "test-password-hash",
  role: "WAITER",
  status: "ACTIVE",
  emailVerified: true,
});

beforeEach(async () => {
  await Promise.all([
    RestaurantTableWaiterAssignment.deleteMany({}),
    RestaurantTable.deleteMany({}),
    User.deleteMany({ email: /@example\.invalid$/ }),
  ]);
});

describe("restaurant waiter assignment authorization", () => {
  it("allows a manager with the specific permission and preserves one active assignment", async () => {
    const table = await createTable();
    const firstWaiter = await createWaiter();
    const secondWaiter = await createWaiter();
    const manager = actor("MANAGER", ["restaurant:waiters:assign"]);

    await assignWaiterToTable({ actor: manager, tableId: table._id, waiterId: firstWaiter._id });
    await assignWaiterToTable({ actor: manager, tableId: table._id, waiterId: secondWaiter._id });

    expect(await RestaurantTableWaiterAssignment.countDocuments({ table: table._id, active: true })).toBe(1);
    expect(await RestaurantTableWaiterAssignment.exists({ table: table._id, waiter: firstWaiter._id, active: false })).toBeTruthy();
    expect(await RestaurantTableWaiterAssignment.exists({ table: table._id, waiter: secondWaiter._id, active: true })).toBeTruthy();
  });

  it.each([
    ["MANAGER", []],
    ["KITCHEN_STAFF", ["restaurant:manage"]],
    ["WAITER", ["restaurant:waiter:serve"]],
  ])("rejects %s without restaurant:waiters:assign", async (role, permissions) => {
    const table = await createTable();
    const waiter = await createWaiter();

    await expect(assignWaiterToTable({ actor: actor(role, permissions), tableId: table._id, waiterId: waiter._id }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it("preserves SUPER_ADMIN bypass", async () => {
    const table = await createTable();
    const waiter = await createWaiter();

    await expect(assignWaiterToTable({ actor: actor("SUPER_ADMIN"), tableId: table._id, waiterId: waiter._id }))
      .resolves.toMatchObject({ table: table._id, waiter: waiter._id, active: true });
  });
});
