import RestaurantTable from "../models/RestaurantTable.js";
import RestaurantTableWaiterAssignment from "../models/RestaurantTableWaiterAssignment.js";
import User from "../models/User.js";
import { assertActivePermission } from "./permission.service.js";

export const assignWaiterToTable = async ({ actor, tableId, waiterId }) => {
  assertActivePermission(actor, "restaurant:waiters:assign");
  const [table, waiter] = await Promise.all([RestaurantTable.findById(tableId), User.findOne({ _id: waiterId, status: "ACTIVE" })]);
  if (!table) { const e = new Error("Restaurant table not found"); e.statusCode = 404; throw e; }
  if (!waiter) { const e = new Error("Active waiter not found"); e.statusCode = 404; throw e; }
  await RestaurantTableWaiterAssignment.updateMany({ table: tableId, active: true }, { $set: { active: false, endedAt: new Date() } });
  return RestaurantTableWaiterAssignment.create({ table: tableId, waiter: waiterId, assignedBy: actor.id || actor._id });
};

export const getTableAssignments = async (actor) => {
  assertActivePermission(actor, "restaurant:manage");
  return RestaurantTableWaiterAssignment.find({ active: true }).populate("table", "tableNumber").populate("waiter", "firstName lastName email").lean();
};

export const getActiveWaiters = async (actor) => {
  assertActivePermission(actor, "restaurant:manage");
  return User.find({ status: "ACTIVE", role: { $in: ["WAITER", "RESTAURANT_WAITER"] } }).select("firstName lastName email role").sort({ firstName: 1 }).lean();
};
