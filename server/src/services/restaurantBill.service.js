import crypto from "crypto";
import RestaurantBill from "../models/RestaurantBill.js";
import FoodOrder from "../models/FoodOrder.js";
import KitchenOrderTicket from "../models/KitchenOrderTicket.js";
import FoodOrderItem from "../models/FoodOrderItem.js";
import OrderSession from "../models/OrderSession.js";
import Payment from "../models/Payment.js";

const buildBill = async (bill) => {
  const orders = await FoodOrder.find({ session: bill.session, status: { $ne: "CANCELLED" } }).select("+trackingToken").sort({ createdAt: 1 }).lean();
  const orderIds = orders.map((order) => order._id);
  const items = await FoodOrderItem.find({ order: { $in: orderIds } }).lean();
  const subtotal = orders.reduce((sum, order) => sum + Number(order.baseAmount ?? order.totalAmount ?? 0), 0);
  const serviceChargeAmount = orders.reduce((sum, order) => sum + Number(order.serviceChargeAmount || 0), 0);
  const taxAmount = orders.reduce((sum, order) => sum + Number(order.taxAmount || 0), 0);
  const payableTotal = orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
  const payments = await Payment.find({ restaurantBill: bill._id, status: "COMPLETED" }).lean();
  const paid = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  return { ...bill, orders: orders.map((order) => ({ ...order, items: items.filter((item) => String(item.order) === String(order._id)) })), subtotal, serviceChargeAmount, taxAmount, totalAmount: payableTotal, paidAmount: paid, outstandingAmount: Math.max(0, payableTotal - paid), status: payableTotal > 0 && paid >= payableTotal ? "PAID" : bill.status };
};

export const getRestaurantBillTotals = async (billId, session = null) => {
  const bill = await RestaurantBill.findById(billId).session(session).lean();
  if (!bill) { const e = new Error("Restaurant bill not found"); e.statusCode = 404; throw e; }
  const orders = await FoodOrder.find({ session: bill.session, status: { $ne: "CANCELLED" } }).select("totalAmount").session(session).lean();
  const payments = await Payment.find({ restaurantBill: billId, status: "COMPLETED" }).select("amount").session(session).lean();
  const total = orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
  const paid = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  return { bill, total, paid, balanceDue: Math.max(0, total - paid) };
};

export const getOrCreateBill = async ({ sessionId, tableId, session = null }) => {
  let bill = await RestaurantBill.findOne({ session: sessionId }).session(session);
  if (!bill) {
    [bill] = await RestaurantBill.create([{ table: tableId, session: sessionId, billToken: crypto.randomBytes(32).toString("hex") }], { session });
  }
  return bill;
};

export const getPublicBill = async (billToken) => {
  const bill = await RestaurantBill.findOne({ billToken, status: { $ne: "CANCELLED" } }).select("+billToken").populate("table", "tableNumber").lean();
  if (!bill) { const error = new Error("Restaurant bill not found"); error.statusCode = 404; throw error; }
  return buildBill(bill);
};

export const requestPublicBill = async (billToken) => {
  const bill = await RestaurantBill.findOneAndUpdate({ billToken, status: { $in: ["OPEN", "BILL_REQUESTED"] } }, { $set: { status: "BILL_REQUESTED", billRequestedAt: new Date() } }, { new: true }).select("+billToken").lean();
  if (!bill) { const error = new Error("Restaurant bill is not available"); error.statusCode = 404; throw error; }
  return buildBill(bill);
};

export const getPublicOrder = async (trackingToken) => {
  const order = await FoodOrder.findOne({ trackingToken }).select("+trackingToken").populate("table", "tableNumber").lean();
  if (!order) { const error = new Error("Restaurant order not found"); error.statusCode = 404; throw error; }
  const items = await FoodOrderItem.find({ order: order._id }).lean();
  const bill = order.bill ? await RestaurantBill.findById(order.bill).select("status paidAmount outstandingAmount billToken").select("+billToken").populate("table", "tableNumber").lean() : null;
  const kot = await KitchenOrderTicket.findOne({ foodOrder: order._id }).select("status estimatedDurationMinutes estimatedCompletionAt acceptedAt readyAt servedAt").lean();
  return { ...order, items, bill: bill ? await buildBill(bill) : null, kitchen: kot || null };
};
