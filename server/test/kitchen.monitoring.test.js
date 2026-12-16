import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import KitchenOrderTicket from "../src/models/KitchenOrderTicket.js";
import FoodOrder from "../src/models/FoodOrder.js";
import RestaurantTable from "../src/models/RestaurantTable.js";
import Notification from "../src/models/Notification.js";
import OperationalSettings from "../src/models/OperationalSettings.js";
import Permission from "../src/models/Permission.js";
import Role from "../src/models/Role.js";
import User from "../src/models/User.js";
import RestaurantTableWaiterAssignment from "../src/models/RestaurantTableWaiterAssignment.js";
import { createKitchenOrderTicket, acceptKot, startPreparing, markKotReady } from "../src/services/kitchenOrderTicket.service.js";
import { monitorKitchenCollections, monitorKitchenDelays } from "../src/services/kitchenMonitoring.service.js";

const id = () => new mongoose.Types.ObjectId();
const permission = (key) => ({ key, isActive: true });
let kitchenRole;
let managerRole;

const user = async (role, name) => User.create({ firstName: name, lastName: "Test", email: `${name}-${id()}@example.invalid`, passwordHash: "test-password-hash", role: role.name, roleRef: role._id, status: "ACTIVE", emailVerified: true });
const actor = (item, role, keys) => ({ id: item._id.toString(), status: "ACTIVE", roleRef: { name: role.name, isActive: true, permissions: keys.map(permission) } });
const orderFor = async (status = "PENDING") => {
  const table = await RestaurantTable.create({ tableNumber: `T-${id()}`, publicToken: `table-${id()}-token`, capacity: 2 });
  const order = await FoodOrder.create({ orderNumber: `ORD-${id()}`, table: table._id, session: id(), status, totalAmount: 100 });
  return { table, order };
};

beforeEach(async () => {
  const permissions = await Promise.all(["kitchen:kots:accept", "kitchen:kots:reassign", "kitchen:kots:transition"].map((key) => Permission.findOneAndUpdate({ key }, { $set: { name: key, module: "Kitchen", isActive: true } }, { upsert: true, new: true })));
  kitchenRole = await Role.create({ name: `KITCHEN_MONITOR_${id()}`, displayName: "Kitchen monitor", permissions: [permissions[0]._id, permissions[2]._id], isActive: true });
  managerRole = await Role.create({ name: `MANAGER_MONITOR_${id()}`, displayName: "Manager monitor", permissions: permissions.map((item) => item._id), isActive: true });
  await Promise.all([KitchenOrderTicket.deleteMany({}), FoodOrder.deleteMany({}), RestaurantTable.deleteMany({}), RestaurantTableWaiterAssignment.deleteMany({}), Notification.deleteMany({}), OperationalSettings.deleteMany({})]);
});

