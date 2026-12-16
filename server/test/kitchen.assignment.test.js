import mongoose from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import KitchenOrderAssignmentHistory from "../src/models/KitchenOrderAssignmentHistory.js";
import KitchenOrderTicket from "../src/models/KitchenOrderTicket.js";
import InventoryReservation from "../src/models/InventoryReservation.js";
import FoodOrder from "../src/models/FoodOrder.js";
import RestaurantTable from "../src/models/RestaurantTable.js";
import User from "../src/models/User.js";
import Role from "../src/models/Role.js";
import Permission from "../src/models/Permission.js";
import { acceptKot, getKitchenOrderTicketById, reassignKot, startPreparing } from "../src/services/kitchenOrderTicket.service.js";

const id = () => new mongoose.Types.ObjectId();
const permission = (key) => ({ key, isActive: true });

let kitchenRole;
let managerRole;

const createUser = async (role, name) => User.create({
  firstName: name,
  lastName: "Test",
  email: `${name.toLowerCase()}-${id()}@example.invalid`,
  passwordHash: "test-password-hash",
  role: role.name,
  roleRef: role._id,
  status: "ACTIVE",
  emailVerified: true,
});

const actorFor = (user, role, keys) => ({
  id: user._id.toString(),
  status: "ACTIVE",
  roleRef: { name: role.name, isActive: true, permissions: keys.map(permission) },
});

const createKot = async () => {
  const table = await RestaurantTable.create({ tableNumber: `T-${id()}`, publicToken: `table-${id()}-token`, capacity: 2 });
  const order = await FoodOrder.create({ orderNumber: `ORD-${id()}`, table: table._id, session: id(), status: "PENDING", totalAmount: 100 });
  return KitchenOrderTicket.create({ kotNumber: `KOT-${id()}`, foodOrder: order._id, table: table._id, status: "PENDING" });
};

beforeEach(async () => {
  const keys = await Promise.all([
    Permission.findOneAndUpdate({ key: "kitchen:kots:accept" }, { $set: { name: "Accept kitchen orders", module: "Kitchen", isActive: true } }, { upsert: true, new: true }),
    Permission.findOneAndUpdate({ key: "kitchen:kots:reassign" }, { $set: { name: "Reassign kitchen orders", module: "Kitchen", isActive: true } }, { upsert: true, new: true }),
    Permission.findOneAndUpdate({ key: "kitchen:kots:transition" }, { $set: { name: "Transition kitchen orders", module: "Kitchen", isActive: true } }, { upsert: true, new: true }),
  ]);
  kitchenRole = await Role.create({ name: `KITCHEN_TEST_${id()}`, displayName: "Kitchen test", permissions: [keys[0]._id, keys[2]._id], isActive: true });
  managerRole = await Role.create({ name: `MANAGER_TEST_${id()}`, displayName: "Manager test", permissions: keys.map((item) => item._id), isActive: true });
});

describe("kitchen chef accountability", () => {
  it("atomically allows exactly one chef to accept a pending KOT", async () => {
    const [firstUser, secondUser] = await Promise.all([createUser(kitchenRole, "FirstChef"), createUser(kitchenRole, "SecondChef")]);
    const first = actorFor(firstUser, kitchenRole, ["kitchen:kots:accept", "kitchen:kots:transition"]);
    const second = actorFor(secondUser, kitchenRole, ["kitchen:kots:accept", "kitchen:kots:transition"]);
    const kot = await createKot();
    const reservationsBefore = await InventoryReservation.countDocuments();

    const results = await Promise.allSettled([acceptKot(kot._id, first), acceptKot(kot._id, second)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")[0].reason).toMatchObject({ statusCode: 409 });
    const stored = await KitchenOrderTicket.findById(kot._id);
    expect(stored.assignedChef).toBeTruthy();
    expect(stored.acceptedBy.toString()).toBe(stored.assignedChef.toString());
    expect(stored.acceptedAt).toBeInstanceOf(Date);
    expect(stored.assignmentVersion).toBe(1);
    expect(await KitchenOrderAssignmentHistory.countDocuments({ kitchenOrderTicket: kot._id })).toBe(1);
    expect(await InventoryReservation.countDocuments()).toBe(reservationsBefore);
  });

  it("rejects unauthorized acceptance and prevents preparation before acceptance", async () => {
    const user = await createUser(kitchenRole, "NoPermission");
    const actor = actorFor(user, kitchenRole, []);
    const kot = await createKot();
    await expect(acceptKot(kot._id, actor)).rejects.toMatchObject({ statusCode: 403 });
    await expect(startPreparing(kot._id, actorFor(user, kitchenRole, ["kitchen:kots:transition"]))).rejects.toMatchObject({ statusCode: 409 });
  });

  it("preserves acceptance history when a manager reassigns an active order", async () => {
    const [firstUser, secondUser, managerUser] = await Promise.all([
      createUser(kitchenRole, "AssignedChef"),
      createUser(kitchenRole, "ReplacementChef"),
      createUser(managerRole, "KitchenManager"),
    ]);
    const chef = actorFor(firstUser, kitchenRole, ["kitchen:kots:accept", "kitchen:kots:transition"]);
    const manager = actorFor(managerUser, managerRole, ["kitchen:kots:reassign", "kitchen:kots:accept"]);
    const kot = await createKot();
    await acceptKot(kot._id, chef);
    const reassigned = await reassignKot(kot._id, secondUser._id, "Coverage changed for the evening shift", manager);

    expect(reassigned.assignedChef._id.toString()).toBe(secondUser._id.toString());
    expect(reassigned.acceptedBy._id.toString()).toBe(firstUser._id.toString());
    expect(reassigned.acceptedAt).toBeTruthy();
    expect(reassigned.assignmentVersion).toBe(2);
    const history = await KitchenOrderAssignmentHistory.find({ kitchenOrderTicket: kot._id }).sort({ createdAt: 1 }).lean();
    expect(history.map((item) => item.action)).toEqual(["ACCEPTED", "REASSIGNED"]);
    expect(history[1].previousChef.toString()).toBe(firstUser._id.toString());
    await expect(reassignKot(kot._id, secondUser._id, "Same chef", manager)).rejects.toMatchObject({ statusCode: 409 });
  });

  it("allows only the responsible chef to start preparation", async () => {
    const [firstUser, secondUser] = await Promise.all([createUser(kitchenRole, "ResponsibleChef"), createUser(kitchenRole, "OtherChef")]);
    const first = actorFor(firstUser, kitchenRole, ["kitchen:kots:accept", "kitchen:kots:transition"]);
    const second = actorFor(secondUser, kitchenRole, ["kitchen:kots:accept", "kitchen:kots:transition"]);
    const kot = await createKot();
    await acceptKot(kot._id, first);
    await expect(startPreparing(kot._id, second)).rejects.toMatchObject({ statusCode: 403 });
    const started = await startPreparing(kot._id, first);
    expect(started.status).toBe("PREPARING");
    expect(started.startedBy.toString()).toBe(firstUser._id.toString());
  });
});