describe("persistent kitchen delay monitoring", () => {
  it("uses defaults, persists the acknowledgment deadline, and starts preparation timing only at preparation start", async () => {
    const chefUser = await user(kitchenRole, "TimingChef");
    const chef = actor(chefUser, kitchenRole, ["kitchen:kots:accept", "kitchen:kots:transition"]);
    const { order, table } = await orderFor();
    const kot = await createKitchenOrderTicket({ foodOrderId: order._id });
    expect(kot.acknowledgmentDueAt.getTime() - kot.createdAt.getTime()).toBeGreaterThanOrEqual(5 * 60 * 1000 - 2);
    expect(kot.acknowledgmentDueAt.getTime() - kot.createdAt.getTime()).toBeLessThanOrEqual(5 * 60 * 1000);
    await acceptKot(kot._id, chef);
    const started = await startPreparing(kot._id, chef);
    expect(started.preparationDueAt.getTime() - started.startedAt.getTime()).toBeGreaterThanOrEqual(30 * 60 * 1000 - 2);
    expect(started.preparationDueAt.getTime() - started.startedAt.getTime()).toBeLessThanOrEqual(30 * 60 * 1000);
    expect(started.acknowledgmentDueAt).toBeTruthy();
    expect(String(started.table._id || started.table)).toBe(String(table._id));
  });

  it("escalates overdue acknowledgment once and recovers it on a later worker run", async () => {
    const managerUser = await user(managerRole, "DelayManager");
    const { order } = await orderFor();
    const now = new Date("2035-01-01T12:00:00.000Z");
    const kot = await KitchenOrderTicket.create({ kotNumber: `KOT-${id()}`, foodOrder: order._id, table: order.table, status: "PENDING", acknowledgmentDueAt: new Date(now.getTime() - 10 * 60000) });
    const first = await monitorKitchenDelays({ now });
    expect(first.escalated).toBe(1);
    expect(await Notification.countDocuments({ recipient: managerUser._id, type: "KITCHEN_ACKNOWLEDGMENT_OVERDUE" })).toBe(1);
    const second = await monitorKitchenDelays({ now });
    expect(second.escalated).toBe(0);
    expect(await Notification.countDocuments({ recipient: managerUser._id, resourceId: kot._id.toString() })).toBe(1);
  });

  it("prevents overlapping workers from duplicating preparation escalation", async () => {
    const managerUser = await user(managerRole, "PrepManager");
    const chefUser = await user(kitchenRole, "PrepChef");
    const { order, table } = await orderFor("PREPARING");
    const now = new Date("2035-01-01T12:00:00.000Z");
    const kot = await KitchenOrderTicket.create({ kotNumber: `KOT-${id()}`, foodOrder: order._id, table: table._id, status: "PREPARING", assignedChef: chefUser._id, startedAt: new Date(now.getTime() - 40 * 60000), preparationDueAt: new Date(now.getTime() - 10 * 60000) });
    const results = await Promise.all([monitorKitchenDelays({ now }), monitorKitchenDelays({ now })]);
    expect(results.filter((result) => result.escalated === 1)).toHaveLength(1);
    expect(await Notification.countDocuments({ recipient: managerUser._id, type: "KITCHEN_PREPARATION_OVERDUE" })).toBe(1);
    await KitchenOrderTicket.updateOne({ _id: kot._id }, { $set: { status: "READY", readyAt: now } });
    await monitorKitchenDelays({ now: new Date(now.getTime() + 60 * 60000) });
    expect(await Notification.countDocuments({ recipient: managerUser._id, resourceId: kot._id.toString() })).toBe(1);
  });

  it("rejects invalid timing settings and retains safe defaults when settings are absent", async () => {
    const managerUser = await user(managerRole, "SettingsManager");
    const manager = actor(managerUser, managerRole, ["kitchen:kots:reassign", "settings:update"]);
    const { updateOperationalSettings } = await import("../src/services/operationalSettings.service.js");
    await expect(updateOperationalSettings({ actor: manager, data: { kitchenAcknowledgmentTargetMinutes: 0 } })).rejects.toMatchObject({ statusCode: 400 });
    const settings = await OperationalSettings.findOne();
    expect(settings).toBeNull();
  });

  it("creates a collection deadline only when a KOT becomes READY", async () => {
    const chefUser = await user(kitchenRole, "CollectionChef");
    const chef = actor(chefUser, kitchenRole, ["kitchen:kots:accept", "kitchen:kots:transition"]);
    const { order } = await orderFor();
    const kot = await createKitchenOrderTicket({ foodOrderId: order._id });
    expect(kot.collectionDueAt).toBeNull();
    await acceptKot(kot._id, chef);
    await startPreparing(kot._id, chef);
    const ready = await markKotReady(kot._id, chef);
    expect(ready.readyAt).toBeTruthy();
    expect(ready.collectionDueAt.getTime() - ready.readyAt.getTime()).toBe(5 * 60 * 1000);
  });

  it("notifies the assigned waiter first, then managers without duplicate worker notifications", async () => {
    const managerUser = await user(managerRole, "CollectionManager");
    const waiterRole = await Role.create({ name: `WAITER_MONITOR_${id()}`, displayName: "Waiter monitor", permissions: [], isActive: true });
    const waiterUser = await user(waiterRole, "CollectionWaiter");
    const { order, table } = await orderFor();
    const now = new Date("2035-01-01T12:00:00.000Z");
    await RestaurantTableWaiterAssignment.create({ table: table._id, waiter: waiterUser._id, assignedBy: managerUser._id, active: true });
    const kot = await KitchenOrderTicket.create({ kotNumber: `KOT-${id()}`, foodOrder: order._id, table: table._id, status: "READY", readyAt: new Date(now.getTime() - 10 * 60000), collectionDueAt: new Date(now.getTime() - 5 * 60000) });
    expect((await monitorKitchenCollections({ now })).escalated).toBe(1);
    expect(await Notification.countDocuments({ recipient: waiterUser._id, type: "RESTAURANT_KOT_COLLECTION_OVERDUE" })).toBe(1);
    expect(await Notification.countDocuments({ recipient: managerUser._id, type: "RESTAURANT_KOT_COLLECTION_OVERDUE" })).toBe(0);
    expect((await monitorKitchenCollections({ now })).escalated).toBe(0);
    await monitorKitchenCollections({ now: new Date(now.getTime() + 31 * 60000) });
    expect(await Notification.countDocuments({ recipient: managerUser._id, type: "RESTAURANT_KOT_COLLECTION_OVERDUE" })).toBe(1);
    await KitchenOrderTicket.updateOne({ _id: kot._id }, { $set: { status: "SERVED" } });
    await monitorKitchenCollections({ now: new Date(now.getTime() + 62 * 60000) });
    expect(await Notification.countDocuments({ recipient: managerUser._id, resourceId: kot._id.toString(), type: "RESTAURANT_KOT_COLLECTION_OVERDUE" })).toBe(1);
    expect(await Notification.countDocuments({ resourceId: kot._id.toString(), type: "RESTAURANT_KOT_COLLECTION_OVERDUE" })).toBeGreaterThanOrEqual(2);
  });
});
